-- CreateTable
CREATE TABLE "airport_operating_hours" (
    "airport_id" TEXT NOT NULL,
    "windows" JSONB NOT NULL,
    "retired_at" TIMESTAMP(3),

    CONSTRAINT "airport_operating_hours_pkey" PRIMARY KEY ("airport_id")
);

-- AddForeignKey
ALTER TABLE "airport_operating_hours" ADD CONSTRAINT "airport_operating_hours_airport_id_fkey" FOREIGN KEY ("airport_id") REFERENCES "airports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "airport_operating_hours" ENABLE ROW LEVEL SECURITY;
CREATE POLICY airport_isolation ON "airport_operating_hours"
  USING ("airport_id" = current_setting('app.airport_id', true))
  WITH CHECK ("airport_id" = current_setting('app.airport_id', true));
GRANT SELECT, INSERT ON "airport_operating_hours" TO runwayledger_app;
GRANT UPDATE ("windows", "retired_at") ON "airport_operating_hours" TO runwayledger_app;
