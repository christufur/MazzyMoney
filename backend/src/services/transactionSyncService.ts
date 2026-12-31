// Cursor-based Plaid transaction sync (plan W2.3; PROJECT_OVERVIEW.md H7-H10).
//
// Every PlaidItem keeps one `/transactions/sync` cursor. A run pulls all pages until `has_more`
// is false, applies added/modified/removed, and saves the new cursor only after everything above
// succeeded. A crash therefore replays the same updates instead of losing them, and the upserts
// make that replay harmless.
//
// `categorySource` is the hard rule (H8): a USER or RULE category is never overwritten here. Only
// rows Plaid categorises itself (source PLAID) are re-categorised when Plaid sends a change.
//
// Cost rules (PROJECT_OVERVIEW.md 6.5): only `/transactions/sync` and `/accounts/get`.

import { CountryCode } from 'plaid';
import { prisma } from '../lib/prisma';
import { plaidClient, plaidErrorCode } from '../lib/plaid';
import { categorize, ruleMatches, type RuleLike } from './categorizer';
import { cleanMerchantName, isPersonToPerson } from './merchantNames';
import { cents } from './analyticsService';
import { BudgetSyncService } from './budgetSyncService';
import { RecurringService } from './recurringService';
import {
  NotifyService,
  householdDay,
  notificationMoney,
  notificationMoneyShort,
  notificationMoneyWhole,
} from './notifyService';
import type { PlaidItem, Prisma } from '../../prisma/generated/prisma';

/** Plaid's maximum page size. */
const PAGE_SIZE = 500;
/** Rows written per database transaction. */
const WRITE_BATCH_SIZE = 500;
/** Pause between Items so a server-wide sweep stays under Plaid's rate limits. */
const ITEM_PAUSE_MS = 1000;
// History older than this arrives already reviewed: the queue is for what is new, not the past year.
const REVIEW_WINDOW_DAYS = 14;
/** The two sides of a transfer between banks can post this far apart. */
const TRANSFER_MATCH_DAYS = 5;

type ItemStatusName = 'ACTIVE' | 'SYNCING' | 'LOGIN_REQUIRED' | 'ERROR';

/** Only the fields this service reads; structurally compatible with plaid's `Transaction`. */
type PlaidTransactionLike = {
  transaction_id: string;
  account_id: string;
  amount: number;
  date: string;
  authorized_date?: string | null;
  name: string;
  merchant_name?: string | null;
  logo_url?: string | null;
  pending?: boolean;
  pending_transaction_id?: string | null;
  category?: string[] | null;
  personal_finance_category?: { primary?: string | null; detailed?: string | null } | null;
  location?: { city?: string | null; region?: string | null; country?: string | null } | null;
};

type RemovedTransactionLike = { transaction_id: string };

export type SyncItemResult =
  | { skipped: true }
  | { success: true; added: number; modified: number; removed: number }
  | { success: false; error: string };

export interface SyncedItem {
  itemId: string;
  institutionName: string;
  result: SyncItemResult;
}

export interface UserSyncResult {
  userId: string;
  items: SyncedItem[];
}

export type SyncStatusName = 'NEVER_SYNCED' | 'SYNCING' | 'TOKEN_EXPIRED' | 'ERROR' | 'SYNCED';

export interface SyncStatusPayload {
  connected: boolean;
  status: SyncStatusName;
  lastSyncAt: Date | null;
  transactionCount: number;
  items: Array<{
    id: string;
    institutionName: string;
    status: ItemStatusName;
    lastSyncAt: Date | null;
    lastError: string | null;
  }>;
}

