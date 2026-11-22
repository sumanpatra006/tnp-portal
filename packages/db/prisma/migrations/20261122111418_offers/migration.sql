-- CreateEnum
CREATE TYPE "OfferStatus" AS ENUM ('ISSUED', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'REVOKED');

-- AlterEnum
ALTER TYPE "UploadPurpose" ADD VALUE 'OFFER_LETTER';

-- AlterTable
ALTER TABLE "student_profiles" ADD COLUMN     "acceptedOfferCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "bestAcceptedCtcPaise" BIGINT;

-- CreateTable
CREATE TABLE "offers" (
    "id" TEXT NOT NULL,
    "institutionId" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "ctcPaise" BIGINT,
    "stipendPaise" BIGINT,
    "joiningDate" DATE,
    "offerLetterKey" TEXT,
    "acceptBy" TIMESTAMP(3) NOT NULL,
    "status" "OfferStatus" NOT NULL DEFAULT 'ISSUED',
    "respondedAt" TIMESTAMP(3),
    "issuedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "offers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "offer_events" (
    "id" TEXT NOT NULL,
    "institutionId" TEXT NOT NULL,
    "offerId" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "fromStatus" "OfferStatus",
    "toStatus" "OfferStatus" NOT NULL,
    "actorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "offer_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "offers_applicationId_key" ON "offers"("applicationId");

-- CreateIndex
CREATE INDEX "offers_institutionId_status_idx" ON "offers"("institutionId", "status");

-- CreateIndex
CREATE INDEX "offers_status_acceptBy_idx" ON "offers"("status", "acceptBy");

-- CreateIndex
CREATE INDEX "offer_events_offerId_createdAt_idx" ON "offer_events"("offerId", "createdAt");

-- CreateIndex
CREATE INDEX "offer_events_institutionId_idx" ON "offer_events"("institutionId");

-- AddForeignKey
ALTER TABLE "offers" ADD CONSTRAINT "offers_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offers" ADD CONSTRAINT "offers_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offer_events" ADD CONSTRAINT "offer_events_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offer_events" ADD CONSTRAINT "offer_events_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "offers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
