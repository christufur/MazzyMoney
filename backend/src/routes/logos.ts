import { createRouter } from '../http/types';
import { prisma } from '../lib/prisma';
import { authenticateToken } from '../middleware/auth';
import { responseCache } from '../http/cache';

const router = createRouter();
router.use('*', authenticateToken, responseCache);

/**
 * GET /api/logos
 * Merchant logo URLs and bank logo data URIs for the logged-in user.
 */
router.get('/', async (c) => {
  try {
    const userId = c.var.user.id;

    const [merchantRows, itemRows] = await Promise.all([
      prisma.merchantLogo.findMany({
        where: { userId },
        select: { name: true, url: true },
      }),
      prisma.plaidItem.findMany({
        where: { userId, institutionLogo: { not: null } },
        select: { institutionName: true, institutionLogo: true },
      }),
    ]);

    const merchants: Record<string, string> = {};
    for (const row of merchantRows) {
      if (row.url) merchants[row.name] = row.url;
    }

    const institutions: Record<string, string> = {};
    for (const row of itemRows) {
      if (!row.institutionLogo) continue;
      institutions[row.institutionName] = row.institutionLogo.startsWith('data:')
        ? row.institutionLogo
        : `data:image/png;base64,${row.institutionLogo}`;
    }

    return c.json({ merchants, institutions });
  } catch (error: any) {
    console.error('Error fetching logos:', error);
    return c.json({ error: 'Failed to fetch logos' }, 500);
  }
});

export default router;
