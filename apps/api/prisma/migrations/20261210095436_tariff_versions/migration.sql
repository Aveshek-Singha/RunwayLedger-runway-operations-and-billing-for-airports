-- CreateTable
CREATE TABLE "tariff_versions" (
    "id" TEXT NOT NULL,
    "airport_id" TEXT NOT NULL,
    "effective_from" DATE NOT NULL,
    "approved_by_id" TEXT NOT NULL,
    "approved_by_name" TEXT NOT NULL,
    "rules" JSONB NOT NULL,
    "used_at" TIMESTAMP(3),

    CONSTRAINT "tariff_versions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tariff_versions_airport_id_effective_from_key" ON "tariff_versions"("airport_id", "effective_from");

-- CreateIndex
CREATE UNIQUE INDEX "tariff_versions_airport_id_id_key" ON "tariff_versions"("airport_id", "id");

-- AddForeignKey
ALTER TABLE "tariff_versions" ADD CONSTRAINT "tariff_versions_airport_id_fkey" FOREIGN KEY ("airport_id") REFERENCES "airports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "tariff_versions" ENABLE ROW LEVEL SECURITY;
CREATE POLICY airport_isolation ON "tariff_versions"
  USING ("airport_id" = current_setting('app.airport_id', true))
  WITH CHECK ("airport_id" = current_setting('app.airport_id', true));
GRANT SELECT, INSERT ON "tariff_versions" TO runwayledger_app;
GRANT UPDATE ("rules", "approved_by_id", "approved_by_name", "used_at") ON "tariff_versions" TO runwayledger_app;

-- The Invoice transaction sets used_at when it first prices a Movement.
CREATE FUNCTION reject_used_tariff_version_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.used_at IS NOT NULL AND NEW IS DISTINCT FROM OLD THEN
    RAISE EXCEPTION 'This Tariff version has already priced a Movement' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER tariff_version_use_lock
BEFORE UPDATE ON "tariff_versions"
FOR EACH ROW EXECUTE FUNCTION reject_used_tariff_version_change();
