-- The committed Invoice number is derived under the Airport lock from RLS-protected rows.
ALTER TABLE "airports" DROP COLUMN "invoice_number_sequence";
