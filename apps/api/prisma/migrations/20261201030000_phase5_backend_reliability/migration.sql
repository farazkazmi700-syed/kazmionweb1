-- Backfill the next UTC check for existing watches.
ALTER TABLE "market_watch" ADD COLUMN "nextCheckAt" TIMESTAMP(3);
UPDATE "market_watch"
SET "nextCheckAt" = COALESCE("lastObservedOn" + INTERVAL '1 day', "createdAt");
ALTER TABLE "market_watch" ALTER COLUMN "nextCheckAt" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "market_watch" ALTER COLUMN "nextCheckAt" SET NOT NULL;
CREATE INDEX "market_watch_nextCheckAt_id_idx" ON "market_watch"("nextCheckAt", "id");
DROP INDEX "market_watch_lastObservedOn_idx";

-- The partial index covers the count and mark-read paths.
CREATE INDEX "change_events_unread_idx" ON "change_events"("userId", "observedOn")
WHERE "notified" AND "readAt" IS NULL;
CREATE INDEX "change_events_userId_watchId_type_observedOn_id_idx"
ON "change_events"("userId", "watchId", "type", "observedOn", "id");
CREATE INDEX "change_events_userId_type_observedOn_id_idx"
ON "change_events"("userId", "type", "observedOn", "id");
