-- CreateTable
CREATE TABLE "credit_notes" (
    "id" TEXT NOT NULL,
    "airport_id" TEXT NOT NULL,
    "invoice_id" TEXT NOT NULL,
    "credit_note_number" INTEGER NOT NULL,
    "amount_minor" BIGINT NOT NULL,
    "reason" TEXT NOT NULL,
    "issued_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "issued_by_id" TEXT NOT NULL,

    CONSTRAINT "credit_notes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "credit_notes_airport_id_invoice_id_idx" ON "credit_notes"("airport_id", "invoice_id");

-- CreateIndex
CREATE UNIQUE INDEX "credit_notes_airport_id_credit_note_number_key" ON "credit_notes"("airport_id", "credit_note_number");

-- AddForeignKey
ALTER TABLE "credit_notes" ADD CONSTRAINT "credit_notes_airport_id_invoice_id_fkey" FOREIGN KEY ("airport_id", "invoice_id") REFERENCES "invoices"("airport_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "credit_notes" ADD CONSTRAINT "credit_notes_positive_amount_and_number"
  CHECK ("amount_minor" BETWEEN 1 AND 9007199254740991 AND "credit_note_number" > 0);

ALTER TABLE "credit_notes" ENABLE ROW LEVEL SECURITY;
CREATE POLICY airport_isolation ON "credit_notes"
  USING (airport_id = current_setting('app.airport_id', true))
  WITH CHECK (airport_id = current_setting('app.airport_id', true));
GRANT SELECT, INSERT ON "credit_notes" TO runwayledger_app;

CREATE FUNCTION reject_credit_note_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Credit Note is immutable' USING ERRCODE = '55000';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER credit_note_immutable
  BEFORE UPDATE OR DELETE ON "credit_notes"
  FOR EACH ROW EXECUTE FUNCTION reject_credit_note_change();
