-- CreateTable
CREATE TABLE "payments" (
    "id" TEXT NOT NULL,
    "airport_id" TEXT NOT NULL,
    "invoice_id" TEXT NOT NULL,
    "amount_minor" BIGINT NOT NULL,
    "method" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "recorded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recorded_by_id" TEXT NOT NULL,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "payments_airport_id_invoice_id_idx" ON "payments"("airport_id", "invoice_id");

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_airport_id_invoice_id_fkey" FOREIGN KEY ("airport_id", "invoice_id") REFERENCES "invoices"("airport_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "payments" ADD CONSTRAINT "payments_positive_amount"
  CHECK ("amount_minor" BETWEEN 1 AND 9007199254740991);
ALTER TABLE "payments" ENABLE ROW LEVEL SECURITY;
CREATE POLICY airport_isolation ON "payments"
  USING (airport_id = current_setting('app.airport_id', true))
  WITH CHECK (airport_id = current_setting('app.airport_id', true));
GRANT SELECT, INSERT ON "payments" TO runwayledger_app;
