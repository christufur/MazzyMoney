-- One-time repair of rows stored before the categorizer read the bank memo.

-- The memo says "transfer to/from share|savings|checking", but Plaid's label was not a transfer.
-- A PLAID row already in "Transfer" with the flag off was switched off by the user: leave it.
UPDATE "transactions"
SET "isTransfer" = true, "primaryCategory" = 'Transfer'
WHERE "categorySource" = 'PLAID'
  AND NOT "isTransfer"
  AND "primaryCategory" IS DISTINCT FROM 'Transfer'
  AND "name" ~* '\mtransfer\s*/?\s*(to|from)\s+(share|savings|checking)\M';

-- Money another person sent is not income.
UPDATE "transactions"
SET "isTransfer" = true, "primaryCategory" = 'Transfer'
WHERE "categorySource" = 'PLAID'
  AND NOT "isTransfer"
  AND "amount" < 0
  AND "primaryCategory" IS DISTINCT FROM 'Transfer'
  AND concat_ws(' ', "merchantName", "name") ~* '\m(zelle|venmo|cash\s*app|apple\s+cash)\M';

-- The user (or their rule) chose the Transfer category, but the row still counted in totals.
UPDATE "transactions"
SET "isTransfer" = true
WHERE "categorySource" IN ('USER', 'RULE') AND "primaryCategory" = 'Transfer' AND NOT "isTransfer";

-- Cash and check deposits are new money, not transfers.
UPDATE "transactions"
SET "isTransfer" = false, "primaryCategory" = 'Income'
WHERE "categorySource" = 'PLAID'
  AND "isTransfer"
  AND "primaryCategory" = 'Transfer'
  AND "pfcDetailed" = 'TRANSFER_IN_DEPOSIT'
  AND "name" !~* '\mtransfer\s*/?\s*(to|from)\s+(share|savings|checking)\M'
  AND concat_ws(' ', "merchantName", "name") !~* '\m(zelle|venmo|cash\s*app|apple\s+cash)\M';
