-- CreateTable
CREATE TABLE "share_links" (
    "id" TEXT NOT NULL,
    "institutionId" TEXT NOT NULL,
    "driveId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "maskedFields" TEXT[],
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "lastViewedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "share_links_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "share_links_tokenHash_key" ON "share_links"("tokenHash");

-- CreateIndex
CREATE INDEX "share_links_institutionId_driveId_createdAt_idx" ON "share_links"("institutionId", "driveId", "createdAt");

-- CreateIndex
CREATE INDEX "share_links_driveId_idx" ON "share_links"("driveId");

-- AddForeignKey
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_driveId_fkey" FOREIGN KEY ("driveId") REFERENCES "drives"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
