-- AlterTable
ALTER TABLE "audit_entries" ALTER COLUMN "airport_id" DROP NOT NULL;

-- CreateTable
CREATE TABLE "aircraft_types" (
    "id" TEXT NOT NULL,
    "icao_code" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "mtow_kg" DOUBLE PRECISION NOT NULL,
    "seats" INTEGER NOT NULL,

    CONSTRAINT "aircraft_types_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "aircraft_types_icao_code_key" ON "aircraft_types"("icao_code");

-- Shared reference data stays outside Airport row-level security (ADR-0005).
GRANT SELECT ON "aircraft_types" TO runwayledger_app;

ALTER TABLE "aircraft_types"
  ADD CONSTRAINT "aircraft_types_icao_code_format" CHECK ("icao_code" ~ '^[A-Z0-9]{2,4}$'),
  ADD CONSTRAINT "aircraft_types_positive_mtow" CHECK ("mtow_kg" > 0 AND "mtow_kg" < 'Infinity'::double precision),
  ADD CONSTRAINT "aircraft_types_nonnegative_seats" CHECK ("seats" >= 0);

-- The existing Airport policy rejects NULL when reading or inserting through runwayledger_app.
-- Catalogue audit entries are always global.
ALTER TABLE "audit_entries" ADD CONSTRAINT "audit_aircraft_type_is_global"
  CHECK ("resource_type" <> 'aircraft_type' OR "airport_id" IS NULL);
