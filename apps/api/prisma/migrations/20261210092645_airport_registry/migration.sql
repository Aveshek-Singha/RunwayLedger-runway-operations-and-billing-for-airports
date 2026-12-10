-- CreateEnum
CREATE TYPE "OperatorType" AS ENUM ('domestic', 'international');

-- CreateEnum
CREATE TYPE "BillingCurrency" AS ENUM ('BDT', 'USD');

-- CreateTable
CREATE TABLE "stands" (
    "id" TEXT NOT NULL,
    "airport_id" TEXT NOT NULL,
    "designator" TEXT NOT NULL,
    "retired_at" TIMESTAMP(3),

    CONSTRAINT "stands_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "operators" (
    "id" TEXT NOT NULL,
    "airport_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "icao_code" TEXT NOT NULL,
    "iata_code" TEXT,
    "billing_contact" TEXT NOT NULL,
    "type" "OperatorType" NOT NULL,
    "billing_currency" "BillingCurrency" NOT NULL,
    "retired_at" TIMESTAMP(3),

    CONSTRAINT "operators_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "aircraft" (
    "id" TEXT NOT NULL,
    "airport_id" TEXT NOT NULL,
    "registration" TEXT NOT NULL,
    "aircraft_type_id" TEXT NOT NULL,
    "operator_id" TEXT NOT NULL,
    "retired_at" TIMESTAMP(3),

    CONSTRAINT "aircraft_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "stands_airport_id_designator_key" ON "stands"("airport_id", "designator");

-- CreateIndex
CREATE UNIQUE INDEX "operators_airport_id_id_key" ON "operators"("airport_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "operators_airport_id_icao_code_key" ON "operators"("airport_id", "icao_code");

-- CreateIndex
CREATE UNIQUE INDEX "operators_airport_id_iata_code_key" ON "operators"("airport_id", "iata_code");

-- CreateIndex
CREATE INDEX "aircraft_airport_id_operator_id_retired_at_idx" ON "aircraft"("airport_id", "operator_id", "retired_at");

-- CreateIndex
CREATE INDEX "aircraft_aircraft_type_id_idx" ON "aircraft"("aircraft_type_id");

-- CreateIndex
CREATE UNIQUE INDEX "aircraft_airport_id_registration_key" ON "aircraft"("airport_id", "registration");

-- AddForeignKey
ALTER TABLE "stands" ADD CONSTRAINT "stands_airport_id_fkey" FOREIGN KEY ("airport_id") REFERENCES "airports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operators" ADD CONSTRAINT "operators_airport_id_fkey" FOREIGN KEY ("airport_id") REFERENCES "airports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "aircraft" ADD CONSTRAINT "aircraft_airport_id_fkey" FOREIGN KEY ("airport_id") REFERENCES "airports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "aircraft" ADD CONSTRAINT "aircraft_aircraft_type_id_fkey" FOREIGN KEY ("aircraft_type_id") REFERENCES "aircraft_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "aircraft" ADD CONSTRAINT "aircraft_airport_id_operator_id_fkey" FOREIGN KEY ("airport_id", "operator_id") REFERENCES "operators"("airport_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Airport isolation and column-level mutation grants (ADR-0006).

ALTER TABLE "stands" ENABLE ROW LEVEL SECURITY;
CREATE POLICY airport_isolation ON "stands"
  USING ("airport_id" = current_setting('app.airport_id', true))
  WITH CHECK ("airport_id" = current_setting('app.airport_id', true));
GRANT SELECT, INSERT ON "stands" TO runwayledger_app;
GRANT UPDATE ("designator", "retired_at") ON "stands" TO runwayledger_app;

ALTER TABLE "operators" ENABLE ROW LEVEL SECURITY;
CREATE POLICY airport_isolation ON "operators"
  USING ("airport_id" = current_setting('app.airport_id', true))
  WITH CHECK ("airport_id" = current_setting('app.airport_id', true));
GRANT SELECT, INSERT ON "operators" TO runwayledger_app;
GRANT UPDATE ("name", "icao_code", "iata_code", "billing_contact", "type", "billing_currency", "retired_at") ON "operators" TO runwayledger_app;

ALTER TABLE "aircraft" ENABLE ROW LEVEL SECURITY;
CREATE POLICY airport_isolation ON "aircraft"
  USING ("airport_id" = current_setting('app.airport_id', true))
  WITH CHECK ("airport_id" = current_setting('app.airport_id', true));
GRANT SELECT, INSERT ON "aircraft" TO runwayledger_app;
GRANT UPDATE ("registration", "aircraft_type_id", "operator_id", "retired_at") ON "aircraft" TO runwayledger_app;
