import { createRouter } from '../http/types';
import { authenticateToken } from '../middleware/auth';
import { responseCache } from '../http/cache';
import { CATEGORIES } from '../services/categories';

const router = createRouter();
router.use('*', authenticateToken, responseCache);

/**
 * GET /api/categories
 * The one display-category list. The categorizer, budgets, and the transaction
 * category picker all read it from here so they cannot drift apart.
 */
router.get('/', (c) => {
  return c.json({ categories: CATEGORIES });
});

export default router;
