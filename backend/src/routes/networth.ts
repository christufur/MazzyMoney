import { createRouter } from '../http/types';
import { prisma } from '../lib/prisma';
import { sql, ts } from '../lib/db';
import { authenticateToken } from '../middleware/auth';
import { responseCache } from '../http/cache';
import { householdDay } from '../services/notifyService';

/**
 * Net worth history (W4.5).
 *
 * Sign rule: balances are stored as POSITIVE numbers. For a credit card or a loan
 * (`isLiability = true`) that number is what is owed, so it counts NEGATIVE here.
 * Assets count positive.
 *
 * Everything is computed in memory from the snapshots of the user's active accounts. Each day carries the last known snapshot forward, and an account with
 * no snapshot yet on a day is simply left out of that day.
 */
const netWorthRouter = createRouter();

netWorthRouter.use('*', authenticateToken, responseCache);

/** Day windows for the fixed ranges. `all` starts at the earliest snapshot instead. */
const RANGE_DAYS = {
  '1m': 30,
  '3m': 90,
  '6m': 180,
  '1y': 365,
} as const;

type FixedRange = keyof typeof RANGE_DAYS;
type NetWorthRange = FixedRange | 'all';

const DEFAULT_RANGE: NetWorthRange = '6m';

/** Longer ranges are sampled once a week so the payload stays small. */
const WEEKLY_AFTER_DAYS = 180;
const DAY_MS = 24 * 60 * 60 * 1000;

interface NetWorthPoint {
  date: string;
  assets: number;
  liabilities: number;
  netWorth: number;
}

interface AccountForNetWorth {
  id: string;
  name: string;
  type: string;
  isManual: boolean;
  isLiability: boolean;
  currentBalance: number;
}

interface SnapshotRow {
  accountId: string;
  date: Date;
  balance: number;
}

interface SnapshotSeries {
  account: AccountForNetWorth;
  rows: Array<{ day: number; balance: number }>;
  /** Index of the last row that is on or before the day being computed. */
  index: number;
}

/**
 * GET /api/networth?range=1m|3m|6m|1y|all (default 6m)
 * Returns the current totals, the change over the range, the daily (or weekly)
 * history, and the account list with each balance.
 */
netWorthRouter.get('/', async (c) => {
  try {
    const userId = c.var.user.id;
    const range = resolveRange(c.req.query('range'));
    // The household's day, not UTC's: at 23:30 in Denver it is still today, and a
    // snapshot written tonight must show up as today rather than as tomorrow's.
    const today = householdDay();

    const accounts = await prisma.account.findMany({
      where: { userId, isActive: true },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        name: true,
        type: true,
        isManual: true,
        isLiability: true,
        currentBalance: true,
        availableBalance: true,
        creditLimit: true,
        mask: true,
        plaidItem: { select: { institutionName: true, lastSyncAt: true, status: true } },
      },
    });

    const current = currentTotals(accounts);

    const ids = accounts.map((account) => account.id);
    const start = range === 'all' ? null : addDays(today, -RANGE_DAYS[range]);

    // The balances inside the range, plus the last one before it that the first day carries forward.
    const [snapshots, firstDays] = await Promise.all([loadSnapshots(ids, start, today), loadFirstDays(ids)]);

    // History from before an account's first snapshot is worked back from its transactions. A range
    // that starts after every first snapshot never shows any of it, so there it is only checked for.
    const showsEstimates =
      start === null || firstDays.some((first) => first.date.getTime() > start.getTime());
    const estimated = showsEstimates
      ? estimateEarlierBalances(accounts, firstDays, await loadDailyTotals(ids, today))
      : { rows: [], until: (await hasEarlierTransactions(ids, today)) ? formatDateOnly(earliest(firstDays)) : null };

    const points = buildPoints(
      accounts,
      [...estimated.rows, ...snapshots],
      range,
      today
    );

    return c.json({
      current,
      change: buildChange(current.netWorth, points),
      points,
      estimatedBefore: estimated.until,
      accounts: accounts.map((account) => ({
        id: account.id,
        name: account.name,
        type: account.type,
        isManual: account.isManual,
        isLiability: account.isLiability,
        mask: account.mask,
        institutionName: account.plaidItem?.institutionName ?? null,
        // The stored (positive) balance. The client negates liabilities for display.
        balance: roundCents(account.currentBalance),
        availableBalance: account.availableBalance === null ? null : roundCents(account.availableBalance),
        creditLimit: account.creditLimit === null ? null : roundCents(account.creditLimit),
        lastSyncAt: account.plaidItem?.lastSyncAt?.toISOString() ?? null,
        needsLogin: account.plaidItem?.status === 'LOGIN_REQUIRED',
      })),
    });
  } catch (error: any) {
    console.error('Error fetching net worth:', error);
    return c.json({ error: 'Failed to fetch net worth' }, 500);
  }
});

