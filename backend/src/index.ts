import path from 'path';
import { Hono } from 'hono';
import cron from 'node-cron';
import { prisma } from './lib/prisma';
import { TransactionSyncService } from './services/transactionSyncService';
import { RecurringService } from './services/recurringService';

// Import routes
import authRoutes from './routes/auth';
import plaidRoutes from './routes/plaid';
import transactionRoutes from './routes/transactions';
import categoryRoutes from './routes/categories';
import { accountsRouter } from './routes/accounts';
import budgets from './routes/budgets';
import analyticsRoutes from './routes/analytics';
import recurringRoutes from './routes/recurring';
import rulesRoutes from './routes/rules';
import { netWorthRouter } from './routes/networth';
import { importRouter } from './routes/import';
import settingsRoutes from './routes/settings';
import monthNotesRoutes from './routes/monthNotes';
import logosRoutes from './routes/logos';
import { NotifyService, appTimeZone } from './services/notifyService';
import { jsonBody } from './http/body';
import { serveWeb } from './http/web';
import type { AppEnv } from './http/types';

export const app = new Hono<AppEnv>({ strict: false });
const port = Number(process.env.PORT || 8000);

// Built frontend (served by this process so there is one origin, one port, no CORS).
const webDir = process.env.WEB_DIR ?? path.resolve(__dirname, '../../frontend/dist');

app.onError((error, c) => {
  console.error('Unhandled error:', error);
  return c.json({ error: 'Internal server error' }, 500);
});

// CSV import reads its own 6 MB body, so its router mounts ahead of the app-wide limit.
app.route('/api/accounts/manual', importRouter);
app.use('*', jsonBody({
  maxBytes: 100 * 1024,
  tooLarge: (c) => c.json({ error: 'Request body is too large' }, 413),
  malformed: (c) => c.json({ error: 'Body must be valid JSON' }, 400),
}));

// Routes
app.route('/api/auth', authRoutes);
app.route('/api/plaid', plaidRoutes);
app.route('/api/transactions', transactionRoutes); // New cached transactions route
app.route('/api/categories', categoryRoutes); // The one display-category list
app.route('/api/accounts', accountsRouter); // New cached accounts route
app.route('/api/budgets', budgets);
app.route('/api/analytics', analyticsRoutes);
app.route('/api/recurring', recurringRoutes);
app.route('/api/rules', rulesRoutes);
app.route('/api/networth', netWorthRouter);
app.route('/api/settings', settingsRoutes); // ntfy topic + toggles (E2)
app.route('/api/month-notes', monthNotesRoutes); // monthly close (E7)
app.route('/api/logos', logosRoutes);

// Health check endpoint
app.get('/health', async (c) => {
  try {
    // Check database connection
    await prisma.$queryRaw`SELECT 1`;
    
    // Check sync status: one row per connected bank on the whole server (cost rule 6.5 #5).
    const activeUsers = await prisma.plaidItem.count();

    return c.json({
      status: 'healthy',
      database: 'connected',
      activeUsers,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    return c.json({
      status: 'unhealthy',
      error: 'Database connection failed'
    }, 500);
  }
});

// Background sync scheduler: one sweep every 4 hours, UTC, so the cron job and the dates agree.
const setupBackgroundSync = () => {
  console.log('Setting up background sync scheduler...');

  cron.schedule('0 */4 * * *', () => {
    console.log('Starting scheduled transaction sync...');
    TransactionSyncService.syncAll().catch((error) => {
      console.error('Scheduled transaction sync failed:', error);
    });
  }, { timezone: 'UTC' });

  // Recurring series are detected once a night, after the day's syncs have landed.
  cron.schedule('30 5 * * *', () => {
    console.log('Starting scheduled recurring refresh...');
    RecurringService.refreshAll().catch((error) => {
      console.error('Scheduled recurring refresh failed:', error);
    });
  }, { timezone: 'UTC' });

  // Sunday 17:00 household time: the week's recap through ntfy (E2). Household time,
  // not UTC, so "this week" matches the evening the household actually has.
  cron.schedule('0 17 * * 0', () => {
    console.log('Starting weekly notification recap...');
    NotifyService.sendWeeklyRecaps().catch((error) => {
      console.error('Weekly notification recap failed:', error);
    });
  }, { timezone: appTimeZone() });

  // Every day 09:00 household time: bills due in two days.
  cron.schedule('0 9 * * *', () => {
    console.log('Starting bill reminders...');
    RecurringService.sendBillReminders().catch((error) => {
      console.error('Bill reminders failed:', error);
    });
  }, { timezone: appTimeZone() });
};

// Manual sync endpoint for testing
app.post('/api/admin/sync-all', async (c) => {
  // No key configured means the endpoint stays off, rather than accepting any key.
  const expectedAdminKey = process.env.ADMIN_API_KEY;

  if (!expectedAdminKey) {
    return c.json({ error: 'Admin endpoint disabled' }, 503);
  }

  if (c.var.body.adminKey !== expectedAdminKey) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  try {
    console.log('Manual sync triggered via admin endpoint');
    TransactionSyncService.syncAll().catch((error) => {
      console.error('Admin sync failed:', error);
    });

    return c.json({
      message: 'Background sync started',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    return c.json({ error: 'Failed to start sync' }, 500);
  }
});

// An unknown API address is a JSON 404, never the web page.
app.all('/api/*', (c) => c.json({ error: 'Not found' }, 404));

// Frontend: static assets plus index.html for client-side routes (/overview, /budgets, ...).
app.get('*', serveWeb(webDir));

// Start the server
const startServer = async () => {
  try {
    // Test database connection
    await prisma.$connect();
    console.log('✅ Database connected');

    // Recover Items left in SYNCING by a process that stopped mid-sync (H9).
    if (process.env.NODE_ENV !== 'test') {
      await TransactionSyncService.resetStuckSyncs();
      setupBackgroundSync();
    }

    // Plaid calls can take a while; Bun's default would drop the connection after 10 quiet seconds.
    Bun.serve({ port, fetch: app.fetch, idleTimeout: 120, maxRequestBodySize: 16 * 1024 * 1024 });
    console.log(`🚀 Server running on http://localhost:${port}`);
  } catch (error) {
    console.error('❌ Failed to start server:', error);
    process.exit(1);
  }
};

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('\n🛑 Shutting down server...');
  await prisma.$disconnect();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('\n🛑 Shutting down server...');
  await prisma.$disconnect();
  process.exit(0);
});

export { startServer };

if (Bun.main === __filename) {
  startServer();
}
