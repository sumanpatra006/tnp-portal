-- CreateEnum
CREATE TYPE "EmailStatus" AS ENUM ('QUEUED', 'SENT', 'DELIVERED', 'BOUNCED', 'FAILED');

-- CreateTable
CREATE TABLE "email_logs" (
    "id" TEXT NOT NULL,
    "institutionId" TEXT,
    "key" TEXT NOT NULL,
    "to" TEXT[],
    "subject" TEXT NOT NULL,
    "template" TEXT NOT NULL,
    "status" "EmailStatus" NOT NULL DEFAULT 'QUEUED',
    "providerMessageId" TEXT,
    "error" TEXT,
    "sentById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "email_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "email_logs_key_key" ON "email_logs"("key");

-- CreateIndex
CREATE INDEX "email_logs_institutionId_createdAt_idx" ON "email_logs"("institutionId", "createdAt");

-- CreateIndex
CREATE INDEX "email_logs_providerMessageId_idx" ON "email_logs"("providerMessageId");

-- AddForeignKey
ALTER TABLE "email_logs" ADD CONSTRAINT "email_logs_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
