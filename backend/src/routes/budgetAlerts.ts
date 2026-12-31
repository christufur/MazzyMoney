import type { Context } from 'hono';
import { createRouter } from '../http/types';
import { prisma } from '../lib/prisma';
import { authenticateToken } from '../middleware/auth';
import { responseCache } from '../http/cache';

const router = createRouter();

/** `budgetId` comes from the parent mount (`/:budgetId/alerts`), which the route types cannot see. */
const params = (c: Context) => c.req.param() as { budgetId: string; alertId: string };

router.use('*', authenticateToken, responseCache);

router.get('/', async (c) => {
  try {
    const userId = c.var.user.id;
    const { budgetId } = params(c);

    const alerts = await prisma.budgetAlert.findMany({
      where: { budgetId, userId }
    });

    return c.json({ alerts });
  } catch (error) {
    console.error('Error fetching budget alerts:', error);
    return c.json({ error: 'Failed to fetch budget alerts' }, 500);
  }
});

router.post('/', async (c) => {
  try {
    const userId = c.var.user.id;
    const { budgetId } = params(c);
    const { thresholdPercent, alertType, emailEnabled = true, isEnabled = true } = c.var.body;

    if (!thresholdPercent || !alertType) {
      return c.json({ error: 'thresholdPercent and alertType are required' }, 400);
    }

    const budget = await prisma.budget.findFirst({
      where: { id: budgetId, userId }
    });

    if (!budget) {
      return c.json({ error: 'Budget not found' }, 404);
    }

    const alert = await prisma.budgetAlert.create({
      data: {
        userId,
        budgetId,
        thresholdPercent: typeof thresholdPercent === 'string' ? parseFloat(thresholdPercent) : thresholdPercent,
        alertType,
        emailEnabled,
        isEnabled
      }
    });

    return c.json({ alert }, 201);
  } catch (error: any) {
    if (error.code === 'P2002') {
      return c.json({ error: 'Alert already exists for this budget and alert type' }, 409);
    }

    console.error('Error creating budget alert:', error);
    return c.json({ error: 'Failed to create budget alert' }, 500);
  }
});

router.put('/:alertId', async (c) => {
  try {
    const userId = c.var.user.id;
    const { budgetId, alertId } = params(c);
    const { thresholdPercent, alertType, emailEnabled, isEnabled } = c.var.body;

    const alert = await prisma.budgetAlert.findFirst({
      where: { id: alertId, budgetId, userId }
    });

    if (!alert) {
      return c.json({ error: 'Alert not found' }, 404);
    }

    const updatedAlert = await prisma.budgetAlert.update({
      where: { id: alertId },
      data: {
        thresholdPercent: thresholdPercent !== undefined
          ? (typeof thresholdPercent === 'string' ? parseFloat(thresholdPercent) : thresholdPercent)
          : alert.thresholdPercent,
        alertType: alertType || alert.alertType,
        emailEnabled: emailEnabled !== undefined ? emailEnabled : alert.emailEnabled,
        isEnabled: isEnabled !== undefined ? isEnabled : alert.isEnabled,
        updatedAt: new Date()
      }
    });

    return c.json({ alert: updatedAlert });
  } catch (error: any) {
    if (error.code === 'P2002') {
      return c.json({ error: 'Alert already exists for this budget and alert type' }, 409);
    }

    console.error('Error updating budget alert:', error);
    return c.json({ error: 'Failed to update budget alert' }, 500);
  }
});

router.delete('/:alertId', async (c) => {
  try {
    const userId = c.var.user.id;
    const { budgetId, alertId } = params(c);

    const alert = await prisma.budgetAlert.findFirst({
      where: { id: alertId, budgetId, userId }
    });

    if (!alert) {
      return c.json({ error: 'Alert not found' }, 404);
    }

    await prisma.budgetAlert.delete({
      where: { id: alertId }
    });

    return c.json({ message: 'Alert deleted successfully' });
  } catch (error) {
    console.error('Error deleting budget alert:', error);
    return c.json({ error: 'Failed to delete budget alert' }, 500);
  }
});

export default router;

