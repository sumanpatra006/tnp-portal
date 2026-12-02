-- CreateEnum
CREATE TYPE "OfferSubmissionStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "drive_recruiters" (
    "id" TEXT NOT NULL,
    "institutionId" TEXT NOT NULL,
    "driveId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "drive_recruiters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "offer_submissions" (
    "id" TEXT NOT NULL,
    "institutionId" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "status" "OfferSubmissionStatus" NOT NULL DEFAULT 'PENDING',
    "ctcPaise" BIGINT,
    "stipendPaise" BIGINT,
    "joiningDate" DATE,
    "offerLetterKey" TEXT,
    "note" TEXT,
    "reviewNote" TEXT,
    "offerId" TEXT,
    "submittedById" TEXT NOT NULL,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "offer_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "drive_recruiters_institutionId_userId_idx" ON "drive_recruiters"("institutionId", "userId");

-- CreateIndex
CREATE INDEX "drive_recruiters_userId_idx" ON "drive_recruiters"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "drive_recruiters_driveId_userId_key" ON "drive_recruiters"("driveId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "offer_submissions_applicationId_key" ON "offer_submissions"("applicationId");

-- CreateIndex
CREATE INDEX "offer_submissions_institutionId_status_createdAt_idx" ON "offer_submissions"("institutionId", "status", "createdAt");

-- AddForeignKey
ALTER TABLE "drive_recruiters" ADD CONSTRAINT "drive_recruiters_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drive_recruiters" ADD CONSTRAINT "drive_recruiters_driveId_fkey" FOREIGN KEY ("driveId") REFERENCES "drives"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drive_recruiters" ADD CONSTRAINT "drive_recruiters_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offer_submissions" ADD CONSTRAINT "offer_submissions_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offer_submissions" ADD CONSTRAINT "offer_submissions_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
