/**
 * The shape one transaction row has on the wire, plus the small formatters every
 * transaction surface shares. Kept out of the page so the list and the review
 * queue read a row the same way.
 */
import { money } from '@/lib/money';

export interface TransactionRow {
  id: string;
  name: string;
  merchantName: string | null;
  merchantDisplay: string | null;
  amount: number;
  date: string;
  pending: boolean;
  isTransfer: boolean;
  hidden: boolean;
  reviewed: boolean;
  primaryCategory: string | null;
  categorySource: 'PLAID' | 'RULE' | 'USER';
  notes: string | null;
  account: {
    id: string;
    name: string;
    mask: string | null;
    type: string;
    subtype: string;
  } | null;
}

export interface TransactionDayGroup {
  key: string;
  label: string;
  rows: TransactionRow[];
}

/** The cleaned merchant name when there is one, otherwise the bank's own text. */
export const displayNameOf = (row: TransactionRow) =>
  row.merchantDisplay ?? row.merchantName ?? row.name;

/** The bank's own memo, only when it says something the display name does not. */
export const bankMemoOf = (row: TransactionRow): string | null => {
  const displayName = displayNameOf(row);
  return row.name && row.name !== displayName ? row.name : null;
};

/** "Everyday Checking ••4321", the way the account reads on a statement. */
export const accountLabel = (account: TransactionRow['account']) =>
  account ? `${account.name}${account.mask ? ` ••${account.mask}` : ''}` : '';

const toDate = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const utcDayKey = (date: Date) => date.toISOString().slice(0, 10);

/** Calendar day key in UTC ("2026-12-14"), matching how transaction dates are stored. */
export const dayKey = (value: string) => {
  const date = toDate(value);
  return date ? utcDayKey(date) : 'unknown';
};

/** Section header for a day group: "Today", "Yesterday", or "Mon, Dec 14" (+ year if another year). */
export const dayGroupLabel = (value: string, now: Date = new Date()) => {
  const date = toDate(value);
  if (!date) return 'Unknown date';

  const key = utcDayKey(date);
  const todayKey = utcDayKey(now);
  if (key === todayKey) return 'Today';

  const yesterday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1));
  if (key === utcDayKey(yesterday)) return 'Yesterday';

  const sameYear = date.getUTCFullYear() === now.getUTCFullYear();
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
};

/** Groups consecutive rows sharing the same calendar day without reordering the API response. */
export const groupRowsByDay = (rows: TransactionRow[], now: Date = new Date()): TransactionDayGroup[] => {
  const groups: TransactionDayGroup[] = [];
  for (const row of rows) {
    const key = dayKey(row.date);
    const current = groups[groups.length - 1];
    if (current && current.key === key) {
      current.rows.push(row);
    } else {
      groups.push({ key, label: dayGroupLabel(row.date, now), rows: [row] });
    }
  }
  return groups;
};

/** Dates read "Nov 2"; a row from another year carries its year so it cannot be misread. */
export const shortDay = (value: string) => {
  const date = toDate(value);
  if (!date) return '';
  const sameYear = date.getUTCFullYear() === new Date().getUTCFullYear();
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
};

/** Full date for detail headers: "Mon, Dec 14, 2026". */
export const longDay = (value: string) => {
  const date = toDate(value);
  if (!date) return '';
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
};

export const dayMonth = (value: string) => {
  const date = toDate(value);
  if (!date) return '';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
};

/** Row money: the API stores money out as a positive amount, so out is a true minus. */
export const signedAmount = (amount: number) => {
  if (amount === 0) return money(0);
  return amount > 0 ? `−${money(amount)}` : `+${money(-amount)}`;
};

/** Money in earns the positive ink and a plus; money out stays ink. */
export const amountTone = (amount: number) => (amount > 0 ? 'text-ink' : 'text-positive-ink');
