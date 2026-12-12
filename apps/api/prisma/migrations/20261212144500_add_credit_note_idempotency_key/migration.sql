ALTER TABLE "credit_notes"
  ADD COLUMN "idempotency_key" UUID,
  ADD COLUMN "idempotency_mode" TEXT;

CREATE UNIQUE INDEX "credit_notes_airport_id_idempotency_key_key"
  ON "credit_notes" ("airport_id", "idempotency_key");
