import { createRouter } from '../http/types';
import { prisma } from '../lib/prisma';
import { authenticateToken } from '../middleware/auth';
import { responseCache } from '../http/cache';
import { Budget } from '../../prisma/generated/prisma';
import {
  BudgetSyncService,
  addMonths,
  isMonthKey,
  monthStart,
  type SpendingTable
} from '../services/budgetSyncService';
import { BudgetAlertService } from '../services/budgetAlertService';
import { cents } from '../services/analyticsService';
import { CATEGORIES } from '../services/categories';
import budgetAlertRouter from './budgetAlerts';

const router = createRouter();
router.use('*', authenticateToken, responseCache);
router.route('/:budgetId/alerts', budgetAlertRouter);

const KNOWN_CATEGORIES: readonly string[] = CATEGORIES;

const isValidCategory = (category: unknown): category is string =>
  typeof category === 'string' && KNOWN_CATEGORIES.includes(category);

/** A number from a JSON body or a form string; `NaN` when it is not one. */
const toAmount = (value: unknown): number =>
  typeof value === 'string' ? parseFloat(value) : typeof value === 'number' ? value : NaN;

/** The budget fields the page uses, plus one month's numbers and the chart history. */
const serializeBudget = async (
  budget: Budget & { budgetAlerts?: unknown[] },
  month: string,
  table?: SpendingTable
) => {
  const spending = table ?? (await BudgetSyncService.loadSpending(budget.userId, [budget], month));
  const [snapshot, history] = await Promise.all([
    BudgetSyncService.budgetForMonth(budget, month, spending),
    BudgetSyncService.history(budget, month, undefined, spending)
  ]);

  return {
    id: budget.id,
    name: budget.name,
    category: budget.category,
    amount: budget.amount,
    rollover: budget.rollover,
    startDate: budget.startDate,
    isActive: budget.isActive,
    createdAt: budget.createdAt,
    updatedAt: budget.updatedAt,
    budgetAlerts: budget.budgetAlerts,
    ...snapshot,
    history
  };
};

// GET /api/budgets/suggestions - What the last 3 full months say to budget.
// Registered before /:id so a suggestion request is never read as a budget id.
router.get('/suggestions', async (c) => {
  try {
    const userId = c.var.user.id;
    const { months, suggestions } = await BudgetSyncService.suggestBudgets(userId);

    return c.json({ months, suggestions });
  } catch (error: any) {
    console.error('Error fetching budget suggestions:', error);
    return c.json({ error: 'Failed to fetch budget suggestions' }, 500);
  }
});

// GET /api/budgets?month=YYYY-MM - Budgets with spending, rollover and history
router.get('/', async (c) => {
  try {
    const userId = c.var.user.id;
    const requested = c.req.query('month') ?? BudgetSyncService.currentMonth();

    if (!isMonthKey(requested)) {
      return c.json({ error: 'month must be in YYYY-MM format' }, 400);
    }

    const month = requested;

    // A budget is active from its start month onward. `startDate` is the first day
    // of that month at UTC midnight; the comparison keeps legacy mid-month rows.
    const budgets = await prisma.budget.findMany({
      where: {
        userId,
        isActive: true,
        startDate: { lt: monthStart(addMonths(month, 1)) }
      },
      orderBy: { createdAt: 'desc' },
      include: { budgetAlerts: true }
    });

    const table = await BudgetSyncService.loadSpending(userId, budgets, month);
    const rows = await Promise.all(
      budgets.map((budget) => serializeBudget(budget, month, table))
    );

    const totals = rows.reduce(
      (sum, row) => ({
        budgeted: sum.budgeted + row.budgeted,
        spent: sum.spent + row.spent,
        available: sum.available + row.available,
        remaining: sum.remaining + row.remaining
      }),
      { budgeted: 0, spent: 0, available: 0, remaining: 0 }
    );

    return c.json({
      month,
      budgets: rows,
      totals: {
        budgeted: cents(totals.budgeted),
        spent: cents(totals.spent),
        available: cents(totals.available),
        remaining: cents(totals.remaining)
      }
    });
  } catch (error: any) {
    console.error('Error fetching budgets:', error);
    return c.json({ error: 'Failed to fetch budgets' }, 500);
  }
});

