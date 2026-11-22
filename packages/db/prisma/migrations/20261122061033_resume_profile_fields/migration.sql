-- Profile fields a resume needs: degree name per department, experience location, grouped
-- skills, and a separate list of activities (leadership, extracurriculars, achievements).

-- CreateEnum
CREATE TYPE "ActivityKind" AS ENUM ('POSITION_OF_RESPONSIBILITY', 'EXTRACURRICULAR', 'ACHIEVEMENT');

-- AlterTable
ALTER TABLE "departments" ADD COLUMN     "degreeName" TEXT;

-- AlterTable
ALTER TABLE "experiences" ADD COLUMN     "location" TEXT;

-- AlterTable
ALTER TABLE "student_profiles" ADD COLUMN     "skillFrameworks" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "skillLanguages" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "skillLibraries" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "skillTools" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "activities" (
    "id" TEXT NOT NULL,
    "institutionId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "kind" "ActivityKind" NOT NULL,
    "title" TEXT NOT NULL,
    "organisation" TEXT,
    "description" TEXT,
    "startDate" DATE,
    "endDate" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "activities_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "activities_studentId_idx" ON "activities"("studentId");

-- CreateIndex
CREATE INDEX "activities_institutionId_idx" ON "activities"("institutionId");

-- AddForeignKey
ALTER TABLE "activities" ADD CONSTRAINT "activities_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activities" ADD CONSTRAINT "activities_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "student_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Positions of responsibility move from experiences to activities, keeping their ids and dates.
INSERT INTO "activities" ("id", "institutionId", "studentId", "kind", "title", "organisation",
  "description", "startDate", "endDate", "createdAt", "updatedAt")
SELECT "id", "institutionId", "studentId", 'POSITION_OF_RESPONSIBILITY', "title", "organisation",
  "description", "startDate", "endDate", "createdAt", "updatedAt"
FROM "experiences"
WHERE "type" = 'POSITION_OF_RESPONSIBILITY';

DELETE FROM "experiences" WHERE "type" = 'POSITION_OF_RESPONSIBILITY';

-- AlterEnum: the value has no rows left.
BEGIN;
CREATE TYPE "ExpType_new" AS ENUM ('INTERNSHIP', 'APPRENTICESHIP', 'JOB');
ALTER TABLE "experiences" ALTER COLUMN "type" TYPE "ExpType_new" USING ("type"::text::"ExpType_new");
ALTER TYPE "ExpType" RENAME TO "ExpType_old";
ALTER TYPE "ExpType_new" RENAME TO "ExpType";
DROP TYPE "public"."ExpType_old";
COMMIT;
