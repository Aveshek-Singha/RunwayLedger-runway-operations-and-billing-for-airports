-- CreateEnum
CREATE TYPE "DelayReason" AS ENUM ('runway_occupied', 'runway_closed', 'runway_maintenance', 'outside_operating_hours', 'no_runway_configured');

-- AlterEnum
ALTER TYPE "MovementState" ADD VALUE 'holding';

-- AlterTable
ALTER TABLE "movement_entries" ADD COLUMN     "delay_reason" "DelayReason";
-- A holding entry always has an attributable coded delay reason.
ALTER TABLE "movement_entries"
  ADD CONSTRAINT "movement_entries_holding_reason_check"
  CHECK (("state"::text = 'holding') = ("delay_reason" IS NOT NULL));