// POST /api/budgets - Create a monthly budget active from its start month
router.post('/', async (c) => {
  try {
    const userId = c.var.user.id;
    const { name, category, amount, rollover, startMonth } = c.var.body;

    if (!name || typeof name !== 'string' || !name.trim()) {
      return c.json({ error: 'Name is required' }, 400);
    }

    if (!isValidCategory(category)) {
      return c.json({ error: 'Invalid category' }, 400);
    }

    const parsedAmount = toAmount(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      return c.json({ error: 'Amount must be greater than 0' }, 400);
    }

    const month = startMonth ?? BudgetSyncService.currentMonth();
    if (!isMonthKey(month)) {
      return c.json({ error: 'startMonth must be in YYYY-MM format' }, 400);
    }

    // One active budget per category: budgets repeat, so two would double count.
    const existing = await prisma.budget.findFirst({
      where: { userId, category, isActive: true }
    });

    if (existing) {
      return c.json({ error: `You already have a budget for ${category}` }, 409);
    }

    const budget = await prisma.budget.create({
      data: {
        userId,
        name: name.trim(),
        category,
        amount: parsedAmount,
        rollover: Boolean(rollover),
        period: 'MONTHLY',
        startDate: monthStart(month),
        endDate: null
      }
    });

    await BudgetAlertService.ensureDefaultAlerts(budget);

    const created = await prisma.budget.findFirstOrThrow({
      where: { id: budget.id },
      include: { budgetAlerts: true }
    });

    return c.json({
      budget: await serializeBudget(created, BudgetSyncService.currentMonth())
    }, 201);
  } catch (error: any) {
    console.error('Error creating budget:', error);
    return c.json({ error: 'Failed to create budget' }, 500);
  }
});

// PUT /api/budgets/:id - Update name, category, amount or rollover
router.put('/:id', async (c) => {
  try {
    const userId = c.var.user.id;
    const { id } = c.req.param();
    const { name, category, amount, rollover } = c.var.body;

    const budget = await prisma.budget.findFirst({
      where: { id, userId }
    });

    if (!budget) {
      return c.json({ error: 'Budget not found' }, 404);
    }

    if (name !== undefined && (typeof name !== 'string' || !name.trim())) {
      return c.json({ error: 'Name is required' }, 400);
    }

    if (category !== undefined && !isValidCategory(category)) {
      return c.json({ error: 'Invalid category' }, 400);
    }

    let parsedAmount: number | undefined;
    if (amount !== undefined) {
      parsedAmount = toAmount(amount);
      if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
        return c.json({ error: 'Amount must be greater than 0' }, 400);
      }
    }

    const nextCategory = category ?? budget.category;
    if (nextCategory !== budget.category) {
      const duplicate = await prisma.budget.findFirst({
        where: { userId, category: nextCategory, isActive: true, id: { not: budget.id } }
      });

      if (duplicate) {
        return c.json({ error: `You already have a budget for ${nextCategory}` }, 409);
      }
    }

    const updatedBudget = await prisma.budget.update({
      where: { id },
      data: {
        name: name !== undefined ? name.trim() : budget.name,
        category: nextCategory,
        amount: parsedAmount ?? budget.amount,
        rollover: rollover !== undefined ? Boolean(rollover) : budget.rollover
      },
      include: { budgetAlerts: true }
    });

    const current = BudgetSyncService.currentMonth();
    const snapshot = await BudgetSyncService.budgetForMonth(updatedBudget, current);

    await BudgetAlertService.evaluateBudgetAlerts(updatedBudget, snapshot);

    return c.json({ budget: await serializeBudget(updatedBudget, current) });
  } catch (error: any) {
    console.error('Error updating budget:', error);
    return c.json({ error: 'Failed to update budget' }, 500);
  }
});

// DELETE /api/budgets/:id
router.delete('/:id', async (c) => {
  try {
    const userId = c.var.user.id;
    const { id } = c.req.param();

    const budget = await prisma.budget.findFirst({
      where: { id, userId }
    });

    if (!budget) {
      return c.json({ error: 'Budget not found' }, 404);
    }

    await prisma.budget.delete({
      where: { id }
    });

    return c.json({ message: 'Budget deleted successfully' });
  } catch (error: any) {
    console.error('Error deleting budget:', error);
    return c.json({ error: 'Failed to delete budget' }, 500);
  }
});

// GET /api/budgets/categories
router.get('/categories', async (c) => {
  try {
    const userId = c.var.user.id;
    const categories = await BudgetSyncService.getAvailableCategories(userId);

    return c.json({ categories });
  } catch (error: any) {
    console.error('Error fetching categories:', error);
    return c.json({ error: 'Failed to fetch categories' }, 500);
  }
});

export default router;
