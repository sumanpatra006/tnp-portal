-- DropForeignKey
ALTER TABLE "users" DROP CONSTRAINT "users_institutionId_fkey";

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