export class TransactionSyncService {
  /**
   * Sync one PlaidItem. Safe to call twice: the second call sees SYNCING and skips.
   */
  static async syncItem(plaidItemId: string): Promise<SyncItemResult> {
    // The status before the claim: after it the row says SYNCING until this run finishes,
    // so a "was already logged out" test has to read it first.
    const before = await prisma.plaidItem.findUnique({
      where: { id: plaidItemId },
      select: { status: true },
    });

    // Claim the Item atomically so two cron runs (or a cron run and a manual sync) never overlap.
    const claim = await prisma.plaidItem.updateMany({
      where: { id: plaidItemId, status: { not: 'SYNCING' } },
      data: { status: 'SYNCING' },
    });

    if (claim.count === 0) {
      return { skipped: true };
    }

    const item = await prisma.plaidItem.findUnique({ where: { id: plaidItemId } });
    if (!item) {
      // Removed between the claim and the read: nothing left to sync.
      return { skipped: true };
    }

    try {
      const { accountIdByPlaidId, balances } = await this.syncAccounts(item);
      const rules: RuleLike[] = await prisma.rule.findMany({ where: { userId: item.userId } });
      const threshold = await this.largeChargeThreshold(item.userId);

      const updates = await this.pullUpdates(item);

      const added = await this.applyAdded(item.userId, updates.added, accountIdByPlaidId, rules, threshold);
      const modified = await this.applyModified(item.userId, updates.modified, accountIdByPlaidId, rules);
      const removed = await this.applyRemoved(item.userId, updates.removed);
      await this.matchTransfers(item.userId, rules);

      await this.snapshotBalances(balances);
      await this.storeMerchantLogos(item.userId, updates.added, updates.modified);
      const institutionLogo =
        item.institutionLogo === null ? await this.fetchInstitutionLogo(item) : undefined;

      // Only now, with every change stored, is the cursor allowed to move forward.
      await prisma.plaidItem.update({
        where: { id: item.id },
        data: {
          cursor: updates.cursor,
          status: 'ACTIVE',
          lastSyncAt: new Date(),
          lastError: null,
          ...(institutionLogo !== undefined ? { institutionLogo } : {}),
        },
      });

      console.log(
        `Plaid sync done for item ${item.id}: ${added} added, ${modified} modified, ${removed} removed`
      );

      return { success: true, added, modified, removed };
    } catch (error: any) {
      const code = plaidErrorCode(error);
      const status: ItemStatusName = code === 'ITEM_LOGIN_REQUIRED' ? 'LOGIN_REQUIRED' : 'ERROR';
      const lastError = describeError(error, item.accessToken);

      // The cursor stays where it was: the next run re-downloads this batch.
      await prisma.plaidItem
        .update({ where: { id: item.id }, data: { status, lastError } })
        .catch((updateError) => {
          console.error(`Could not record the sync failure for item ${item.id}:`, updateError);
        });

      console.error(`Plaid sync failed for item ${item.id}:`, lastError);

      // A bank that needs a new login is the one failure the household must hear about.
      // Only the transition counts: an Item that was already LOGIN_REQUIRED stays quiet.
      if (status === 'LOGIN_REQUIRED' && before?.status !== 'LOGIN_REQUIRED') {
        await NotifyService.notify(item.userId, {
          kind: 'bank-login',
          key: `${item.id}:${formatDay(householdDay())}`,
          title: `${item.institutionName} needs you to log in again`,
          message: `${item.institutionName} needs you to log in again. Open Connections and tap Reconnect so transactions keep arriving.`,
          tags: ['bank', 'warning'],
          priority: 4,
          click: '/connections',
        });
      }

      return { success: false, error: lastError };
    }
  }

  /**
   * Sync every Item of one user that is worth retrying, then refresh budget alerts.
   */
  static async syncUser(userId: string, options: { pauseMs?: number } = {}): Promise<UserSyncResult> {
    const items = await prisma.plaidItem.findMany({
      where: { userId, status: { in: ['ACTIVE', 'ERROR'] } },
      orderBy: { createdAt: 'asc' },
    });

    const synced: SyncedItem[] = [];

    for (const [index, item] of items.entries()) {
      if (index > 0 && options.pauseMs) {
        await pause(options.pauseMs);
      }

      synced.push({
        itemId: item.id,
        institutionName: item.institutionName,
        result: await this.syncItem(item.id),
      });
    }

    // Budget alerts are per user, and a broken bank should not stop them.
    try {
      await BudgetSyncService.syncUserBudgets(userId);
    } catch (budgetError) {
      console.error(`Budget sync failed for user ${userId}:`, budgetError);
    }

    // Without this, a new household sees "no repeating bills" until the nightly run.
    try {
      await RecurringService.refreshForUser(userId);
    } catch (recurringError) {
      console.error(`Recurring refresh failed for user ${userId}:`, recurringError);
    }

    return { userId, items: synced };
  }

