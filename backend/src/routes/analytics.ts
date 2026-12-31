import { createRouter } from '../http/types';
import { authenticateToken } from '../middleware/auth';
import { responseCache } from '../http/cache';
import { AnalyticsService } from '../services/analyticsService';

const router = createRouter();
router.use('*', authenticateToken, responseCache);

/**
 * GET /api/analytics/daily-spending?dateFrom=YYYY-MM-DD&dateTo=YYYY-MM-DD
 * Money out for each day in the range, both days included
 */
router.get('/daily-spending', async (c) => {
  try {
    const from = new Date(c.req.query('dateFrom') ?? '');
    const to = new Date(c.req.query('dateTo') ?? '');
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
      return c.json({ error: 'dateFrom and dateTo must be dates' }, 400);
    }
    const days = await AnalyticsService.getDailySpending(c.var.user.id, from, to);
    return c.json({ days });
  } catch (error: any) {
    console.error('Error fetching daily spending:', error);
    return c.json({ error: 'Failed to fetch daily spending' }, 500);
  }
});

/**
 * GET /api/analytics/insights
 * Get spending insights and anomalies
 */
router.get('/insights', async (c) => {
  try {
    const userId = c.var.user.id;
    const insights = await AnalyticsService.getSpendingInsights(userId);
    return c.json({ insights });
  } catch (error: any) {
    console.error('Error fetching insights:', error);
    return c.json({ error: 'Failed to fetch insights' }, 500);
  }
});

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Parse an optional YYYY-MM-DD query value; returns null when present but invalid. */
function parseOptionalDay(value: string | undefined): Date | undefined | null {
  if (value === undefined) return undefined;
  if (!ISO_DAY.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
}

/**
 * GET /api/analytics/merchants?limit=10&dateFrom=YYYY-MM-DD&dateTo=YYYY-MM-DD
 * Get top merchants analysis, for all time or a date range with both days included
 */
router.get('/merchants', async (c) => {
  try {
    const userId = c.var.user.id;
    const limit = parseInt(c.req.query('limit') as string) || 10;
    const from = parseOptionalDay(c.req.query('dateFrom'));
    const to = parseOptionalDay(c.req.query('dateTo'));
    if (from === null || to === null) {
      return c.json({ error: 'dateFrom and dateTo must be dates' }, 400);
    }

    const merchants = await AnalyticsService.getTopMerchants(userId, limit, from, to);
    return c.json({ merchants });
  } catch (error: any) {
    console.error('Error fetching merchants:', error);
    return c.json({ error: 'Failed to fetch merchants' }, 500);
  }
});

export default router;