// --- Queries --------------------------------------------------------------

/** Postgres sends days as "days since 1970": far cheaper to read and compare than date text. */
const day = (number: number) => new Date(number * DAY_MS);
const toSnapshots = (rows: Array<{ accountId: string; day: number; balance: number }>): SnapshotRow[] =>
  rows.map((row) => ({ accountId: row.accountId, date: day(row.day), balance: row.balance }));
const earliest = (rows: SnapshotRow[]) =>
  new Date(rows.reduce((min, row) => Math.min(min, row.date.getTime()), Infinity));
/** An id list as one parameter; ids are never written into the SQL text. */
const idList = (ids: string[]) => JSON.stringify(ids);

async function loadSnapshots(ids: string[], start: Date | null, today: Date): Promise<SnapshotRow[]> {
  const from = start === null ? '0001-01-01' : formatDateOnly(start);
  return toSnapshots(await sql`
    WITH ids AS (SELECT json_array_elements_text(${idList(ids)}::text::json) AS id)
    SELECT s."accountId", (s.date - '1970-01-01'::date) AS day, s.balance
    FROM ids JOIN balance_snapshots s ON s."accountId" = ids.id
    WHERE s.date <= ${formatDateOnly(today)}::text::date
      AND s.date >= coalesce(
        (SELECT max(p.date) FROM balance_snapshots p
         WHERE p."accountId" = ids.id AND p.date <= ${from}::text::date),
        ${from}::text::date)`);
}

/** Each account's first snapshot. */
async function loadFirstDays(ids: string[]): Promise<SnapshotRow[]> {
  return toSnapshots(await sql`
    SELECT f."accountId", (f.date - '1970-01-01'::date) AS day, f.balance
    FROM (SELECT json_array_elements_text(${idList(ids)}::text::json) AS id) ids
    CROSS JOIN LATERAL (
      SELECT * FROM balance_snapshots s WHERE s."accountId" = ids.id ORDER BY s.date LIMIT 1) f`);
}

/** Net money out per account and day, up to the account's first snapshot. */
async function loadDailyTotals(ids: string[], today: Date) {
  const rows: Array<{ accountId: string; day: number; amount: number }> = await sql`
    SELECT ids.id AS "accountId", (t.date::date - '1970-01-01'::date) AS day, t.amount
    FROM (SELECT json_array_elements_text(${idList(ids)}::text::json) AS id) ids
    CROSS JOIN LATERAL (SELECT min(date) AS first FROM balance_snapshots WHERE "accountId" = ids.id) f
    CROSS JOIN LATERAL (
      SELECT date, sum(amount)::float8 AS amount FROM transactions
      WHERE "accountId" = ids.id AND date < f.first + 1
        AND date <= ${ts(today)}::text::timestamp AND NOT pending
      GROUP BY date) t`;
  return rows.map((row) => ({ accountId: row.accountId, date: day(row.day), amount: row.amount }));
}