  /**
   * Sweep the whole server (cron, admin route). Grouped by user so budgets sync once per user.
   */
  static async syncAll(): Promise<UserSyncResult[]> {
    const items = await prisma.plaidItem.findMany({
      where: { status: { in: ['ACTIVE', 'ERROR'] } },
      select: { userId: true },
      orderBy: { createdAt: 'asc' },
    });

    const userIds = [...new Set(items.map((item) => item.userId))];
    const results: UserSyncResult[] = [];

    for (const [index, userId] of userIds.entries()) {
      // Pause between every Item, including across users.
      if (index > 0) {
        await pause(ITEM_PAUSE_MS);
      }

      results.push(await this.syncUser(userId, { pauseMs: ITEM_PAUSE_MS }));
    }

    return results;
  }

  /**
   * A process that stopped mid-sync leaves Items stuck in SYNCING; recover them at startup (H9).
   */
  static async resetStuckSyncs(): Promise<number> {
    const result = await prisma.plaidItem.updateMany({
      where: { status: 'SYNCING' },
      data: { status: 'ACTIVE' },
    });

    if (result.count > 0) {
      console.log(`Reset ${result.count} stuck Plaid sync(s) to ACTIVE`);
    }

    return result.count;
  }

  /**
   * The shape the current frontend expects (SyncStatus.tsx), derived from the Items.
   */
  static async getSyncStatus(userId: string): Promise<SyncStatusPayload> {
    const [items, transactionCount] = await Promise.all([
      prisma.plaidItem.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } }),
      prisma.transaction.count({ where: { userId } }),
    ]);

    const lastSyncAt = items.reduce<Date | null>((latest, item) => {
      if (!item.lastSyncAt) return latest;
      return !latest || item.lastSyncAt > latest ? item.lastSyncAt : latest;
    }, null);

    let status: SyncStatusName;
    // SYNCING first: the frontend polls only while it sees SYNCING, including the very first sync.
    if (items.some((item) => item.status === 'SYNCING')) {
      status = 'SYNCING';
    } else if (!lastSyncAt) {
      status = 'NEVER_SYNCED';
    } else if (items.some((item) => item.status === 'LOGIN_REQUIRED')) {
      // The frontend calls this state TOKEN_EXPIRED and shows "please reconnect".
      status = 'TOKEN_EXPIRED';
    } else if (items.some((item) => item.status === 'ERROR')) {
      status = 'ERROR';
    } else {
      status = 'SYNCED';
    }

    return {
      connected: items.length > 0,
      status,
      lastSyncAt,
      transactionCount,
      items: items.map((item) => ({
        id: item.id,
        institutionName: item.institutionName,
        status: item.status as ItemStatusName,
        lastSyncAt: item.lastSyncAt,
        lastError: item.lastError,
      })),
    };
  }

  /**
   * Re-download everything for the user. Safe: the upserts are idempotent and USER/RULE
   * categories are protected, so a full resync cannot undo manual edits.
   */
  static async fullResync(userId: string): Promise<UserSyncResult> {
    await prisma.plaidItem.updateMany({ where: { userId }, data: { cursor: null } });
    return this.syncUser(userId);
  }

  /**
   * `/accounts/get` once per Item, then upsert the accounts and remember their balances.
   * Same ownership rule as the connections route: a row owned by another user is never taken over.
   */
  private static async syncAccounts(item: PlaidItem) {
    const response = await plaidClient.accountsGet({ access_token: item.accessToken });

    const accountIdByPlaidId = new Map<string, string>();
    const balances: Array<{ accountId: string; balance: number }> = [];
    const user = await prisma.user.findUnique({
      where: { id: item.userId },
      select: { notifyLowBalance: true },
    });
    const lowLimit = user?.notifyLowBalance ?? null;

    for (const plaidAccount of response.data.accounts) {
      const accountFields = {
        plaidItemId: item.id,
        name: plaidAccount.name,
        officialName: plaidAccount.official_name ?? null,
        type: plaidAccount.type,
        subtype: plaidAccount.subtype ?? 'unknown',
        mask: plaidAccount.mask ?? null,
        currentBalance: roundCents(plaidAccount.balances.current ?? 0),
        availableBalance: plaidAccount.balances.available ?? null,
        creditLimit: plaidAccount.balances.limit ?? null,
        isLiability: plaidAccount.type === 'credit' || plaidAccount.type === 'loan',
        isActive: true,
      };

      const existing = await prisma.account.findUnique({
        where: { plaidAccountId: plaidAccount.account_id },
      });

      // plaidAccountId is unique across the table, so a collision means someone else's row.
      if (existing && existing.userId !== item.userId) {
        console.warn(
          `Skipping Plaid account ${plaidAccount.account_id}: it belongs to another user`
        );
        continue;
      }

      const account = existing
        ? await prisma.account.update({ where: { id: existing.id }, data: accountFields })
        : await prisma.account.create({
            data: {
              plaidAccountId: plaidAccount.account_id,
              userId: item.userId,
              ...accountFields,
            },
          });

      // Right after the store: a later sync failure would otherwise lose the crossing for good.
      await this.announceLowBalance(account, existing?.availableBalance ?? null, lowLimit);

      accountIdByPlaidId.set(plaidAccount.account_id, account.id);
      balances.push({ accountId: account.id, balance: account.currentBalance });
    }

    return { accountIdByPlaidId, balances };
  }

  /** Only the crossing rings: at or above the limit last time, below it now. */
  private static async announceLowBalance(
    account: { id: string; userId: string; name: string; type: string; subtype: string; availableBalance: number | null },
    previous: number | null,
    limit: number | null
  ): Promise<void> {
    const available = account.availableBalance;
    if (limit === null || previous === null || available === null) return;
    if (account.type !== 'depository' || !['checking', 'savings'].includes(account.subtype)) return;
    if (previous < limit || available >= limit) return;

    await NotifyService.notify(account.userId, {
      kind: 'low-balance',
      key: `${account.id}:${formatDay(householdDay())}`,
      title: `${account.subtype === 'savings' ? 'Savings' : 'Checking'} is low`,
      message: `${account.name} has ${notificationMoneyShort(available)} available. Your limit is ${notificationMoneyShort(limit)}.`,
      tags: ['warning'],
      priority: 4,
      click: `/transactions?account=${account.id}`,
    });
  }

  /**
   * Pull every page from the saved cursor. Plaid can change data while we paginate; in that case
   * it asks us to start over, which we do exactly once from the saved cursor.
   */
  private static async pullUpdates(item: PlaidItem) {
    const startCursor = item.cursor ?? undefined;
    let restarted = false;

    for (;;) {
      try {
        const added: PlaidTransactionLike[] = [];
        const modified: PlaidTransactionLike[] = [];
        const removed: RemovedTransactionLike[] = [];

        let cursor = startCursor;
        let nextCursor: string | undefined = startCursor;
        let hasMore = true;

        while (hasMore) {
          const page = await plaidClient.transactionsSync({
            access_token: item.accessToken,
            cursor,
            count: PAGE_SIZE,
          });

          added.push(...(page.data.added as PlaidTransactionLike[]));
          modified.push(...(page.data.modified as PlaidTransactionLike[]));
          removed.push(...(page.data.removed as RemovedTransactionLike[]));

          nextCursor = page.data.next_cursor;
          hasMore = page.data.has_more;

          // Plaid always returns a cursor while more pages exist. If a page ever says
          // "more" without one, stopping beats looping forever on the same cursor.
          if (hasMore && !page.data.next_cursor) {
            console.warn(`Plaid returned has_more with no cursor for item ${item.id}; stopping`);
            break;
          }

          cursor = page.data.next_cursor;
        }

        // Plaid returns an empty next_cursor while the historical pull is still pending. Keep the
        // cursor we already have in that case (and on a first sync it is legitimately empty).
        return { added, modified, removed, cursor: nextCursor || startCursor || null };
      } catch (error: any) {
        const retriable =
          !restarted && plaidErrorCode(error) === 'TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION';

        if (!retriable) {
          throw error;
        }

        restarted = true;
        console.warn(`Plaid changed data mid-pagination for item ${item.id}; restarting the pull`);
      }
    }
  }

  /**
   * Stores the new rows in batches. Each batch is one lookup and one transaction: its posted rows
   * and the pending rows they replace change together, so the user's notes can never be lost between.
   */
  private static async applyAdded(
    userId: string,
    added: PlaidTransactionLike[],
    accountIdByPlaidId: Map<string, string>,
    rules: RuleLike[],
    largeChargeThreshold: number | null
  ): Promise<number> {
    let applied = 0;

    for (const batch of batches(added)) {
      const known = await this.loadKnownRows(batch);
      const creates: Prisma.TransactionCreateManyInput[] = [];
      const writes: Prisma.PrismaPromise<unknown>[] = [];
      const replacedPendingIds: string[] = [];
      const largeCharges = new Map<string, { amount: number; date: Date; name: string }>();

      for (const transaction of batch) {
        const accountId = accountIdByPlaidId.get(transaction.account_id);
        if (!accountId) {
          console.warn(
            `Skipping Plaid transaction ${transaction.transaction_id}: unknown account ${transaction.account_id}`
          );
          continue;
        }

        const existing = known.get(transaction.transaction_id);
        if (existing && existing.userId !== userId) {
          console.warn(
            `Skipping Plaid transaction ${transaction.transaction_id}: it belongs to another user`
          );
          continue;
        }

        const pending = transaction.pending_transaction_id
          ? known.get(transaction.pending_transaction_id)
          : undefined;
        const carried = pending?.userId === userId ? pending : null;

        const categorized = this.categorizePlaidTransaction(transaction, accountId, rules);
        const fields = plaidFields(transaction, accountId);
        const displayName = displayNameFor(transaction, categorized);

        // A USER/RULE category survives the pending -> posted hand-off.
        const keepCategory =
          carried && (carried.categorySource === 'USER' || carried.categorySource === 'RULE')
            ? carried
            : null;

        if (!existing) {
          creates.push({
            plaidTransactionId: transaction.transaction_id,
            userId,
            ...fields,
            primaryCategory: keepCategory?.primaryCategory ?? categorized.category,
            categorySource: keepCategory?.categorySource ?? categorized.source,
            isTransfer: keepCategory?.isTransfer ?? categorized.isTransfer,
            hidden: categorized.hidden,
            merchantDisplay: displayName,
            notes: carried?.notes ?? null,
            reviewed: carried?.reviewed ?? isOlderThanReviewWindow(fields.date),
          });

          // A big new charge is worth a buzz. Pending rows wait for their posted version,
          // and transfers or hidden rows are not spending the household made.
          if (
            largeChargeThreshold !== null &&
            !fields.pending &&
            !(keepCategory?.isTransfer ?? categorized.isTransfer) &&
            !categorized.hidden &&
            fields.amount > largeChargeThreshold
          ) {
            largeCharges.set(transaction.transaction_id, {
              amount: fields.amount,
              date: fields.date,
              name: displayName ?? fields.merchantName ?? fields.name,
            });
          }
        } else {
          writes.push(prisma.transaction.update({
            where: { id: existing.id },
            data: {
              ...fields,
              // Replaying a batch must not undo a manual edit made in the meantime.
              ...(existing.categorySource === 'PLAID'
                ? {
                    primaryCategory: categorized.category,
                    isTransfer: categorized.isTransfer,
                    hidden: categorized.hidden,
                    merchantDisplay: nextDisplayName(existing, displayName),
                  }
                : {}),
              ...(carried ? { notes: carried.notes, reviewed: carried.reviewed } : {}),
            },
          }));
        }

        if (carried) replacedPendingIds.push(carried.id);
        applied++;
      }

      if (creates.length > 0) writes.push(prisma.transaction.createMany({ data: creates }));
      if (replacedPendingIds.length > 0) {
        writes.push(prisma.transaction.deleteMany({ where: { id: { in: replacedPendingIds } } }));
      }
      if (writes.length > 0) await prisma.$transaction(writes);

      if (largeCharges.size > 0) await this.announceLargeCharges(userId, largeCharges);
    }

    return applied;
  }

  private static async applyModified(
    userId: string,
    modified: PlaidTransactionLike[],
    accountIdByPlaidId: Map<string, string>,
    rules: RuleLike[]
  ): Promise<number> {
    let applied = 0;

    for (const batch of batches(modified)) {
      const known = await this.loadKnownRows(batch);
      const creates: Prisma.TransactionCreateManyInput[] = [];
      const writes: Prisma.PrismaPromise<unknown>[] = [];

      for (const transaction of batch) {
        const accountId = accountIdByPlaidId.get(transaction.account_id);
        if (!accountId) {
          console.warn(
            `Skipping modified transaction ${transaction.transaction_id}: unknown account ${transaction.account_id}`
          );
          continue;
        }

        const existing = known.get(transaction.transaction_id);
        if (existing && existing.userId !== userId) {
          console.warn(
            `Skipping modified transaction ${transaction.transaction_id}: it belongs to another user`
          );
          continue;
        }

        const fields = plaidFields(transaction, accountId);

        if (existing && existing.categorySource !== 'PLAID') {
          // USER / RULE owns the category, notes and reviewed flag: only Plaid's own fields move.
          writes.push(prisma.transaction.update({ where: { id: existing.id }, data: fields }));
        } else {
          const categorized = this.categorizePlaidTransaction(transaction, accountId, rules);
          const displayName = displayNameFor(transaction, categorized);
          const data = {
            ...fields,
            primaryCategory: categorized.category,
            isTransfer: categorized.isTransfer,
            hidden: categorized.hidden,
          };

          if (existing) {
            writes.push(prisma.transaction.update({
              where: { id: existing.id },
              data: { ...data, merchantDisplay: nextDisplayName(existing, displayName) },
            }));
          } else {
            // We joined the sync cursor mid-stream: keep the row rather than drop it.
            creates.push({
              ...data,
              plaidTransactionId: transaction.transaction_id,
              userId,
              categorySource: categorized.source,
              merchantDisplay: displayName,
            });
          }
        }

        applied++;
      }

      if (creates.length > 0) writes.push(prisma.transaction.createMany({ data: creates }));
      if (writes.length > 0) await prisma.$transaction(writes);
    }

    return applied;
  }

  /**
   * Flags the arriving side of a transfer between two linked accounts when only the leaving side
   * was recognised: same amount, another account, a few days apart. Each leaving row explains one
   * arriving row, and one that is already flagged is used up first, so a paycheck is not swallowed.
   *
   * shortcut: a transfer with neither side recognised still counts, match on amount alone if that shows up.
   */
  private static async matchTransfers(userId: string, rules: RuleLike[]): Promise<void> {
    const rows = await prisma.transaction.findMany({
      where: { userId, OR: [{ amount: { lt: 0 } }, { isTransfer: true }] },
      select: {
        id: true, accountId: true, name: true, merchantName: true, amount: true, date: true,
        isTransfer: true, categorySource: true, primaryCategory: true,
      },
      orderBy: [{ date: 'asc' }, { id: 'asc' }],
    });

    const arriving = new Map<number, typeof rows>();
    for (const row of rows) {
      if (row.amount >= 0) continue;
      // "Transfer" with the flag off means the user switched it off; a rule can say the same.
      const mayFlag =
        row.categorySource === 'PLAID' &&
        row.primaryCategory !== 'Transfer' &&
        !rules.some((rule) => rule.setTransfer === false && ruleMatches(rule, row));
      if (!row.isTransfer && !mayFlag) continue;
      const amount = cents(-row.amount);
      arriving.set(amount, [...(arriving.get(amount) ?? []), row]);
    }

    let leaving = rows.filter((row) => row.isTransfer && row.amount > 0 && !isPersonToPerson(row.name));
    const used = new Set<string>();
    const matched: string[] = [];

    for (const flagged of [true, false]) {
      leaving = leaving.filter((out) => {
        const daysApart = (row: { date: Date }) => Math.abs(row.date.getTime() - out.date.getTime()) / 86_400_000;
        const side = (arriving.get(cents(out.amount)) ?? [])
          .filter((row) =>
            row.isTransfer === flagged &&
            row.accountId !== out.accountId &&
            !used.has(row.id) &&
            daysApart(row) <= TRANSFER_MATCH_DAYS
          )
          .sort((a, b) => daysApart(a) - daysApart(b))[0];
        if (!side) return true;
        used.add(side.id);
        if (!flagged) matched.push(side.id);
        return false;
      });
    }

    if (matched.length > 0) {
      await prisma.transaction.updateMany({
        where: { userId, id: { in: matched } },
        data: { isTransfer: true, primaryCategory: 'Transfer' },
      });
    }
  }

  /** The stored rows a batch refers to, by Plaid id: the transactions and the pending rows they replace. */
  private static async loadKnownRows(batch: PlaidTransactionLike[]) {
    const plaidIds = batch.flatMap((transaction) =>
      transaction.pending_transaction_id
        ? [transaction.transaction_id, transaction.pending_transaction_id]
        : [transaction.transaction_id]
    );
    const rows = await prisma.transaction.findMany({
      where: { plaidTransactionId: { in: plaidIds } },
      select: {
        id: true,
        plaidTransactionId: true,
        userId: true,
        notes: true,
        reviewed: true,
        primaryCategory: true,
        categorySource: true,
        isTransfer: true,
        merchantDisplay: true,
      },
    });
    return new Map(rows.map((row) => [row.plaidTransactionId!, row]));
  }

  private static async announceLargeCharges(
    userId: string,
    charges: Map<string, { amount: number; date: Date; name: string }>
  ): Promise<void> {
    const rows = await prisma.transaction.findMany({
      where: { userId, plaidTransactionId: { in: [...charges.keys()] } },
      select: { id: true, plaidTransactionId: true },
    });
    const rowIds = new Map(rows.map((row) => [row.plaidTransactionId, row.id]));

    for (const [plaidId, { amount, date, name }] of charges) {
      await NotifyService.notify(userId, {
        kind: 'large-charge',
        key: rowIds.get(plaidId)!,
        title: `${notificationMoneyWhole(amount)} at ${name}`,
        message: `${notificationMoney(amount)} at ${name} on ${formatDay(date)}. Open Mazzy Money to review it.`,
        tags: ['moneybag'],
        priority: 4,
        click: '/transactions',
      });
    }
  }

  private static async applyRemoved(
    userId: string,
    removed: RemovedTransactionLike[]
  ): Promise<number> {
    const plaidIds = removed.map((entry) => entry.transaction_id).filter(Boolean);
    if (plaidIds.length === 0) {
      return 0;
    }

    const result = await prisma.transaction.deleteMany({
      where: { userId, plaidTransactionId: { in: plaidIds } },
    });

    return result.count;
  }

  /** The household's today as a UTC-midnight date: snapshots are one row per account per day. */
  private static async snapshotBalances(
    balances: Array<{ accountId: string; balance: number }>
  ): Promise<void> {
    const today = householdDay();

    for (const account of balances) {
      await prisma.balanceSnapshot.upsert({
        where: { accountId_date: { accountId: account.accountId, date: today } },
        create: { accountId: account.accountId, date: today, balance: account.balance },
        update: { balance: account.balance },
      });
    }
  }

  /**
   * Upsert https merchant logos from added/modified rows in one SQL statement.
   * Failures are logged and never fail the sync or lose the cursor.
   */
  private static async storeMerchantLogos(
    userId: string,
    added: PlaidTransactionLike[],
    modified: PlaidTransactionLike[]
  ): Promise<void> {
    const logos = new Map<string, string>();
    for (const tx of [...added, ...modified]) {
      const name = tx.merchant_name?.trim();
      const url = tx.logo_url?.trim();
      if (name && url && isHttpsUrl(url)) {
        logos.set(name, url);
      }
    }
    if (logos.size === 0) return;

    try {
      const names = [...logos.keys()];
      const urls = names.map((name) => logos.get(name)!);
      await prisma.$executeRaw`
        INSERT INTO "merchant_logos" ("userId", "name", "url")
        SELECT ${userId}, u.name, u.url
        FROM UNNEST(${names}::text[], ${urls}::text[]) AS u(name, url)
        ON CONFLICT ("userId", "name") DO UPDATE SET "url" = EXCLUDED."url"
      `;
    } catch (error) {
      console.error(`Could not store merchant logos for user ${userId}:`, error);
    }
  }

  /**
   * One-time institution logo backfill for existing Plaid Items with `institutionLogo === null`.
   * Returns '' when Plaid has no logo so it is not asked again, or undefined on error/skip.
   */
  private static async fetchInstitutionLogo(item: PlaidItem): Promise<string | undefined> {
    if (!isPlaidInstitutionId(item.institutionId)) {
      return undefined;
    }

    try {
      const response = await plaidClient.institutionsGetById({
        institution_id: item.institutionId,
        country_codes: [CountryCode.Us],
        options: { include_optional_metadata: true },
      });
      return response.data.institution.logo?.trim() || '';
    } catch (error: any) {
      console.error(
        `Could not fetch institution logo for item ${item.id}:`,
        plaidErrorCode(error) ?? error?.message ?? error
      );
      return undefined;
    }
  }

  /**
   * The user's "tell me about charges over this" amount, or null when the pushes are off.
   */
  private static async largeChargeThreshold(userId: string): Promise<number | null> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { notifyLargeOver: true },
    });

    const threshold = user?.notifyLargeOver;
    return typeof threshold === 'number' && Number.isFinite(threshold) ? threshold : null;
  }

  private static categorizePlaidTransaction(
    transaction: PlaidTransactionLike,
    accountId: string,
    rules: RuleLike[]
  ) {
    const pfc = transaction.personal_finance_category ?? null;

    return categorize(
      {
        name: transaction.name,
        merchantName: transaction.merchant_name ?? null,
        amount: roundCents(transaction.amount),
        accountId,
        pfcPrimary: pfc?.primary ?? null,
        pfcDetailed: pfc?.detailed ?? null,
      },
      rules
    );
  }
}

