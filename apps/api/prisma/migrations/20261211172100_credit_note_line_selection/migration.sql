-- AlterTable
ALTER TABLE "credit_notes" ADD COLUMN     "line_keys" TEXT[] DEFAULT ARRAY[]::TEXT[];
