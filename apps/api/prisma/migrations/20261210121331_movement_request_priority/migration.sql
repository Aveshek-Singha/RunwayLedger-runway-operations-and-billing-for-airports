-- AlterTable
ALTER TABLE "movements" ADD COLUMN     "emergency" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "priority" BOOLEAN NOT NULL DEFAULT false;
