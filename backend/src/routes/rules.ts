import { createRouter } from '../http/types';
import { prisma } from '../lib/prisma';
import { authenticateToken } from '../middleware/auth';
import { responseCache } from '../http/cache';
import { RuleService, validateRuleInput } from '../services/ruleService';

const router = createRouter();

router.use('*', authenticateToken, responseCache);

/**
 * GET /api/rules
 * The user's rules, highest priority first, each with how many existing rows it matches.
 */
router.get('/', async (c) => {
  try {
    return c.json({ rules: await RuleService.list(c.var.user.id) });
  } catch (error: any) {
    console.error('Error fetching rules:', error);
    return c.json({ error: 'Failed to fetch rules' }, 500);
  }
});

/**
 * POST /api/rules/preview
 * Body: a rule draft. Returns how many rows it matches and up to ten of them. Writes nothing.
 * Registered before /:id/apply and the /:id routes so "preview" is not read as an id.
 */
router.post('/preview', async (c) => {
  try {
    const userId = c.var.user.id;
    const validation = await validateRuleInput(c.var.body, userId);

    if (!validation.ok) {
      return c.json({ error: validation.error }, 400);
    }

    return c.json(await RuleService.preview(userId, validation.fields));
  } catch (error: any) {
    console.error('Error previewing rule:', error);
    return c.json({ error: 'Failed to preview rule' }, 500);
  }
});

/**
 * POST /api/rules/from-transaction
 * Body: { transactionId, setCategory }
 * Builds a rule that matches this transaction's merchant and sets the category. The rule is
 * returned unapplied; the page calls /apply after the user confirms the match count.
 */
router.post('/from-transaction', async (c) => {
  try {
    const userId = c.var.user.id;
    const { transactionId, setCategory } = c.var.body ?? {};

    if (typeof transactionId !== 'string' || transactionId.trim() === '') {
      return c.json({ error: 'transactionId is required' }, 400);
    }

    const result = await RuleService.fromTransaction(userId, transactionId, setCategory);

    if (result.status === 'not_found') {
      return c.json({ error: 'Transaction not found' }, 404);
    }

    if (result.status === 'invalid') {
      return c.json({ error: result.error }, 400);
    }

    return c.json({ rule: result.rule, matchCount: result.matchCount }, 201);
  } catch (error: any) {
    console.error('Error creating rule from transaction:', error);
    return c.json({ error: 'Failed to create rule from transaction' }, 500);
  }
});

/**
 * POST /api/rules/:id/apply
 * Applies the rule to the user's existing rows and returns { updated, skippedUserCategory }.
 */
router.post('/:id/apply', async (c) => {
  try {
    const result = await RuleService.apply(c.var.user.id, c.req.param('id'));

    if (!result) {
      return c.json({ error: 'Rule not found' }, 404);
    }

    return c.json(result);
  } catch (error: any) {
    console.error('Error applying rule:', error);
    return c.json({ error: 'Failed to apply rule' }, 500);
  }
});

/**
 * POST /api/rules
 * 201 { rule }. The rule applies to new transactions on the next sync.
 */
router.post('/', async (c) => {
  try {
    const userId = c.var.user.id;
    const validation = await validateRuleInput(c.var.body, userId);

    if (!validation.ok) {
      return c.json({ error: validation.error }, 400);
    }

    const rule = await prisma.rule.create({ data: { userId, ...validation.fields } });

    return c.json({ rule }, 201);
  } catch (error: any) {
    console.error('Error creating rule:', error);
    return c.json({ error: 'Failed to create rule' }, 500);
  }
});

/**
 * PUT /api/rules/:id
 * The whole rule is replaced; the same validation as create runs first.
 */
router.put('/:id', async (c) => {
  try {
    const userId = c.var.user.id;
    const { id } = c.req.param();

    const existing = await prisma.rule.findFirst({ where: { id, userId }, select: { id: true } });

    if (!existing) {
      return c.json({ error: 'Rule not found' }, 404);
    }

    const validation = await validateRuleInput(c.var.body, userId);

    if (!validation.ok) {
      return c.json({ error: validation.error }, 400);
    }

    const rule = await prisma.rule.update({
      where: { id: existing.id },
      data: validation.fields,
    });

    return c.json({ rule });
  } catch (error: any) {
    console.error('Error updating rule:', error);
    return c.json({ error: 'Failed to update rule' }, 500);
  }
});

/**
 * DELETE /api/rules/:id
 * Own rules only; another user's id is a 404 (it does not exist for this caller).
 */
router.delete('/:id', async (c) => {
  try {
    const userId = c.var.user.id;
    const { id } = c.req.param();

    const existing = await prisma.rule.findFirst({ where: { id, userId }, select: { id: true } });

    if (!existing) {
      return c.json({ error: 'Rule not found' }, 404);
    }

    await prisma.rule.delete({ where: { id: existing.id } });

    return c.json({ success: true });
  } catch (error: any) {
    console.error('Error deleting rule:', error);
    return c.json({ error: 'Failed to delete rule' }, 500);
  }
});

export default router;
