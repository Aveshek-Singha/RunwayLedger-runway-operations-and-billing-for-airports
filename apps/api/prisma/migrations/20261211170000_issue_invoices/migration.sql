-- AlterTable
ALTER TABLE "airports" ADD COLUMN     "invoice_number_sequence" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "invoices" ADD COLUMN     "exchange_rate_effective_date" DATE,
ADD COLUMN     "invoice_number" INTEGER,
ADD COLUMN     "issued_at" TIMESTAMP(3),
ADD COLUMN     "issued_by_id" TEXT,
ADD COLUMN     "issued_by_name" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "invoices_airport_id_invoice_number_key" ON "invoices"("airport_id", "invoice_number");

ALTER TABLE "airports"
  ADD CONSTRAINT "airports_invoice_number_sequence_check" CHECK ("invoice_number_sequence" >= 0);

ALTER TABLE "invoices"
  ADD CONSTRAINT "invoices_issued_fields_check" CHECK (
    (
      "invoice_number" IS NULL AND "issued_at" IS NULL AND
      "issued_by_id" IS NULL AND "issued_by_name" IS NULL AND
      "exchange_rate_effective_date" IS NULL
    ) OR (
      "invoice_number" > 0 AND "issued_at" IS NOT NULL AND
      "issued_by_id" IS NOT NULL AND "issued_by_name" IS NOT NULL AND
      "pricing" IS NOT NULL AND "tariff_version_id" IS NOT NULL AND
      (("currency" = 'USD' AND "bdt_per_usd" IS NOT NULL AND "exchange_rate_effective_date" IS NOT NULL)
        OR ("currency" = 'BDT' AND "bdt_per_usd" IS NULL AND "exchange_rate_effective_date" IS NULL))
    )
  );

-- The app may advance the sequence but cannot rewrite other Airport fields.
GRANT UPDATE ("invoice_number_sequence") ON "airports" TO runwayledger_app;
-- Draft pricing remains editable; issuance fields are assigned in the same transaction.
GRANT UPDATE ("invoice_number", "issued_at", "issued_by_id", "issued_by_name", "exchange_rate_effective_date")
  ON "invoices" TO runwayledger_app;

CREATE FUNCTION reject_issued_invoice_change() RETURNS trigger AS $$
BEGIN
  IF OLD.invoice_number IS NOT NULL THEN
    RAISE EXCEPTION 'Issued Invoice is immutable' USING ERRCODE = '55000';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER issued_invoice_immutable
  BEFORE UPDATE OR DELETE ON "invoices"
  FOR EACH ROW EXECUTE FUNCTION reject_issued_invoice_change();
