-- CreateEnum
CREATE TYPE "ResumeStatus" AS ENUM ('PENDING', 'READY', 'FAILED');

-- CreateTable
CREATE TABLE "resume_files" (
    "id" TEXT NOT NULL,
    "institutionId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "dataHash" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "status" "ResumeStatus" NOT NULL DEFAULT 'PENDING',
    "storageKey" TEXT,
    "renderMs" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "resume_files_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "resume_files_institutionId_idx" ON "resume_files"("institutionId");

-- CreateIndex
CREATE UNIQUE INDEX "resume_files_studentId_dataHash_key" ON "resume_files"("studentId", "dataHash");

-- AddForeignKey
ALTER TABLE "resume_files" ADD CONSTRAINT "resume_files_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resume_files" ADD CONSTRAINT "resume_files_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "student_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
