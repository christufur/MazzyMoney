import { createRouter } from '../http/types';
import { Products, CountryCode } from 'plaid';
import { prisma } from '../lib/prisma';
import { authenticateToken } from '../middleware/auth';
import { responseCache } from '../http/cache';
import { plaidClient, ITEM_LIMIT, plaidErrorCode } from '../lib/plaid';
import { RecurringService } from '../services/recurringService';
import { TransactionSyncService } from '../services/transactionSyncService';

const router = createRouter();

// Protect all routes with authentication
router.use('*', authenticateToken, responseCache);

/**
 * POST /api/plaid/link-token
 * Body: { itemId? }
 * Without itemId: a Link token for a new Item (blocked when the server is at ITEM_LIMIT).
 * With itemId: update mode for that Item, so a re-login never uses another free place.
 */
router.post('/link-token', async (c) => {
  const userId = c.var.user.id;
  const { itemId } = c.var.body ?? {};

  try {
    if (itemId) {
      const item = await prisma.plaidItem.findFirst({
        where: { id: itemId, userId },
      });

      if (!item) {
        return c.json({ error: 'ITEM_NOT_FOUND' }, 404);
      }

      const response = await plaidClient.linkTokenCreate({
        user: { client_user_id: userId },
        client_name: 'Mazzy Money',
        country_codes: [CountryCode.Us],
        language: 'en',
        access_token: item.accessToken,
      });

      return c.json({ link_token: response.data.link_token });
    }

    const used = await prisma.plaidItem.count();
    if (used >= ITEM_LIMIT) {
      return c.json({ error: 'ITEM_LIMIT' }, 409);
    }

    const response = await plaidClient.linkTokenCreate({
      user: { client_user_id: userId },
      client_name: 'Mazzy Money',
      products: [Products.Transactions],
      country_codes: [CountryCode.Us],
      language: 'en',
    });

    return c.json({ link_token: response.data.link_token });
  } catch (error: any) {
    console.error('Error creating link token:', plaidErrorCode(error) ?? error.message);
    return c.json({ error: 'Failed to create link token' }, 500);
  }
});

/**
 * POST /api/plaid/exchange
 * Body: { public_token }
 * Stores one PlaidItem plus its accounts. One Item per institution per user.
 */
router.post('/exchange', async (c) => {
  const userId = c.var.user.id;
  const { public_token } = c.var.body ?? {};

  if (!public_token) {
    return c.json({ error: 'public_token is required' }, 400);
  }

  // Set once Plaid has created the Item and cleared once it is saved; an unsaved Item still costs a free place.
  let unsavedAccessToken: string | null = null;

  try {
    const exchangeResponse = await plaidClient.itemPublicTokenExchange({
      public_token,
    });
    const accessToken = exchangeResponse.data.access_token;
    const plaidItemId = exchangeResponse.data.item_id;
    unsavedAccessToken = accessToken;

    const itemResponse = await plaidClient.itemGet({ access_token: accessToken });
    const institutionId = itemResponse.data.item.institution_id;

    if (!institutionId) {
      await removeUnsavedItem(unsavedAccessToken);
      return c.json({ error: 'MISSING_INSTITUTION_ID' }, 502);
    }

    const institutionResponse = await plaidClient.institutionsGetById({
      institution_id: institutionId,
      country_codes: [CountryCode.Us],
      options: { include_optional_metadata: true },
    });
    const institutionName = institutionResponse.data.institution.name;
    // Store '' when Plaid has no logo so the sync does not ask for it again.
    const institutionLogo = institutionResponse.data.institution.logo?.trim() || '';

    const existing = await prisma.plaidItem.findFirst({
      where: { userId, institutionId },
    });

    if (existing) {
      // A second Item for the same bank costs one of the 10 free places, so revoke it.
      await removeUnsavedItem(unsavedAccessToken);
      return c.json({ error: 'DUPLICATE_INSTITUTION' }, 409);
    }

    const item = await prisma.plaidItem.create({
      data: {
        userId,
        accessToken,
        itemId: plaidItemId,
        institutionId,
        institutionName,
        institutionLogo,
        status: 'ACTIVE',
      },
    });
    unsavedAccessToken = null;

    const accountsResponse = await plaidClient.accountsGet({ access_token: accessToken });

    for (const plaidAccount of accountsResponse.data.accounts) {
      const accountData = {
        plaidItemId: item.id,
        name: plaidAccount.name,
        officialName: plaidAccount.official_name ?? null,
        type: plaidAccount.type,
        subtype: plaidAccount.subtype ?? 'unknown',
        mask: plaidAccount.mask ?? null,
        currentBalance: plaidAccount.balances.current ?? 0,
        availableBalance: plaidAccount.balances.available ?? null,
        creditLimit: plaidAccount.balances.limit ?? null,
        isLiability: plaidAccount.type === 'credit' || plaidAccount.type === 'loan',
        isActive: true,
      };

      const existingAccount = await prisma.account.findUnique({
        where: { plaidAccountId: plaidAccount.account_id },
      });

      // plaidAccountId is unique across the table; never touch a row owned by another user.
      if (existingAccount && existingAccount.userId !== userId) {
        continue;
      }

      if (existingAccount) {
        await prisma.account.update({
          where: { id: existingAccount.id },
          data: accountData,
        });
        continue;
      }

      await prisma.account.create({
        data: {
          plaidAccountId: plaidAccount.account_id,
          userId,
          ...accountData,
        },
      });
    }

    // First transaction sync, off the request: Link should not wait for a full history pull.
    // Then find the repeating bills, or Recurring stays empty until the next full sync.
    TransactionSyncService.syncItem(item.id)
      .then(() => RecurringService.refreshForUser(userId))
      .catch((syncError) => {
        console.error(`First sync or recurring refresh failed for item ${item.id}:`, syncError);
      });

    return c.json({
      item: {
        id: item.id,
        institutionName: item.institutionName,
        status: item.status,
      },
    });
  } catch (error: any) {
    await removeUnsavedItem(unsavedAccessToken);
    console.error('Error exchanging public token:', plaidErrorCode(error) ?? error.message);
    return c.json({ error: 'Failed to exchange public token' }, 500);
  }
});

