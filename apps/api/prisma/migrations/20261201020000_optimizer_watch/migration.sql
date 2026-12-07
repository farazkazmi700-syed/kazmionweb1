-- CreateEnum
CREATE TYPE "WatchTarget" AS ENUM ('SHOP', 'PRODUCT', 'KEYWORD');

-- CreateEnum
CREATE TYPE "WatchChangeType" AS ENUM ('NEW_LISTING', 'PRICE_CHANGE', 'SALES_DELTA', 'TAG_CHANGE', 'DEMAND_CHANGE');

-- CreateEnum
CREATE TYPE "WatchDigestStatus" AS ENUM ('RESERVED', 'SENT', 'FAILED');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "watchDemoDay" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "listings" ADD COLUMN     "description" TEXT,
ADD COLUMN     "imageCount" INTEGER;

-- AlterTable
ALTER TABLE "market_watch" DROP CONSTRAINT "market_watch_pkey",
ADD COLUMN     "email" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "id" UUID NOT NULL DEFAULT gen_random_uuid(),
ADD COLUMN     "inApp" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "kind" "WatchTarget" NOT NULL DEFAULT 'SHOP',
ADD COLUMN     "lastObservedOn" TIMESTAMP(3),
ALTER COLUMN "name" SET DATA TYPE VARCHAR(600),
ADD CONSTRAINT "market_watch_pkey" PRIMARY KEY ("userId", "kind", "shopId");

ALTER TABLE "market_watch" ALTER COLUMN "id" DROP DEFAULT;

-- CreateTable
CREATE TABLE "watch_snapshots" (
    "userId" UUID NOT NULL,
    "watchId" UUID NOT NULL,
    "observedOn" TIMESTAMP(3) NOT NULL,
    "evidence" JSONB NOT NULL,

    CONSTRAINT "watch_snapshots_pkey" PRIMARY KEY ("userId","watchId","observedOn")
);

-- CreateTable
CREATE TABLE "change_events" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "watchId" UUID NOT NULL,
    "observedOn" TIMESTAMP(3) NOT NULL,
    "eventKey" VARCHAR(80) NOT NULL,
    "type" "WatchChangeType" NOT NULL,
    "title" VARCHAR(600) NOT NULL,
    "before" TEXT,
    "after" TEXT,
    "notified" BOOLEAN NOT NULL DEFAULT false,
    "readAt" TIMESTAMP(3),

    CONSTRAINT "change_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "watch_digests" (
    "userId" UUID NOT NULL,
    "day" TIMESTAMP(3) NOT NULL,
    "status" "WatchDigestStatus" NOT NULL DEFAULT 'RESERVED',

    CONSTRAINT "watch_digests_pkey" PRIMARY KEY ("userId","day")
);

-- CreateTable
CREATE TABLE "optimizer_credit_uses" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "requestKey" UUID NOT NULL,
    "fingerprint" VARCHAR(64) NOT NULL,
    "week" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "result" JSONB,

    CONSTRAINT "optimizer_credit_uses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "change_events_userId_observedOn_id_idx" ON "change_events"("userId", "observedOn", "id");

-- CreateIndex
CREATE UNIQUE INDEX "change_events_userId_watchId_observedOn_eventKey_key" ON "change_events"("userId", "watchId", "observedOn", "eventKey");

-- CreateIndex
CREATE INDEX "optimizer_credit_uses_userId_week_idx" ON "optimizer_credit_uses"("userId", "week");

-- CreateIndex
CREATE UNIQUE INDEX "optimizer_credit_uses_userId_requestKey_key" ON "optimizer_credit_uses"("userId", "requestKey");

-- CreateIndex
CREATE UNIQUE INDEX "market_watch_id_key" ON "market_watch"("id");

-- CreateIndex
CREATE INDEX "market_watch_lastObservedOn_idx" ON "market_watch"("lastObservedOn");

-- CreateIndex
CREATE UNIQUE INDEX "market_watch_userId_id_key" ON "market_watch"("userId", "id");

-- AddForeignKey
ALTER TABLE "watch_snapshots" ADD CONSTRAINT "watch_snapshots_userId_watchId_fkey" FOREIGN KEY ("userId", "watchId") REFERENCES "market_watch"("userId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "change_events" ADD CONSTRAINT "change_events_userId_watchId_fkey" FOREIGN KEY ("userId", "watchId") REFERENCES "market_watch"("userId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "watch_digests" ADD CONSTRAINT "watch_digests_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "optimizer_credit_uses" ADD CONSTRAINT "optimizer_credit_uses_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
