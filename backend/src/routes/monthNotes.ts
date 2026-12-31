// Monthly close (plan E7): one row per user and month with the owner's note, the savings
// target for that month, and when the month was closed. A month with no row reads as open.

import { createRouter } from '../http/types';
import { prisma } from '../lib/prisma';
import { authenticateToken } from '../middleware/auth';
import { responseCache } from '../http/cache';
import { isMonthKey } from '../services/budgetSyncService';

const router = createRouter();
router.use('*', authenticateToken, responseCache);

const NOTE_MAX = 2000;

const view = (month: string, row: { note: string | null; savingsTarget: number | null; closedAt: Date | null } | null) => ({
  month,
  note: row?.note ?? null,
  savingsTarget: row?.savingsTarget ?? null,
  closedAt: row?.closedAt ?? null,
});

router.get('/:month', async (c) => {
  const { month } = c.req.param();
  if (!isMonthKey(month)) return c.json({ error: 'Month must be YYYY-MM' }, 400);

  const row = await prisma.monthNote.findUnique({
    where: { userId_month: { userId: c.var.user.id, month } },
  });
  return c.json(view(month, row));
});

/** Body: `note` (text or null), `savingsTarget` (number ≥ 0 or null), `closed` (boolean). Absent fields stay as they are. */
router.put('/:month', async (c) => {
  const { month } = c.req.param();
  if (!isMonthKey(month)) return c.json({ error: 'Month must be YYYY-MM' }, 400);

  const { note, savingsTarget, closed } = c.var.body ?? {};
  const data: { note?: string | null; savingsTarget?: number | null; closedAt?: Date | null } = {};

  if (note !== undefined) {
    if (note !== null && typeof note !== 'string') return c.json({ error: 'Note must be text or null' }, 400);
    const text = note?.trim() ?? '';
    if (text.length > NOTE_MAX) return c.json({ error: `Note must be ${NOTE_MAX} characters or fewer` }, 400);
    data.note = text || null;
  }

  if (savingsTarget !== undefined) {
    if (savingsTarget !== null && (typeof savingsTarget !== 'number' || !Number.isFinite(savingsTarget) || savingsTarget < 0)) {
      return c.json({ error: 'Savings target must be 0 or more, or null' }, 400);
    }
    data.savingsTarget = savingsTarget === null ? null : Math.round(savingsTarget * 100) / 100;
  }

  if (closed !== undefined) {
    if (typeof closed !== 'boolean') return c.json({ error: 'Closed must be true or false' }, 400);
    data.closedAt = closed ? new Date() : null;
  }

  const userId = c.var.user.id;
  const existing = await prisma.monthNote.findUnique({ where: { userId_month: { userId, month } } });
  // Closing an already closed month keeps the first close date.
  if (data.closedAt && existing?.closedAt) delete data.closedAt;

  const row = await prisma.monthNote.upsert({
    where: { userId_month: { userId, month } },
    create: { userId, month, ...data },
    update: data,
  });
  return c.json(view(month, row));
});

export default router;
