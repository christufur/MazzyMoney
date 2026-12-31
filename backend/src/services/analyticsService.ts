import { sql, ts } from '../lib/db';

/**
 * A transaction that counts toward income, expense, and budget totals.
 *
 * Plaid amounts are positive for money out and negative for money in. Transfers
 * between the user's own accounts and credit-card payments are flagged by the
 * sync, and a user can hide a transaction; neither may count as income or an
 * expense anywhere (H6). Spread this into every `where` that feeds a total.
 */
export const COUNTED = { isTransfer: false, hidden: false } as const;

/**
 * The start of the day `months` months back, in UTC like the stored dates. Clamped to the shorter
 * month: a month before Dec 31 is Nov 30, where `setMonth` would overflow to Dec 1 and lose a month.
 */
export function monthsAgo(months: number, now: Date = new Date()): Date {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() - months;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(now.getUTCDate(), lastDay)));
}

/** The same rule for the SQL in this file. */
const COUNTED_SQL = '"isTransfer" = false AND hidden = false';
const CATEGORY_SQL = `coalesce(nullif("primaryCategory", ''), 'Other')`;

/** Round a money amount to cents at the point it is returned, never on stored values. */
export const cents = (n: number) => Math.round(n * 100) / 100;

export class AnalyticsService {
  /** Money out for each day from `from` to `to`, both days included. Days without spending are absent. */
  static async getDailySpending(userId: string, from: Date, to: Date): Promise<Array<{ date: string; amount: number }>> {
    const rows: Array<{ date: string; amount: number }> = await sql.unsafe(
      `SELECT to_char(date, 'YYYY-MM-DD') AS date, sum(amount)::float8 AS amount
       FROM transactions
       WHERE "userId" = $1 AND ${COUNTED_SQL} AND amount > 0 AND date >= $2::timestamp AND date <= $3::timestamp
       GROUP BY 1 ORDER BY 1`,
      [userId, ts(from), ts(to)]
    );
    return rows.map((row) => ({ date: row.date, amount: cents(row.amount) }));
  }

  /**
   * Get spending insights and anomalies
   *
   * Compares the current calendar month so far (UTC day 1 up to now) with the
   * same day range of the previous month (UTC day 1 up to the same day of the
   * month, capped at the last day of that month).
   *
   * `percentChange` is `null` when the category had no spending in that stretch
   * of last month: there is no baseline, so there is no percentage. The change
   * itself is still returned, and the screen reads it as "new this month".
   */
  static async getSpendingInsights(userId: string) {
    const now = new Date();
    const year = now.getUTCFullYear();
    const month = now.getUTCMonth();
    const day = now.getUTCDate();

    const thisMonthStart = new Date(Date.UTC(year, month, 1));
    const previousMonthStart = new Date(Date.UTC(year, month - 1, 1));
    const lastDayOfPreviousMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    // Exclusive end: the day after the capped day-of-month.
    const previousMonthEnd = new Date(
      Date.UTC(year, month - 1, Math.min(day, lastDayOfPreviousMonth) + 1)
    );

    const [lastMonthData, thisMonthData] = await Promise.all([
      this.getSpendingByCategoryInRange(userId, previousMonthStart, previousMonthEnd),
      this.getSpendingByCategoryInRange(userId, thisMonthStart, now)
    ]);

    const insights = [];

    // Compare spending by category
    for (const [category, thisMonthAmount] of Object.entries(thisMonthData)) {
      const lastMonthAmount = lastMonthData[category] || 0;
      const change = cents(thisMonthAmount - lastMonthAmount);
      // No spending last month means no percentage to compute: the category is new,
      // and calling that "up 100%" would invent a baseline. The screen says "new this month".
      const percentChange =
        lastMonthAmount > 0
          ? Math.round((change / lastMonthAmount) * 10000) / 100
          : null;

      // A new category is news once it is more than pocket change; a category with a
      // baseline is news when it moved by more than a fifth.
      const significant =
        percentChange === null
          ? thisMonthAmount > 20
          : Math.abs(percentChange) > 20;

      if (significant) {
        insights.push({
          category,
          change,
          percentChange,
          type: change > 0 ? 'increase' : 'decrease',
          severity: percentChange === null || Math.abs(percentChange) > 50 ? 'high' : 'medium'
        });
      }
    }

    return insights;
  }

  /**
   * Get top merchants analysis, for all time or between `from` and `to` (both days included).
   */
  static async getTopMerchants(userId: string, limit: number = 10, from?: Date, to?: Date) {
    const rows: Array<{ name: string; category: string; spent: number; count: number; last: string }> =
      await sql.unsafe(
        `SELECT "merchantName" AS name, ${CATEGORY_SQL} AS category, sum(amount)::float8 AS spent,
           count(*)::int AS count, max(date)::text AS last
         FROM transactions
         WHERE "userId" = $1 AND ${COUNTED_SQL} AND amount > 0 AND "merchantName" IS NOT NULL
           AND date >= $2::timestamp AND date <= $3::timestamp
         GROUP BY 1, 2 ORDER BY 1, 2`,
        [userId, from ? ts(from) : '-infinity', to ? ts(to) : 'infinity']
      );

    const merchants = new Map<string, { spent: number; count: number; categories: string[]; last: string }>();
    for (const row of rows) {
      const merchant = merchants.get(row.name) ?? { spent: 0, count: 0, categories: [], last: '' };
      merchant.spent += row.spent;
      merchant.count += row.count;
      merchant.categories.push(row.category);
      if (row.last > merchant.last) merchant.last = row.last;
      merchants.set(row.name, merchant);
    }

    return [...merchants]
      .map(([name, merchant]) => ({
        name,
        totalSpent: cents(merchant.spent),
        transactionCount: merchant.count,
        categories: merchant.categories,
        lastTransaction: new Date(`${merchant.last.replace(' ', 'T')}Z`),
        averageSpent: cents(merchant.spent / merchant.count),
      }))
      .sort((a, b) => b.totalSpent - a.totalSpent)
      .slice(0, limit);
  }

  private static async getSpendingByCategoryInRange(userId: string, startDate: Date, endDate: Date) {
    const rows: Array<{ category: string; amount: number }> = await sql.unsafe(
      `SELECT ${CATEGORY_SQL} AS category, sum(amount)::float8 AS amount
       FROM transactions
       WHERE "userId" = $1 AND ${COUNTED_SQL} AND amount > 0 AND date >= $2::timestamp AND date < $3::timestamp
       GROUP BY 1 ORDER BY 1`,
      [userId, ts(startDate), ts(endDate)]
    );
    return Object.fromEntries(rows.map((row) => [row.category, cents(row.amount)]));
  }
}