async function hasEarlierTransactions(ids: string[], today: Date): Promise<boolean> {
  const [row] = await sql`
    SELECT EXISTS (
      SELECT 1 FROM transactions t
      WHERE t."accountId" IN (SELECT json_array_elements_text(${idList(ids)}::text::json))
        AND NOT t.pending AND t.date <= ${ts(today)}::text::timestamp
        AND t.date < (SELECT min(date) FROM balance_snapshots s WHERE s."accountId" = t."accountId") + 1
    ) AS found`;
  return row.found;
}

// --- Calculation ---------------------------------------------------------

function currentTotals(accounts: AccountForNetWorth[]) {
  let assets = 0;
  let liabilities = 0;

  for (const account of accounts) {
    if (account.isLiability) {
      liabilities += Math.abs(account.currentBalance);
    } else {
      assets += account.currentBalance;
    }
  }

  const roundedAssets = roundCents(assets);
  const roundedLiabilities = roundCents(liabilities);

  return {
    assets: roundedAssets,
    liabilities: roundedLiabilities,
    netWorth: roundCents(roundedAssets - roundedLiabilities),
  };
}

/**
 * One point per day (one per week for ranges longer than 6 months, always
 * including today). Empty when the user has no snapshot at all: the chart starts
 * after the first sync.
 */
function buildPoints(
  accounts: AccountForNetWorth[],
  snapshots: SnapshotRow[],
  range: NetWorthRange,
  today: Date
): NetWorthPoint[] {
  if (snapshots.length === 0) {
    return [];
  }

  const start =
    range === 'all'
      ? startOfUtcDay(earliest(snapshots))
      : addDays(today, -RANGE_DAYS[range]);

  const firstDay = start.getTime() > today.getTime() ? today : start;
  const spanDays = Math.max(0, Math.round((today.getTime() - firstDay.getTime()) / DAY_MS));
  const stepDays = spanDays > WEEKLY_AFTER_DAYS ? 7 : 1;

  const days: Date[] = [];
  for (let offset = 0; offset <= spanDays; offset += stepDays) {
    days.push(addDays(firstDay, offset));
  }
  // A weekly range may end short of today; the chart should always reach it.
  const lastDay = days[days.length - 1];
  if (!lastDay || formatDateOnly(lastDay) !== formatDateOnly(today)) {
    days.push(today);
  }

  const series = accounts.map<SnapshotSeries>((account) => ({
    account,
    rows: [],
    index: -1,
  }));
  const byAccountId = new Map(series.map((entry) => [entry.account.id, entry]));

  for (const snapshot of snapshots) {
    const entry = byAccountId.get(snapshot.accountId);
    if (!entry) continue;
    entry.rows.push({ day: dayNumber(snapshot.date), balance: snapshot.balance });
  }
  for (const entry of series) entry.rows.sort((a, b) => a.day - b.day);

  return days.map((day) => {
    const number = dayNumber(day);
    let assets = 0;
    let liabilities = 0;

    for (const entry of series) {
      // Carry the last known value forward: advance to the newest row on or before this day.
      while (
        entry.index + 1 < entry.rows.length &&
        entry.rows[entry.index + 1].day <= number
      ) {
        entry.index += 1;
      }

      // No snapshot yet on this day: the account is left out of the day.
      if (entry.index < 0) continue;

      const value = entry.rows[entry.index].balance;
      if (entry.account.isLiability) {
        liabilities += Math.abs(value);
      } else {
        assets += value;
      }
    }

    const roundedAssets = roundCents(assets);
    const roundedLiabilities = roundCents(liabilities);

    return {
      date: formatDateOnly(day),
      assets: roundedAssets,
      liabilities: roundedLiabilities,
      netWorth: roundCents(roundedAssets - roundedLiabilities),
    };
  });
}