/**
 * The display name a row should carry after this sync (plan E4).
 *
 * A rule's `setMerchant` wins: it is the household's own name. When the bank sends no
 * `merchant_name`, the memo is cleaned into something a person can read ("Withdrawal /
 * DAVES HOT CHICKEN 1225 EL PASO TX Date …" -> "Daves Hot Chicken"). When Plaid does send a
 * merchant name, it is already readable and stays the only name on the row.
 */
function displayNameFor(
  transaction: PlaidTransactionLike,
  categorized: { merchantDisplay: string | null }
): string | null {
  if (categorized.merchantDisplay) {
    return categorized.merchantDisplay;
  }

  const merchantName = transaction.merchant_name?.trim();
  if (merchantName) {
    return null;
  }

  return cleanMerchantName(transaction.name) || null;
}

/**
 * What a re-synced row's `merchantDisplay` becomes: only a row that has none gets the new
 * name. A name a rule or the user put there is never overwritten by a replay.
 */
function nextDisplayName(
  existing: { merchantDisplay: string | null },
  proposed: string | null
): string | null {
  return existing.merchantDisplay ?? proposed;
}

/**
 * Splits updates into write batches, in order. A transaction that touches a row already in the
 * current batch (a repeat, or the posted version of a pending row beside it) starts a new one,
 * because it has to see the result of the first.
 */
