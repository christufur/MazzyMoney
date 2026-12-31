import { createRouter } from '../http/types';
import { prisma } from '../lib/prisma';
import { sql, ts } from '../lib/db';
import { authenticateToken } from '../middleware/auth';
import { responseCache } from '../http/cache';
import { TransactionSyncService } from '../services/transactionSyncService';
import { CATEGORIES } from '../services/categories';
import { cents, monthsAgo } from '../services/analyticsService';
import { cleanMerchantName } from '../services/merchantNames';
import { listTransactions } from '../services/transactionQueries';

const router = createRouter();
router.use('*', authenticateToken, responseCache);

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;
const MAX_BULK_IDS = 500;
const NOTES_MAX_LENGTH = 500;

/** A positive integer query value, or the fallback when it is missing or junk. */
const positiveInt = (value: unknown, fallback: number): number => {
  const parsed = typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

const isBoolean = (value: unknown): value is boolean => typeof value === 'boolean';

const isCategory = (value: unknown): value is string =>
  typeof value === 'string' && (CATEGORIES as readonly string[]).includes(value);

/**
 * GET /api/transactions
 * Get cached transactions with filtering and pagination.
 *
 * Hidden rows are left out unless `includeHidden=true`; transfers are shown by
 * default (`transfers=exclude|only` changes that). The list is for browsing, so
 * the money totals in `summary` still never count transfers or hidden rows.
 */
router.get('/', async (c) => {
  try {
    const userId = c.var.user.id;
    const {
      page = '1',
      limit = String(DEFAULT_PAGE_SIZE),
      category,
      accountId,
      search,
      dateFrom,
      dateTo,
      amountMin,
      amountMax,
      type, // 'income', 'expense', or 'all'
      reviewed,
      includeHidden,
      transfers,
    } = c.req.query();

    const pageNum = positiveInt(page, 1);
    const limitNum = Math.min(positiveInt(limit, DEFAULT_PAGE_SIZE), MAX_PAGE_SIZE);

    return c.json(await listTransactions({
      userId,
      category: category || undefined,
      accountId: accountId || undefined,
      search: search?.trim() || undefined,
      dateFrom: dateFrom ? new Date(dateFrom) : undefined,
      dateTo: dateTo ? new Date(dateTo) : undefined,
      amountMin: amountMin ? parseFloat(amountMin) : undefined,
      amountMax: amountMax ? parseFloat(amountMax) : undefined,
      type,
      reviewed: reviewed === 'true' ? true : reviewed === 'false' ? false : undefined,
      includeHidden: includeHidden === 'true',
      transfers,
    }, pageNum, limitNum));
  } catch (error: any) {
    console.error('Error fetching transactions:', error);
    return c.json({ error: 'Failed to fetch transactions' }, 500);
  }
});

/**
 * GET /api/transactions/review-count
 * How many rows the review queue still has (not reviewed, not hidden).
 */
router.get('/review-count', async (c) => {
  try {
    const userId = c.var.user.id;
    const [{ count }] = await sql`
      SELECT count(*)::int AS count FROM transactions
      WHERE "userId" = ${userId} AND reviewed = false AND hidden = false`;

    return c.json({ count });
  } catch (error: any) {
    console.error('Error counting transactions to review:', error);
    return c.json({ error: 'Failed to count transactions to review' }, 500);
  }
});

/**
 * GET /api/transactions/categories
 * Get spending by category (cached)
 */
router.get('/categories', async (c) => {
  try {
    const userId = c.var.user.id;
    const { dateFrom, dateTo } = c.req.query();

    const rows: Array<{ category: string; amount: number; transactionCount: number }> = await sql`
      SELECT "primaryCategory" AS category, sum(amount)::float8 AS amount, count(*)::int AS "transactionCount"
      FROM transactions
      WHERE "userId" = ${userId} AND "isTransfer" = false AND hidden = false
        AND amount > 0 AND "primaryCategory" IS NOT NULL
        AND date >= ${dateFrom ? ts(new Date(dateFrom)) : '-infinity'}::text::timestamp
        AND date <= ${dateTo ? ts(new Date(dateTo)) : 'infinity'}::text::timestamp
      GROUP BY 1 ORDER BY 2 DESC, 1`;

    return c.json(rows.map((row) => ({ ...row, amount: cents(row.amount) })));
  } catch (error: any) {
    console.error('Error fetching categories:', error);
    return c.json({ error: 'Failed to fetch categories' }, 500);
  }
});

/**
 * GET /api/transactions/monthly-trends
 * Get monthly income vs expenses trends
 */
router.get('/monthly-trends', async (c) => {
  try {
    const userId = c.var.user.id;
    const { months = '12' } = c.req.query();

    const monthsBack = parseInt(months as string);
    const startDate = monthsAgo(monthsBack);

    // Transfers and hidden rows are excluded so they never look like income or expenses.
    const rows: Array<{ month: string; expenses: number; income: number; count: number }> = await sql`
      SELECT date_trunc('month', date)::date::text AS month,
        coalesce(sum(amount) FILTER (WHERE amount > 0), 0)::float8 AS expenses,
        coalesce(-sum(amount) FILTER (WHERE amount < 0), 0)::float8 AS income,
        count(*)::int AS count
      FROM transactions
      WHERE "userId" = ${userId} AND date >= ${ts(startDate)}::timestamp
        AND "isTransfer" = false AND hidden = false
      GROUP BY date_trunc('month', date)
      ORDER BY 1`;

    const formattedData = rows.map((row) => ({
      month: new Date(`${row.month}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }),
      expenses: cents(row.expenses),
      income: cents(row.income),
      transactionCount: row.count,
      netAmount: cents(row.income - row.expenses),
    }));

    return c.json(formattedData);
  } catch (error: any) {
    console.error('Error fetching monthly trends:', error);
    return c.json({ error: 'Failed to fetch monthly trends' }, 500);
  }
});

/**
 * POST /api/transactions/sync
 * Body: { force?: boolean }
 * Starts a background sync and returns at once; the client polls /sync-status.
 */
router.post('/sync', async (c) => {
  try {
    const userId = c.var.user.id;
    const force = Boolean(c.var.body?.force);

    // One run per user at a time: a second click must not start a parallel pull.
    const syncing = await prisma.plaidItem.count({
      where: { userId, status: 'SYNCING' },
    });

    if (syncing > 0) {
      return c.json({
        error: 'Sync already in progress',
        status: 'SYNCING',
      }, 409);
    }

    const syncPromise = force
      ? TransactionSyncService.fullResync(userId)
      : TransactionSyncService.syncUser(userId);

    // Don't await - let it run in background
    syncPromise.catch(error => {
      console.error(`Background sync failed for user ${userId}:`, error);
    });

    return c.json({
      message: 'Sync started',
      status: 'SYNCING',
    });
  } catch (error: any) {
    console.error('Error starting sync:', error);
    return c.json({ error: 'Failed to start sync' }, 500);
  }
});

/**
 * GET /api/transactions/sync-status
 * Get current sync status
 */
router.get('/sync-status', async (c) => {
  try {
    const userId = c.var.user.id;
    const status = await TransactionSyncService.getSyncStatus(userId);
    return c.json(status);
  } catch (error: any) {
    console.error('Error fetching sync status:', error);
    return c.json({ error: 'Failed to fetch sync status' }, 500);
  }
});

/**
 * PUT /api/transactions/bulk
 * Body: { ids: string[], category?, reviewed?, hidden?, isTransfer? }
 *
 * All ids must belong to the user, otherwise nothing changes. A category change
 * marks the category as the user's own so a later sync never overwrites it (H8).
 * Registered before PUT /:id so "bulk" is not read as an id.
 */
router.put('/bulk', async (c) => {
  try {
    const userId = c.var.user.id;
    const { ids, category, reviewed, hidden, isTransfer } = c.var.body ?? {};

    if (
      !Array.isArray(ids) ||
      ids.length === 0 ||
      ids.length > MAX_BULK_IDS ||
      ids.some(id => typeof id !== 'string' || id.trim() === '')
    ) {
      return c.json({
        error: `ids must be an array of 1 to ${MAX_BULK_IDS} transaction ids`,
      }, 400);
    }

    const uniqueIds = Array.from(new Set(ids as string[]));
    const data: any = {};

    if (category !== undefined) {
      if (!isCategory(category)) {
        return c.json({ error: 'Unknown category' }, 400);
      }
      data.primaryCategory = category;
      data.categorySource = 'USER';
      // An explicit isTransfer in the body, read below, still wins.
      if (category === 'Transfer') data.isTransfer = true;
    }

    const flags: Array<[string, unknown]> = [
      ['reviewed', reviewed],
      ['hidden', hidden],
      ['isTransfer', isTransfer],
    ];

    for (const [field, value] of flags) {
      if (value === undefined) continue;
      if (!isBoolean(value)) {
        return c.json({ error: `${field} must be true or false` }, 400);
      }
      data[field] = value;
    }

    if (Object.keys(data).length === 0) {
      return c.json({ error: 'Nothing to update' }, 400);
    }

    const owned = await prisma.transaction.count({
      where: { userId, id: { in: uniqueIds } },
    });

    if (owned !== uniqueIds.length) {
      return c.json({
        error: 'One or more transactions do not belong to you',
      }, 403);
    }

    const result = await prisma.transaction.updateMany({
      where: { userId, id: { in: uniqueIds } },
      data,
    });

    return c.json({ updated: result.count });
  } catch (error: any) {
    console.error('Error bulk updating transactions:', error);
    return c.json({ error: 'Failed to update transactions' }, 500);
  }
});

/**
 * POST /api/transactions/clean-names
 * One-time backfill (plan E4): give a readable name to the rows the bank sent as a raw memo.
 *
 * Only rows with no `merchantName` (Plaid had none) and no `merchantDisplay` (no rule renamed
 * it and the user never set one) are touched, so running it twice changes nothing the second
 * time and a name the household chose is never replaced. Registered before the `/:id` routes.
 */
router.post('/clean-names', async (c) => {
  try {
    const userId = c.var.user.id;

    const rows = await prisma.transaction.findMany({
      where: { userId, merchantName: null, merchantDisplay: null },
      select: { id: true, name: true },
    });

    let updated = 0;

    for (const row of rows) {
      const cleaned = cleanMerchantName(row.name);
      // The cleaner falls back to the memo when it has nothing to strip, so a row that would
      // only be renamed to itself is left alone.
      if (!cleaned || cleaned === row.name) {
        continue;
      }

      await prisma.transaction.update({ where: { id: row.id }, data: { merchantDisplay: cleaned } });
      updated++;
    }

    return c.json({ updated });
  } catch (error: any) {
    console.error('Error cleaning merchant names:', error);
    return c.json({ error: 'Failed to clean merchant names' }, 500);
  }
});

/**
 * PUT /api/transactions/:id/category
 * Update transaction category and learn from correction
 */
router.put('/:id/category', async (c) => {
  try {
    const { id } = c.req.param();
    const { category } = c.var.body;
    const userId = c.var.user.id;

    if (!category) {
      return c.json({ error: 'Category is required' }, 400);
    }

    if (!isCategory(category)) {
      return c.json({ error: 'Unknown category' }, 400);
    }

    // Verify transaction belongs to user
    const transaction = await prisma.transaction.findFirst({
      where: { id, userId },
    });

    if (!transaction) {
      return c.json({ error: 'Transaction not found' }, 404);
    }

    // Update transaction category. Correcting a category makes the user the owner of it,
    // so later syncs never overwrite it (H8).
    const updatedTransaction = await prisma.transaction.update({
      where: { id },
      data: {
        primaryCategory: category,
        categorySource: 'USER',
        // Totals skip the flag, not the category name, so the two must agree.
        ...(category === 'Transfer' ? { isTransfer: true } : {}),
      },
    });

    return c.json({
      success: true,
      transaction: {
        id: updatedTransaction.id,
        primaryCategory: updatedTransaction.primaryCategory,
      },
    });
  } catch (error: any) {
    console.error('Error updating transaction category:', error);
    return c.json({ error: 'Failed to update transaction category' }, 500);
  }
});

/**
 * PUT /api/transactions/:id/notes
 * Update transaction notes
 */
router.put('/:id/notes', async (c) => {
  try {
    const { id } = c.req.param();
    const { notes } = c.var.body;
    const userId = c.var.user.id;

    if (notes !== undefined && notes !== null && typeof notes !== 'string') {
      return c.json({ error: 'Notes must be text' }, 400);
    }

    if (typeof notes === 'string' && notes.length > NOTES_MAX_LENGTH) {
      return c.json({
        error: `Notes must be ${NOTES_MAX_LENGTH} characters or fewer`,
      }, 400);
    }

    // Verify transaction belongs to user
    const transaction = await prisma.transaction.findFirst({
      where: { id, userId },
    });

    if (!transaction) {
      return c.json({ error: 'Transaction not found' }, 404);
    }

    // Update transaction notes
    const updatedTransaction = await prisma.transaction.update({
      where: { id },
      data: { notes: notes || null },
    });

    return c.json({
      success: true,
      transaction: {
        id: updatedTransaction.id,
        notes: updatedTransaction.notes,
      },
    });
  } catch (error: any) {
    console.error('Error updating transaction notes:', error);
    return c.json({ error: 'Failed to update transaction notes' }, 500);
  }
});

/**
 * PUT /api/transactions/:id
 * Body: { reviewed?, hidden?, isTransfer? }
 * The row-level review/hide/transfer switches (W4.1).
 */
router.put('/:id', async (c) => {
  try {
    const { id } = c.req.param();
    const userId = c.var.user.id;
    const { reviewed, hidden, isTransfer } = c.var.body ?? {};

    const data: any = {};
    const flags: Array<[string, unknown]> = [
      ['reviewed', reviewed],
      ['hidden', hidden],
      ['isTransfer', isTransfer],
    ];

    for (const [field, value] of flags) {
      if (value === undefined) continue;
      if (!isBoolean(value)) {
        return c.json({ error: `${field} must be true or false` }, 400);
      }
      data[field] = value;
    }

    if (Object.keys(data).length === 0) {
      return c.json({ error: 'Nothing to update' }, 400);
    }

    const transaction = await prisma.transaction.findFirst({
      where: { id, userId },
    });

    if (!transaction) {
      return c.json({ error: 'Transaction not found' }, 404);
    }

    const updatedTransaction = await prisma.transaction.update({
      where: { id },
      data,
    });

    return c.json({
      success: true,
      transaction: {
        id: updatedTransaction.id,
        reviewed: updatedTransaction.reviewed,
        hidden: updatedTransaction.hidden,
        isTransfer: updatedTransaction.isTransfer,
      },
    });
  } catch (error: any) {
    console.error('Error updating transaction:', error);
    return c.json({ error: 'Failed to update transaction' }, 500);
  }
});

export default router;