/**
 * Balances for the days before each account's first snapshot, worked back from its
 * transactions (Plaid amounts are positive for money out): an asset was higher by what
 * left it since, a liability owed less by what was charged since. One row per day that
 * had a transaction, plus the day before the first one. An account with no transactions
 * keeps its first snapshot back to the earliest estimated day, so adding a manual
 * account does not draw a jump. `until` is the first real snapshot day, or null.
 */
export function estimateEarlierBalances(
  accounts: Array<{ id: string; isLiability: boolean }>,
  snapshots: SnapshotRow[],
  transactions: Array<{ accountId: string; date: Date; amount: number }>
): { rows: SnapshotRow[]; until: string | null } {
  const first = new Map<string, SnapshotRow>();
  for (const snapshot of snapshots) {
    const seen = first.get(snapshot.accountId);
    if (!seen || snapshot.date < seen.date) first.set(snapshot.accountId, snapshot);
  }

  const rows: SnapshotRow[] = [];
  const held: SnapshotRow[] = [];

  const byAccount = new Map<string, Array<{ date: Date; amount: number }>>();
  for (const tx of transactions) {
    const list = byAccount.get(tx.accountId);
    if (list) list.push(tx);
    else byAccount.set(tx.accountId, [tx]);
  }

  for (const account of accounts) {
    const anchor = first.get(account.id);
    if (!anchor) continue;
    const anchorDay = dayNumber(anchor.date);

    // Net money out per day, for days up to and including the anchor day.
    const outByDay = new Map<number, number>();
    for (const tx of byAccount.get(account.id) ?? []) {
      const day = dayNumber(tx.date);
      if (day > anchorDay) continue;
      outByDay.set(day, (outByDay.get(day) ?? 0) + tx.amount);
    }

    const days = [...outByDay.keys()].sort((a, b) => b - a);
    if (days.length === 0) {
      held.push(anchor);
      continue;
    }

    // Walk back from the anchor: the balance at the end of a day excludes what came after it.
    const sign = account.isLiability ? -1 : 1;
    let balance = anchor.balance;
    for (const day of days) {
      if (day < anchorDay) rows.push({ accountId: account.id, date: new Date(day * DAY_MS), balance: roundCents(balance) });
      balance += sign * (outByDay.get(day) ?? 0);
    }
    const before = new Date((days[days.length - 1] - 1) * DAY_MS);
    rows.push({ accountId: account.id, date: before, balance: roundCents(balance) });
  }

  if (rows.length === 0) return { rows, until: null };

  const start = earliest(rows);
  for (const anchor of held) {
    if (anchor.date > start) rows.push({ accountId: anchor.accountId, date: start, balance: anchor.balance });
  }

  const until = earliest([...first.values()]);
  return { rows, until: formatDateOnly(until) };
}

/** Change against the first point of the range. Percent is null when that value is 0. */
function buildChange(currentNetWorth: number, points: NetWorthPoint[]) {
  if (points.length === 0) {
    return { amount: 0, percent: null };
  }

  const first = points[0].netWorth;
  const amount = roundCents(currentNetWorth - first);

  if (first === 0) {
    return { amount, percent: null };
  }

  // Divide by the size of the first value so an improvement is positive even when
  // the net worth started out negative.
  return { amount, percent: roundCents((amount / Math.abs(first)) * 100) };
}

// --- Helpers -------------------------------------------------------------

/** Unknown or repeated values fall back to 6m instead of failing the dashboard. */
function resolveRange(value: unknown): NetWorthRange {
  if (typeof value === 'string' && (value === 'all' || value in RANGE_DAYS)) {
    return value as NetWorthRange;
  }
  return DEFAULT_RANGE;
}

function roundCents(amount: number): number {
  return Math.round(amount * 100) / 100;
}

function startOfUtcDay(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

function addDays(day: Date, days: number): Date {
  return new Date(day.getTime() + days * DAY_MS);
}

/** Whole days since 1970-01-01, UTC. */
function dayNumber(date: Date): number {
  return Math.floor(date.getTime() / DAY_MS);
}

function formatDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export { netWorthRouter };
