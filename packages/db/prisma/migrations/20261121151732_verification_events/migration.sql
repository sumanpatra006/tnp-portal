-- DropIndex
DROP INDEX "student_profiles_institutionId_verificationStatus_idx";

-- AlterTable
ALTER TABLE "student_profiles" ADD COLUMN     "submittedAt" TIMESTAMP(3);

-- Profiles already past DRAFT were submitted at some point; their last change is the best guess.
UPDATE "student_profiles" SET "submittedAt" = "updatedAt" WHERE "verificationStatus" <> 'DRAFT';

-- CreateTable
CREATE TABLE "verification_events" (
    "id" TEXT NOT NULL,
    "institutionId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "fromStatus" "VerificationStatus" NOT NULL,
    "toStatus" "VerificationStatus" NOT NULL,
    "actorId" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "verification_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "verification_events_studentId_createdAt_idx" ON "verification_events"("studentId", "createdAt");

-- CreateIndex
CREATE INDEX "verification_events_institutionId_idx" ON "verification_events"("institutionId");

-- CreateIndex
CREATE INDEX "student_profiles_institutionId_verificationStatus_submitted_idx" ON "student_profiles"("institutionId", "verificationStatus", "submittedAt");

-- AddForeignKey
ALTER TABLE "verification_events" ADD CONSTRAINT "verification_events_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verification_events" ADD CONSTRAINT "verification_events_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "student_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