async function removeUnsavedItem(accessToken: string | null) {
  if (!accessToken) return;
  try {
    await plaidClient.itemRemove({ access_token: accessToken });
  } catch (removeError: any) {
    console.warn('Error removing unsaved Plaid item:', plaidErrorCode(removeError) ?? removeError?.message);
  }
}

/**
 * GET /api/plaid/items
 * The user's connected banks, plus the server-wide Item count for the connections page.
 */
router.get('/items', async (c) => {
  try {
    const userId = c.var.user.id;

    const items = await prisma.plaidItem.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
      include: {
        accounts: {
          where: { isActive: true },
          orderBy: { createdAt: 'asc' },
          select: { id: true, name: true, mask: true, type: true, subtype: true },
        },
      },
    });

    const used = await prisma.plaidItem.count();

    return c.json({
      items: items.map((item) => ({
        id: item.id,
        institutionName: item.institutionName,
        status: item.status,
        lastSyncAt: item.lastSyncAt,
        lastError: item.lastError,
        accounts: item.accounts,
      })),
      used,
      limit: ITEM_LIMIT,
    });
  } catch (error: any) {
    console.error('Error fetching plaid items:', error);
    return c.json({ error: 'Failed to fetch connected banks' }, 500);
  }
});

/**
 * DELETE /api/plaid/items/:id
 * Revokes the Item at Plaid, then deletes the row (accounts and transactions cascade).
 */
router.delete('/items/:id', async (c) => {
  const userId = c.var.user.id;

  try {
    const item = await prisma.plaidItem.findFirst({
      where: { id: c.req.param('id'), userId },
    });

    if (!item) {
      return c.json({ error: 'ITEM_NOT_FOUND' }, 404);
    }

    try {
      await plaidClient.itemRemove({ access_token: item.accessToken });
    } catch (removeError: any) {
      const code = plaidErrorCode(removeError);
      // The Item is already gone at Plaid: still drop the local row.
      if (code !== 'ITEM_NOT_FOUND') {
        console.error('Error removing item from Plaid:', code ?? removeError?.message);
        return c.json({ error: 'PLAID_REMOVE_FAILED', code }, 502);
      }
    }

    await prisma.plaidItem.delete({ where: { id: item.id } });

    return c.json({ success: true });
  } catch (error: any) {
    console.error('Error deleting plaid item:', error);
    return c.json({ error: 'Failed to remove connected bank' }, 500);
  }
});

export default router;
