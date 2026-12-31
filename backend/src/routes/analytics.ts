import { createRouter } from '../http/types';
import { authenticateToken } from '../middleware/auth';
import { responseCache } from '../http/cache';
import { AnalyticsService } from '../services/analyticsService';

const router = createRouter();
router.use('*', authenticateToken, responseCache);

/**
 * GET /api/analytics/trends
 * Get spending trends over time
 */
router.get('/trends', async (c) => {
  try {
    const userId = c.var.user.id;
    const months = parseInt(c.req.query('months') as string) || 12;
    
    const trends = await AnalyticsService.getSpendingTrends(userId, months);
    return c.json({ trends });
  } catch (error: any) {
    console.error('Error fetching trends:', error);
    return c.json({ error: 'Failed to fetch trends' }, 500);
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

/**
 * GET /api/analytics/merchants
 * Get top merchants analysis
 */
router.get('/merchants', async (c) => {
  try {
    const userId = c.var.user.id;
    const limit = parseInt(c.req.query('limit') as string) || 10;
    
    const merchants = await AnalyticsService.getTopMerchants(userId, limit);
    return c.json({ merchants });
  } catch (error: any) {
    console.error('Error fetching merchants:', error);
    return c.json({ error: 'Failed to fetch merchants' }, 500);
  }
});

/**
 * GET /api/analytics/day-of-week
 * Get spending patterns by day of week
 */
router.get('/day-of-week', async (c) => {
  try {
    const userId = c.var.user.id;
    const patterns = await AnalyticsService.getSpendingByDayOfWeek(userId);
    return c.json({ patterns });
  } catch (error: any) {
    console.error('Error fetching day patterns:', error);
    return c.json({ error: 'Failed to fetch day patterns' }, 500);
  }
});

/**
 * GET /api/analytics/monthly-summary
 * Get monthly spending summary for a year
 */
router.get('/monthly-summary', async (c) => {
  try {
    const userId = c.var.user.id;
    const year = parseInt(c.req.query('year') as string) || new Date().getFullYear();
    
    const summary = await AnalyticsService.getMonthlySummary(userId, year);
    return c.json({ summary });
  } catch (error: any) {
    console.error('Error fetching monthly summary:', error);
    return c.json({ error: 'Failed to fetch monthly summary' }, 500);
  }
});

/**
 * GET /api/analytics/forecast
 * Get spending forecast
 */
router.get('/forecast', async (c) => {
  try {
    const userId = c.var.user.id;
    const forecast = await AnalyticsService.getSpendingForecast(userId);
    return c.json(forecast);
  } catch (error: any) {
    console.error('Error fetching forecast:', error);
    return c.json({ error: 'Failed to fetch forecast' }, 500);
  }
});

export default router;
