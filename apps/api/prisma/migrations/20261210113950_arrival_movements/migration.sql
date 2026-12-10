-- CreateEnum
CREATE TYPE "MovementDirection" AS ENUM ('arrival', 'departure');

-- CreateEnum
CREATE TYPE "MovementRoute" AS ENUM ('domestic', 'international');

-- CreateEnum
CREATE TYPE "MovementState" AS ENUM ('landing_requested', 'cleared_to_land', 'landed', 'on_stand');

-- CreateTable
CREATE TABLE "movements" (
    "id" TEXT NOT NULL,
    "airport_id" TEXT NOT NULL,
    "direction" "MovementDirection" NOT NULL,
    "flight_number" TEXT NOT NULL,
    "aircraft_id" TEXT NOT NULL,
    "operator_id" TEXT NOT NULL,
    "route" "MovementRoute" NOT NULL,
    "passengers" INTEGER,
    "cargo_kg" DOUBLE PRECISION,

    CONSTRAINT "movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "movement_entries" (
    "airport_id" TEXT NOT NULL,
    "movement_id" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "state" "MovementState" NOT NULL,
    "occurred_at" TIMESTAMP(3) NOT NULL,
    "actor_id" TEXT NOT NULL,
    "runway_id" TEXT,
    "stand_id" TEXT,

    CONSTRAINT "movement_entries_pkey" PRIMARY KEY ("airport_id","movement_id","sequence")
);

-- CreateIndex
CREATE INDEX "movements_airport_id_direction_idx" ON "movements"("airport_id", "direction");

-- CreateIndex
CREATE UNIQUE INDEX "movements_airport_id_id_key" ON "movements"("airport_id", "id");

-- CreateIndex
CREATE INDEX "movement_entries_airport_id_state_runway_id_idx" ON "movement_entries"("airport_id", "state", "runway_id");

-- CreateIndex
CREATE UNIQUE INDEX "aircraft_airport_id_id_key" ON "aircraft"("airport_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "stands_airport_id_id_key" ON "stands"("airport_id", "id");

-- AddForeignKey
ALTER TABLE "movements" ADD CONSTRAINT "movements_airport_id_fkey" FOREIGN KEY ("airport_id") REFERENCES "airports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movements" ADD CONSTRAINT "movements_airport_id_aircraft_id_fkey" FOREIGN KEY ("airport_id", "aircraft_id") REFERENCES "aircraft"("airport_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movements" ADD CONSTRAINT "movements_airport_id_operator_id_fkey" FOREIGN KEY ("airport_id", "operator_id") REFERENCES "operators"("airport_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movement_entries" ADD CONSTRAINT "movement_entries_airport_id_movement_id_fkey" FOREIGN KEY ("airport_id", "movement_id") REFERENCES "movements"("airport_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movement_entries" ADD CONSTRAINT "movement_entries_airport_id_runway_id_fkey" FOREIGN KEY ("airport_id", "runway_id") REFERENCES "runways"("airport_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movement_entries" ADD CONSTRAINT "movement_entries_airport_id_stand_id_fkey" FOREIGN KEY ("airport_id", "stand_id") REFERENCES "stands"("airport_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "movements" ADD CONSTRAINT "movements_one_traffic_measure"
  CHECK (
    ("passengers" IS NOT NULL AND "passengers" >= 0 AND "cargo_kg" IS NULL)
    OR ("passengers" IS NULL AND "cargo_kg" IS NOT NULL AND "cargo_kg" >= 0 AND "cargo_kg" < 'Infinity')
  );

ALTER TABLE "movements" ENABLE ROW LEVEL SECURITY;
CREATE POLICY airport_isolation ON "movements"
  USING ("airport_id" = current_setting('app.airport_id', true))
  WITH CHECK ("airport_id" = current_setting('app.airport_id', true));
GRANT SELECT, INSERT ON "movements" TO runwayledger_app;

ALTER TABLE "movement_entries" ENABLE ROW LEVEL SECURITY;
CREATE POLICY airport_isolation ON "movement_entries"
  USING ("airport_id" = current_setting('app.airport_id', true))
  WITH CHECK ("airport_id" = current_setting('app.airport_id', true));
GRANT SELECT, INSERT ON "movement_entries" TO runwayledger_app;

CREATE FUNCTION reject_movement_entry_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Movement history is append-only' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER movement_entries_append_only
BEFORE UPDATE OR DELETE ON "movement_entries"
FOR EACH ROW EXECUTE FUNCTION reject_movement_entry_change();
