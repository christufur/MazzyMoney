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

/** Money out per month and category, added up by Postgres. Oldest month first. */
const monthlySpending = (userId: string, from: Date): Promise<Array<{ month: string; category: string; amount: number }>> =>
  sql.unsafe(
    `SELECT to_char(month, 'YYYY-MM') AS month, category, amount FROM (
       SELECT date_trunc('month', date) AS month, ${CATEGORY_SQL} AS category, sum(amount)::float8 AS amount
       FROM transactions
       WHERE "userId" = $1 AND ${COUNTED_SQL} AND amount > 0 AND date >= $2::timestamp
       GROUP BY 1, 2) m
     ORDER BY 1, 2`,
    [userId, ts(from)]
  );

/** Round a money amount to cents at the point it is returned, never on stored values. */
export const cents = (n: number) => Math.round(n * 100) / 100;

export class AnalyticsService {
  /**
   * Get spending trends over time
   */
  static async getSpendingTrends(userId: string, months: number = 12) {
    const startDate = monthsAgo(months);

    const monthlyData = new Map<string, Record<string, number>>();
    for (const row of await monthlySpending(userId, startDate)) {
      const month = monthlyData.get(row.month) ?? {};
      month[row.category] = row.amount;
      monthlyData.set(row.month, month);
    }

    return Array.from(monthlyData.entries()).map(([month, data]) => ({
      month,
      ...Object.fromEntries(
        Object.entries(data).map(([category, amount]) => [category, cents(amount)])
      )
    }));
  }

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

  /**
   * Get spending patterns by day of week
   */
  static async getSpendingByDayOfWeek(userId: string) {
    const rows: Array<{ dow: number; total: number; count: number }> = await sql.unsafe(
      `SELECT extract(dow FROM date)::int AS dow, sum(total)::float8 AS total, sum(count)::int AS count
       FROM (SELECT date, sum(amount) AS total, count(*) AS count FROM transactions
             WHERE "userId" = $1 AND ${COUNTED_SQL} AND amount > 0 GROUP BY date) days
       GROUP BY 1`,
      [userId]
    );
    const byDay = new Map(rows.map((row) => [row.dow, row]));

    // Postgres counts Sunday as 0; the page lists Monday first.
    return ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((day, index) => {
      const { total, count } = byDay.get((index + 1) % 7) ?? { total: 0, count: 0 };
      return {
        day,
        totalSpent: cents(total),
        transactionCount: count,
        averageSpent: count > 0 ? cents(total / count) : 0,
      };
    });
  }

  /**
   * Get monthly spending summary
   */
  static async getMonthlySummary(userId: string, year: number) {
    const startDate = new Date(Date.UTC(year, 0, 1));
    const endDate = new Date(Date.UTC(year + 1, 0, 1));

    const rows: Array<{ month: number; category: string; income: number; expenses: number }> = await sql.unsafe(
      `SELECT extract(month FROM date)::int AS month, ${CATEGORY_SQL} AS category,
         coalesce(-sum(amount) FILTER (WHERE amount < 0), 0)::float8 AS income,
         coalesce(sum(amount) FILTER (WHERE amount >= 0), 0)::float8 AS expenses
       FROM transactions
       WHERE "userId" = $1 AND ${COUNTED_SQL} AND date >= $2::timestamp AND date < $3::timestamp
       GROUP BY 1, 2 ORDER BY 1, 2`,
      [userId, ts(startDate), ts(endDate)]
    );

    return Array.from({ length: 12 }, (_, index) => {
      const inMonth = rows.filter((row) => row.month === index + 1);
      const income = cents(inMonth.reduce((sum, row) => sum + row.income, 0));
      const expenses = cents(inMonth.reduce((sum, row) => sum + row.expenses, 0));
      const top = inMonth.reduce((best, row) => (row.expenses > best.expenses ? row : best), { category: 'Other', expenses: 0 });
      return {
        month: index + 1,
        income,
        expenses,
        categories: {},
        netIncome: cents(income - expenses),
        topCategory: top.category,
      };
    });
  }

  /**
   * Get spending forecast based on historical data
   */
  static async getSpendingForecast(userId: string) {
    const rows = await monthlySpending(userId, monthsAgo(6));
    const months = new Set(rows.map((row) => row.month)).size;

    // Average monthly spending by category
    const categoryAverages = new Map<string, number>();
    for (const row of rows) {
      categoryAverages.set(row.category, (categoryAverages.get(row.category) ?? 0) + row.amount / months);
    }

    // Generate forecast for next month
    const forecast = Array.from(categoryAverages.entries()).map(([category, average]) => ({
      category,
      predictedAmount: cents(average),
      confidence: Math.min(months / 6, 1) // Confidence based on data availability
    }));

    return {
      forecast: forecast.sort((a, b) => b.predictedAmount - a.predictedAmount),
      totalPredicted: cents(forecast.reduce((sum, item) => sum + item.predictedAmount, 0)),
      dataQuality: Math.min(months / 6, 1)
    };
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
