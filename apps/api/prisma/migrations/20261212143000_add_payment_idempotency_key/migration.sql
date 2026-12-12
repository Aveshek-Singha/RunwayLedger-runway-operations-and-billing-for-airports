ALTER TABLE "payments" ADD COLUMN "idempotency_key" UUID;

CREATE UNIQUE INDEX "payments_airport_id_idempotency_key_key"
  ON "payments" ("airport_id", "idempotency_key");
