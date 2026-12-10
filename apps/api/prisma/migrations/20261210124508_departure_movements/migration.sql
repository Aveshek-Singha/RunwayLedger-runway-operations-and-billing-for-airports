-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "MovementState" ADD VALUE 'takeoff_requested';
ALTER TYPE "MovementState" ADD VALUE 'waiting_at_stand';
ALTER TYPE "MovementState" ADD VALUE 'cleared_for_takeoff';
ALTER TYPE "MovementState" ADD VALUE 'departed';

-- AlterTable
ALTER TABLE "movements" ADD COLUMN     "arrival_id" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "movements_airport_id_arrival_id_key" ON "movements"("airport_id", "arrival_id");

-- AddForeignKey
ALTER TABLE "movements" ADD CONSTRAINT "movements_airport_id_arrival_id_fkey" FOREIGN KEY ("airport_id", "arrival_id") REFERENCES "movements"("airport_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "movements"
  ADD CONSTRAINT "movements_pair_is_departure_check"
  CHECK ("arrival_id" IS NULL OR ("direction" = 'departure' AND "arrival_id" <> "id"));

ALTER TABLE "movement_entries"
  DROP CONSTRAINT "movement_entries_holding_reason_check",
  ADD CONSTRAINT "movement_entries_delay_reason_check"
  CHECK (("state"::text IN ('holding', 'waiting_at_stand')) = ("delay_reason" IS NOT NULL));
