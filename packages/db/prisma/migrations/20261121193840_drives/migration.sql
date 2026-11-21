-- CreateEnum
CREATE TYPE "DriveType" AS ENUM ('FULL_TIME', 'INTERNSHIP', 'INTERNSHIP_WITH_PPO');

-- CreateEnum
CREATE TYPE "DriveMode" AS ENUM ('ON_CAMPUS', 'OFF_CAMPUS', 'VIRTUAL');

-- CreateEnum
CREATE TYPE "DriveStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'IN_PROGRESS', 'RESULTS_DECLARED', 'CLOSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "RoundType" AS ENUM ('APTITUDE', 'CODING', 'GROUP_DISCUSSION', 'TECHNICAL', 'HR', 'OTHER');

-- CreateTable
CREATE TABLE "drives" (
    "id" TEXT NOT NULL,
    "institutionId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "type" "DriveType" NOT NULL,
    "mode" "DriveMode" NOT NULL,
    "location" TEXT,
    "status" "DriveStatus" NOT NULL DEFAULT 'DRAFT',
    "eligibility" JSONB NOT NULL DEFAULT '{}',
    "registrationOpensAt" TIMESTAMP(3),
    "registrationClosesAt" TIMESTAMP(3),
    "externalTestLink" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "drives_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_profiles" (
    "id" TEXT NOT NULL,
    "institutionId" TEXT NOT NULL,
    "driveId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "ctcPaise" BIGINT,
    "stipendPaise" BIGINT,
    "openings" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "job_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rounds" (
    "id" TEXT NOT NULL,
    "institutionId" TEXT NOT NULL,
    "driveId" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "type" "RoundType" NOT NULL,
    "scheduledAt" TIMESTAMP(3),
    "venue" TEXT,
    "isFinal" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rounds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "drive_events" (
    "id" TEXT NOT NULL,
    "institutionId" TEXT NOT NULL,
    "driveId" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "fromStatus" "DriveStatus" NOT NULL,
    "toStatus" "DriveStatus" NOT NULL,
    "actorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "drive_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "drives_institutionId_status_createdAt_idx" ON "drives"("institutionId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "drives_companyId_idx" ON "drives"("companyId");

-- CreateIndex
CREATE INDEX "job_profiles_driveId_idx" ON "job_profiles"("driveId");

-- CreateIndex
CREATE INDEX "job_profiles_institutionId_idx" ON "job_profiles"("institutionId");

-- CreateIndex
CREATE INDEX "rounds_institutionId_idx" ON "rounds"("institutionId");

-- CreateIndex
CREATE UNIQUE INDEX "rounds_driveId_sequence_key" ON "rounds"("driveId", "sequence");

-- CreateIndex
CREATE INDEX "drive_events_driveId_createdAt_idx" ON "drive_events"("driveId", "createdAt");

-- CreateIndex
CREATE INDEX "drive_events_institutionId_idx" ON "drive_events"("institutionId");

-- AddForeignKey
ALTER TABLE "drives" ADD CONSTRAINT "drives_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drives" ADD CONSTRAINT "drives_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_profiles" ADD CONSTRAINT "job_profiles_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_profiles" ADD CONSTRAINT "job_profiles_driveId_fkey" FOREIGN KEY ("driveId") REFERENCES "drives"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rounds" ADD CONSTRAINT "rounds_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rounds" ADD CONSTRAINT "rounds_driveId_fkey" FOREIGN KEY ("driveId") REFERENCES "drives"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drive_events" ADD CONSTRAINT "drive_events_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drive_events" ADD CONSTRAINT "drive_events_driveId_fkey" FOREIGN KEY ("driveId") REFERENCES "drives"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
