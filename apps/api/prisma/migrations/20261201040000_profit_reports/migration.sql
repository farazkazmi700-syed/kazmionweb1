-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "saleEligible" BOOLEAN;

-- CreateTable
CREATE TABLE "listing_costs" (
    "userId" UUID NOT NULL,
    "shopId" UUID NOT NULL,
    "listingId" UUID NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "unitMinor" BIGINT NOT NULL,
    "effectiveOn" DATE NOT NULL,

    CONSTRAINT "listing_costs_pkey" PRIMARY KEY ("userId","shopId","listingId","effectiveOn")
);

-- CreateIndex
CREATE UNIQUE INDEX "listings_userId_shopId_id_key" ON "listings"("userId", "shopId", "id");

-- CreateIndex
CREATE INDEX "shop_ledger_entries_userId_shopId_currency_postedAt_idx" ON "shop_ledger_entries"("userId", "shopId", "currency", "postedAt");

-- CreateIndex
CREATE INDEX "shop_ledger_entries_userId_shopId_currency_referenceType_re_idx" ON "shop_ledger_entries"("userId", "shopId", "currency", "referenceType", "referenceId", "postedAt");

-- AddForeignKey
ALTER TABLE "listing_costs" ADD CONSTRAINT "listing_costs_userId_shopId_listingId_fkey" FOREIGN KEY ("userId", "shopId", "listingId") REFERENCES "listings"("userId", "shopId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
