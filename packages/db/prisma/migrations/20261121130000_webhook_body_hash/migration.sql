-- AlterTable
ALTER TABLE "webhook_events" ADD COLUMN     "bodyHash" TEXT NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "webhook_events_bodyHash_key" ON "webhook_events"("bodyHash");

