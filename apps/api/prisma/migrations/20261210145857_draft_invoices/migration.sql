-- CreateTable
CREATE TABLE "invoices" (
    "id" TEXT NOT NULL,
    "airport_id" TEXT NOT NULL,
    "movement_id" TEXT NOT NULL,
    "happened_at" TIMESTAMP(3) NOT NULL,
    "currency" "BillingCurrency" NOT NULL,
    "mtow_kg" DOUBLE PRECISION NOT NULL,
    "vat_rate_basis_points" INTEGER NOT NULL,
    "tariff_version_id" TEXT,
    "bdt_per_usd" TEXT,
    "pricing" JSONB,
    "manual_lines" JSONB NOT NULL DEFAULT '[]',

    CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "invoices_airport_id_movement_id_key" ON "invoices"("airport_id", "movement_id");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_airport_id_id_key" ON "invoices"("airport_id", "id");

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_airport_id_movement_id_fkey" FOREIGN KEY ("airport_id", "movement_id") REFERENCES "movements"("airport_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_airport_id_tariff_version_id_fkey" FOREIGN KEY ("airport_id", "tariff_version_id") REFERENCES "tariff_versions"("airport_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "invoices" ENABLE ROW LEVEL SECURITY;
CREATE POLICY airport_isolation ON "invoices"
  USING ("airport_id" = current_setting('app.airport_id', true))
  WITH CHECK ("airport_id" = current_setting('app.airport_id', true));
GRANT SELECT, INSERT ON "invoices" TO runwayledger_app;
GRANT UPDATE ("tariff_version_id", "bdt_per_usd", "pricing", "manual_lines") ON "invoices" TO runwayledger_app;

ALTER TABLE "invoices" ADD CONSTRAINT "invoices_pricing_check" CHECK (
  ("pricing" IS NULL AND "tariff_version_id" IS NULL AND "bdt_per_usd" IS NULL)
  OR ("pricing" IS NOT NULL AND "tariff_version_id" IS NOT NULL AND
      (("currency" = 'USD') = ("bdt_per_usd" IS NOT NULL)))
);
