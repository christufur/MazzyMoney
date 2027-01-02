-- `date` becomes the day of the purchase, so a charge that clears next month stays in its own month.
-- `postedDate` keeps the day the bank booked it: balances move on that day.
ALTER TABLE "transactions" ADD COLUMN "postedDate" TIMESTAMP(3);

UPDATE "transactions"
SET "postedDate" = "date", "date" = "authorizedDate"
WHERE "plaidTransactionId" IS NOT NULL AND "authorizedDate" < "date";

CREATE INDEX "transactions_accountId_date_amount_pending_postedDate_idx"
  ON "transactions" ("accountId", "date", "amount", "pending", "postedDate");
DROP INDEX "transactions_accountId_date_amount_pending_idx";
