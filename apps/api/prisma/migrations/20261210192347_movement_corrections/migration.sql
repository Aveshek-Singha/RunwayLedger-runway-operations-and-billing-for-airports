-- CreateEnum
CREATE TYPE "MovementCorrectionField" AS ENUM ('passengers', 'cargo_kg');

-- AlterTable
ALTER TABLE "movement_entries" ADD COLUMN     "correction_field" "MovementCorrectionField",
ADD COLUMN     "correction_new_value" JSONB,
ADD COLUMN     "correction_old_value" JSONB,
ADD COLUMN     "correction_reason" TEXT;

-- A state event has no correction values; a correction event has a complete numeric change and reason.
ALTER TABLE "movement_entries"
  ADD CONSTRAINT "movement_entries_correction_details_check"
  CHECK (
    (
      "correction_field" IS NULL
      AND "correction_old_value" IS NULL
      AND "correction_new_value" IS NULL
      AND "correction_reason" IS NULL
    )
    OR (
      "correction_field" IS NOT NULL
      AND "correction_old_value" IS NOT NULL
      AND jsonb_typeof("correction_old_value") = 'number'
      AND "correction_new_value" IS NOT NULL
      AND jsonb_typeof("correction_new_value") = 'number'
      AND "correction_old_value" <> "correction_new_value"
      AND "correction_reason" IS NOT NULL
      AND btrim("correction_reason") <> ''
    )
  );