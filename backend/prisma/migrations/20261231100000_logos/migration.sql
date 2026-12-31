-- AlterTable
ALTER TABLE "plaid_items" ADD COLUMN "institutionLogo" TEXT;

-- CreateTable
CREATE TABLE "merchant_logos" (
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "url" TEXT NOT NULL,

    CONSTRAINT "merchant_logos_pkey" PRIMARY KEY ("userId","name")
);

-- AddForeignKey
ALTER TABLE "merchant_logos" ADD CONSTRAINT "merchant_logos_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
