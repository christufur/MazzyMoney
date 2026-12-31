// CSV import of card transactions into a manual account (plan Wave E, E3).
//
// `POST /api/accounts/manual/:id/import` with `{ csv, format, mapping?, dryRun? }`. Mounted ahead
// of the app-wide JSON parser, because a card export is megabytes where the rest of the API is
// small: this router parses up to 6 MB and ImportService holds the file itself to 5 MB / 5,000
// rows. Everything else is ordinary: the caller's own manual account or a 404, and no Plaid calls.

import { createRouter } from '../http/types';
import { jsonBody } from '../http/body';
import { authenticateToken } from '../middleware/auth';
import { prisma } from '../lib/prisma';
import { ImportService } from '../services/importService';

/** The body ceiling for this route; the CSV inside may be up to 5 MB. */
const IMPORT_BODY_MB = 6;

const importRouter = createRouter();

const importBody = jsonBody({
  maxBytes: IMPORT_BODY_MB * 1024 * 1024,
  tooLarge: (c) =>
    c.json({
      error: `Request body is too large. Send one CSV of at most 5 MB (body limit ${IMPORT_BODY_MB}mb).`,
    }, 400),
  malformed: (c) => c.json({ error: 'Body must be JSON: { csv, format, mapping?, dryRun? }' }, 400),
});

/**
 * POST /api/accounts/manual/:id/import
 * Body: { csv: string, format: 'apple-card' | 'generic', mapping?, dryRun? }
 *
 * 200 { imported, skipped, payments, firstDate, lastDate, errors, note } — or, with dryRun,
 * 200 { dryRun: true, preview, total, duplicates, errors, note } and nothing is written.
 * 400 for an unusable file (empty, wrong header, over 5 MB, over 5,000 rows, every row invalid).
 * 404 when the account is not one of the caller's manual accounts.
 */
importRouter.post('/:id/import', authenticateToken, importBody, async (c) => {
  try {
    const userId = c.var.user.id;

    const account = await prisma.account.findFirst({
      where: { id: c.req.param('id'), userId, isManual: true },
      select: { id: true },
    });

    if (!account) {
      return c.json({ error: 'MANUAL_ACCOUNT_NOT_FOUND' }, 404);
    }

    const body = c.var.body;
    const outcome = await ImportService.importCsv({
      userId,
      accountId: account.id,
      csv: body.csv,
      format: body.format,
      mapping: body.mapping,
      dryRun: body.dryRun,
    });

    if (!outcome.ok) {
      return c.json({ error: outcome.error, errors: outcome.errors }, outcome.status as 400);
    }

    return c.json(outcome.body);
  } catch (error: any) {
    console.error('Error importing CSV:', error);
    return c.json({ error: 'Failed to import CSV' }, 500);
  }
});

export { importRouter };
