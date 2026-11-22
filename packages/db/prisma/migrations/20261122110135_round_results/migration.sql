-- CreateEnum
CREATE TYPE "RoundOutcome" AS ENUM ('QUALIFIED', 'REJECTED', 'ABSENT');

-- AlterEnum
ALTER TYPE "ImportType" ADD VALUE 'ROUND_RESULTS';

-- AlterTable
ALTER TABLE "import_jobs" ADD COLUMN     "roundId" TEXT;

-- CreateTable
CREATE TABLE "round_results" (
    "id" TEXT NOT NULL,
    "institutionId" TEXT NOT NULL,
    "roundId" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "outcome" "RoundOutcome" NOT NULL,
    "remarks" TEXT,
    "recordedById" TEXT NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "round_results_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "round_results_applicationId_idx" ON "round_results"("applicationId");

-- CreateIndex
CREATE INDEX "round_results_institutionId_idx" ON "round_results"("institutionId");

-- CreateIndex
CREATE UNIQUE INDEX "round_results_roundId_applicationId_key" ON "round_results"("roundId", "applicationId");

-- AddForeignKey
ALTER TABLE "import_jobs" ADD CONSTRAINT "import_jobs_roundId_fkey" FOREIGN KEY ("roundId") REFERENCES "rounds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "round_results" ADD CONSTRAINT "round_results_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "round_results" ADD CONSTRAINT "round_results_roundId_fkey" FOREIGN KEY ("roundId") REFERENCES "rounds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "round_results" ADD CONSTRAINT "round_results_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
