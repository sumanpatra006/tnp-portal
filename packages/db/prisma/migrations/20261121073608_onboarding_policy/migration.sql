-- AlterTable
ALTER TABLE "institutions" ADD COLUMN     "onboardingCompletedAt" TIMESTAMP(3),
ADD COLUMN     "onboardingStep" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "placement_policies" (
    "id" TEXT NOT NULL,
    "institutionId" TEXT NOT NULL,
    "maxOffers" INTEGER NOT NULL DEFAULT 1,
    "tiers" JSONB NOT NULL DEFAULT '[]',
    "blockAfterAccept" BOOLEAN NOT NULL DEFAULT true,
    "allowUpgrade" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "placement_policies_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "placement_policies_institutionId_key" ON "placement_policies"("institutionId");

-- AddForeignKey
ALTER TABLE "placement_policies" ADD CONSTRAINT "placement_policies_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
