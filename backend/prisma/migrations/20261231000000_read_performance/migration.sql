-- Covering index: totals and charts read only these columns, so Postgres can answer from the index
-- without visiting the table. Replaces the plain (userId, date) index; `id` makes the order of
-- same-day rows fixed, so paging never repeats or skips one.
-- (Plain key columns rather than INCLUDE: Prisma cannot describe INCLUDE and would undo it.)
CREATE INDEX "transactions_totals_idx" ON "transactions"
  ("userId", "date" DESC, "id" DESC, "amount", "primaryCategory", "isTransfer", "hidden", "merchantName");
DROP INDEX "transactions_userId_date_idx";

-- The same idea for daily totals per account (net worth history).
CREATE INDEX "transactions_accountId_date_amount_pending_idx" ON "transactions" ("accountId", "date", "amount", "pending");
DROP INDEX "transactions_accountId_date_idx";

-- Text search inside names and notes. The expression must match SEARCH_TEXT in
-- src/services/transactionQueries.ts exactly, or Postgres will not use the index.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX "transactions_search_idx" ON "transactions" USING gin (
  ("name" || chr(1) || coalesce("merchantName", '') || chr(1) || coalesce("merchantDisplay", '') || chr(1) || coalesce("notes", '')) gin_trgm_ops
);
