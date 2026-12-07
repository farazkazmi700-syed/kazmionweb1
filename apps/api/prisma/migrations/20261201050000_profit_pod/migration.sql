-- CreateEnum
CREATE TYPE "PodVendor" AS ENUM ('PRINTIFY', 'PRINTFUL');

-- CreateTable
CREATE TABLE "pod_connections" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "shopId" UUID NOT NULL,
    "vendor" "PodVendor" NOT NULL,
    "store" VARCHAR(30) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "secret" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 0,
    "lastSyncedAt" TIMESTAMP(3),

    CONSTRAINT "pod_connections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pod_charges" (
    "userId" UUID NOT NULL,
    "shopId" UUID NOT NULL,
    "connectionId" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "vendorOrder" VARCHAR(80) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "units" INTEGER NOT NULL,
    "cogsMinor" BIGINT NOT NULL,
    "shippingMinor" BIGINT NOT NULL,

    CONSTRAINT "pod_charges_pkey" PRIMARY KEY ("userId","shopId","connectionId","vendorOrder")
);

-- CreateIndex
CREATE UNIQUE INDEX "pod_connections_userId_shopId_vendor_store_key" ON "pod_connections"("userId", "shopId", "vendor", "store");

-- CreateIndex
CREATE UNIQUE INDEX "pod_connections_userId_shopId_id_key" ON "pod_connections"("userId", "shopId", "id");

-- CreateIndex
CREATE INDEX "pod_charges_userId_shopId_orderId_idx" ON "pod_charges"("userId", "shopId", "orderId");

-- CreateIndex
CREATE UNIQUE INDEX "orders_userId_shopId_id_key" ON "orders"("userId", "shopId", "id");

-- AddForeignKey
ALTER TABLE "pod_connections" ADD CONSTRAINT "pod_connections_userId_shopId_fkey" FOREIGN KEY ("userId", "shopId") REFERENCES "shops"("userId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pod_charges" ADD CONSTRAINT "pod_charges_userId_shopId_connectionId_fkey" FOREIGN KEY ("userId", "shopId", "connectionId") REFERENCES "pod_connections"("userId", "shopId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pod_charges" ADD CONSTRAINT "pod_charges_userId_shopId_orderId_fkey" FOREIGN KEY ("userId", "shopId", "orderId") REFERENCES "orders"("userId", "shopId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
