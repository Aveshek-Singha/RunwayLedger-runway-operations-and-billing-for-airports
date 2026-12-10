-- CreateTable
CREATE TABLE "exchange_rates" (
    "id" TEXT NOT NULL,
    "airport_id" TEXT NOT NULL,
    "effective_date" DATE NOT NULL,
    "bdt_per_usd" TEXT NOT NULL,
    "recorded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sequence" BIGSERIAL NOT NULL,

    CONSTRAINT "exchange_rates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "exchange_rates_airport_id_effective_date_sequence_idx" ON "exchange_rates"("airport_id", "effective_date" DESC, "sequence" DESC);

-- AddForeignKey
ALTER TABLE "exchange_rates" ADD CONSTRAINT "exchange_rates_airport_id_fkey" FOREIGN KEY ("airport_id") REFERENCES "airports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "exchange_rates" ADD CONSTRAINT "exchange_rates_positive_decimal"
  CHECK ("bdt_per_usd" ~ '^[0-9]+([.][0-9]+)?$' AND "bdt_per_usd" ~ '[1-9]');

ALTER TABLE "exchange_rates" ENABLE ROW LEVEL SECURITY;
CREATE POLICY airport_isolation ON "exchange_rates"
  USING ("airport_id" = current_setting('app.airport_id', true))
  WITH CHECK ("airport_id" = current_setting('app.airport_id', true));

-- Finance corrections append a row; the application role cannot modify or remove existing rates.
GRANT SELECT, INSERT ON "exchange_rates" TO runwayledger_app;
GRANT USAGE ON SEQUENCE "exchange_rates_sequence_seq" TO runwayledger_app;
