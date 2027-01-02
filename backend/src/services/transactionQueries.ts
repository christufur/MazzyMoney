// The transaction list: one filter, two queries that run side by side (the page, and the totals).
import { sql, ts } from '../lib/db';
import { cents } from './analyticsService';

export interface TransactionFilter {
  userId: string;
  category?: string;
  accountId?: string;
  search?: string;
  dateFrom?: Date;
  dateTo?: Date;
  amountMin?: number;
  amountMax?: number;
  type?: string;
  reviewed?: boolean;
  includeHidden: boolean;
  transfers?: string;
}

/** Must stay identical to the expression in migration 20261231000000_read_performance. */
const SEARCH_TEXT = `("name" || chr(1) || coalesce("merchantName", '') || chr(1) || coalesce("merchantDisplay", '') || chr(1) || coalesce("notes", ''))`;

const iso = (column: string) => `to_char(t."${column}", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "${column}"`;

/** Every column of a transaction, dates as the ISO text the API has always returned. */
const COLUMNS = [
  ...[
    'id', 'plaidTransactionId', 'importHash', 'userId', 'accountId', 'name', 'merchantName', 'amount',
  ].map((column) => `t."${column}"`),
  iso('date'), iso('authorizedDate'), iso('postedDate'),
  ...[
    'primaryCategory', 'detailedCategory', 'categories', 'pfcPrimary', 'pfcDetailed', 'merchantDisplay',
    'notes', 'pending', 'pendingTransactionId', 'isTransfer', 'hidden', 'reviewed', 'city', 'region', 'country',
  ].map((column) => `t."${column}"`),
  't."categorySource"::text AS "categorySource"',
  iso('createdAt'), iso('updatedAt'),
].join(', ');

/** Conditions with numbered parameters; no value is ever written into the SQL text. */
function buildWhere(filter: TransactionFilter): { where: string; params: unknown[] } {
  const params: unknown[] = [];
  const conditions: string[] = [];
  const add = (condition: (placeholder: string) => string, value: unknown) => {
    params.push(value);
    conditions.push(condition(`$${params.length}`));
  };

  add((p) => `"userId" = ${p}`, filter.userId);
  if (filter.reviewed !== undefined) add((p) => `reviewed = ${p}`, filter.reviewed);
  if (!filter.includeHidden) conditions.push('NOT hidden');
  if (filter.transfers === 'exclude') conditions.push('NOT "isTransfer"');
  if (filter.transfers === 'only') conditions.push('"isTransfer"');
  if (filter.category) add((p) => `"primaryCategory" = ${p}`, filter.category);
  if (filter.accountId) add((p) => `"accountId" = ${p}`, filter.accountId);
  if (filter.search) {
    // `%` and `_` are ordinary characters in a merchant name, not wildcards.
    const literal = filter.search.replace(/[\\%_]/g, '\\$&');
    add((p) => `${SEARCH_TEXT} ILIKE ${p}`, `%${literal}%`);
  }
  if (filter.dateFrom) add((p) => `date >= ${p}::timestamp`, ts(filter.dateFrom));
  if (filter.dateTo) add((p) => `date <= ${p}::timestamp`, ts(filter.dateTo));
  if (filter.amountMin !== undefined) add((p) => `amount >= ${p}::float8`, filter.amountMin);
  if (filter.amountMax !== undefined) add((p) => `amount <= ${p}::float8`, filter.amountMax);
  if (filter.type === 'income') conditions.push('amount < 0');
  if (filter.type === 'expense') conditions.push('amount > 0');

  return { where: conditions.join(' AND '), params };
}

export async function listTransactions(filter: TransactionFilter, page: number, limit: number) {
  const { where, params } = buildWhere(filter);
  const skip = (page - 1) * limit;

  const [rows, [totals]] = await Promise.all([
    // Pick the page's ids first, so only those 50 rows are read in full.
    sql.unsafe(
      `SELECT ${COLUMNS}, json_build_object(
         'id', a.id, 'name', a.name, 'type', a.type, 'subtype', a.subtype, 'mask', a.mask) AS account
       FROM (SELECT id FROM transactions WHERE ${where}
             ORDER BY date DESC, id DESC LIMIT ${limit} OFFSET ${skip}) page
       JOIN transactions t ON t.id = page.id
       JOIN accounts a ON a.id = t."accountId"
       ORDER BY t.date DESC, t.id DESC`,
      params
    ),
    // Transfers and hidden rows are listed but never counted as money in or out (H6).
    sql.unsafe(
      `SELECT count(*)::int AS "totalCount",
         count(*) FILTER (WHERE counted)::int AS counted,
         coalesce(sum(amount) FILTER (WHERE counted), 0)::float8 AS total,
         count(*) FILTER (WHERE counted AND amount < 0)::int AS "incomeCount",
         coalesce(sum(amount) FILTER (WHERE counted AND amount < 0), 0)::float8 AS income,
         count(*) FILTER (WHERE counted AND amount > 0)::int AS "expenseCount",
         coalesce(sum(amount) FILTER (WHERE counted AND amount > 0), 0)::float8 AS expenses
       FROM (SELECT amount, (NOT hidden AND NOT "isTransfer") AS counted
             FROM transactions WHERE ${where}) m`,
      params
    ),
  ]);

  const income = cents(Math.abs(totals.income));
  const expenses = cents(totals.expenses);

  return {
    transactions: rows,
    pagination: {
      currentPage: page,
      totalPages: Math.ceil(totals.totalCount / limit),
      totalCount: totals.totalCount,
      hasNext: skip + limit < totals.totalCount,
      hasPrev: page > 1,
    },
    summary: {
      totalTransactions: totals.counted,
      totalAmount: cents(totals.total),
      income,
      incomeCount: totals.incomeCount,
      expenses,
      expenseCount: totals.expenseCount,
      netAmount: cents(income - expenses),
    },
  };
}
