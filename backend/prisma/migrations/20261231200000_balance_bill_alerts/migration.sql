-- AlterTable
ALTER TABLE "users" ADD COLUMN "notifyLowBalance" DOUBLE PRECISION,
ADD COLUMN "notifyBills" BOOLEAN NOT NULL DEFAULT false;