export function* batches(items: PlaidTransactionLike[]): Generator<PlaidTransactionLike[]> {
  let batch: PlaidTransactionLike[] = [];
  let touched = new Set<string>();

  for (const item of items) {
    const ids = [item.transaction_id, item.pending_transaction_id].filter((id): id is string => Boolean(id));
    if (batch.length >= WRITE_BATCH_SIZE || ids.some((id) => touched.has(id))) {
      yield batch;
      batch = [];
      touched = new Set();
    }
    batch.push(item);
    ids.forEach((id) => touched.add(id));
  }
  if (batch.length > 0) yield batch;
}

/** Fields that always come straight from Plaid, whatever the category source is. */
function plaidFields(transaction: PlaidTransactionLike, accountId: string) {
  const pfc = transaction.personal_finance_category ?? null;

  return {
    accountId,
    name: transaction.name,
    merchantName: transaction.merchant_name ?? null,
    amount: roundCents(transaction.amount),
    date: new Date(transaction.date),
    authorizedDate: transaction.authorized_date ? new Date(transaction.authorized_date) : null,
    pending: transaction.pending ?? false,
    pendingTransactionId: transaction.pending_transaction_id ?? null,
    pfcPrimary: pfc?.primary ?? null,
    pfcDetailed: pfc?.detailed ?? null,
    categories: transaction.category ?? [],
    detailedCategory: pfc?.detailed ?? null,
    city: transaction.location?.city ?? null,
    region: transaction.location?.region ?? null,
    country: transaction.location?.country ?? null,
  };
}

/** Money stays Float in the schema, so every stored amount is rounded to cents. */
function isOlderThanReviewWindow(date: Date, now: Date = new Date()): boolean {
  return date.getTime() < startOfUtcDay(now).getTime() - REVIEW_WINDOW_DAYS * 24 * 60 * 60 * 1000;
}

function roundCents(amount: number): number {
  return Math.round(amount * 100) / 100;
}

function startOfUtcDay(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/** `YYYY-MM-DD` for a UTC-midnight date, for notification keys and message text. */
function formatDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** A short reason for `lastError` that can never contain the access token. */
function describeError(error: any, accessToken: string): string {
  const code = plaidErrorCode(error);
  if (code) {
    return code;
  }

  const raw = typeof error?.message === 'string' ? error.message : 'Unknown error';
  const withoutToken = accessToken ? raw.split(accessToken).join('[redacted]') : raw;

  return withoutToken.length > 200 ? `${withoutToken.slice(0, 200)}…` : withoutToken;
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

/** Real Plaid institution ids start with `ins_`; skips legacy `'unknown'` or synthetic ids. */
function isPlaidInstitutionId(institutionId: string | null | undefined): boolean {
  return typeof institutionId === 'string' && /^ins_\S+/.test(institutionId.trim());
}
