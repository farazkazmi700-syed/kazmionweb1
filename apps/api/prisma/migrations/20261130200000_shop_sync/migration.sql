-- CreateEnum
CREATE TYPE "ShopSyncStatus" AS ENUM ('IDLE', 'QUEUED', 'RUNNING', 'COMPLETE', 'FAILED');

-- AlterTable
ALTER TABLE "shops" ADD COLUMN     "providerCreatedAt" TIMESTAMP(3),
ADD COLUMN     "reviewAverage" DOUBLE PRECISION,
ADD COLUMN     "reviewCount" INTEGER,
ADD COLUMN     "syncOffset" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "syncRequestedAt" TIMESTAMP(3),
ADD COLUMN     "syncStartedAt" TIMESTAMP(3),
ADD COLUMN     "syncStatus" "ShopSyncStatus" NOT NULL DEFAULT 'IDLE',
ADD COLUMN     "syncStep" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "syncVersion" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "syncWindow" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "shop_ledger_entries" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "shopId" UUID NOT NULL,
    "externalId" TEXT NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "kind" TEXT NOT NULL,
    "referenceId" TEXT,
    "referenceType" TEXT,
    "postedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shop_ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shop_reviews" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "shopId" UUID NOT NULL,
    "externalId" TEXT NOT NULL,
    "listingRef" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "postedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shop_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "shop_ledger_entries_userId_shopId_externalId_key" ON "shop_ledger_entries"("userId", "shopId", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "shop_reviews_userId_shopId_externalId_key" ON "shop_reviews"("userId", "shopId", "externalId");

-- CreateIndex
CREATE INDEX "shops_status_syncStatus_lastSyncedAt_idx" ON "shops"("status", "syncStatus", "lastSyncedAt");

-- AddForeignKey
ALTER TABLE "shop_ledger_entries" ADD CONSTRAINT "shop_ledger_entries_userId_shopId_fkey" FOREIGN KEY ("userId", "shopId") REFERENCES "shops"("userId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_reviews" ADD CONSTRAINT "shop_reviews_userId_shopId_fkey" FOREIGN KEY ("userId", "shopId") REFERENCES "shops"("userId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
