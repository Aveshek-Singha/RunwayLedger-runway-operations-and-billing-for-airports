-- CreateEnum
CREATE TYPE "RunwayStatus" AS ENUM ('open', 'closed', 'maintenance');

-- CreateEnum
CREATE TYPE "AuditAction" AS ENUM ('create', 'change', 'retire');

-- CreateTable
CREATE TABLE "runways" (
    "id" TEXT NOT NULL,
    "airport_id" TEXT NOT NULL,
    "designator" TEXT NOT NULL,
    "retired_at" TIMESTAMP(3),

    CONSTRAINT "runways_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "runway_status_changes" (
    "airport_id" TEXT NOT NULL,
    "runway_id" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "status" "RunwayStatus" NOT NULL,
    "changed_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "runway_status_changes_pkey" PRIMARY KEY ("airport_id","runway_id","revision")
);

-- CreateTable
CREATE TABLE "audit_entries" (
    "id" TEXT NOT NULL,
    "airport_id" TEXT NOT NULL,
    "actor_id" TEXT NOT NULL,
    "actor_name" TEXT NOT NULL,
    "action" "AuditAction" NOT NULL,
    "resource_type" TEXT NOT NULL,
    "resource_id" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB NOT NULL,
    "occurred_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "audit_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "runways_airport_id_designator_key" ON "runways"("airport_id", "designator");

-- CreateIndex
CREATE UNIQUE INDEX "runways_airport_id_id_key" ON "runways"("airport_id", "id");

-- CreateIndex
CREATE INDEX "runway_status_changes_airport_id_runway_id_changed_at_idx" ON "runway_status_changes"("airport_id", "runway_id", "changed_at");

-- CreateIndex
CREATE INDEX "audit_entries_airport_id_occurred_at_id_idx" ON "audit_entries"("airport_id", "occurred_at", "id");

-- AddForeignKey
ALTER TABLE "runways" ADD CONSTRAINT "runways_airport_id_fkey" FOREIGN KEY ("airport_id") REFERENCES "airports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "runway_status_changes" ADD CONSTRAINT "runway_status_changes_airport_id_runway_id_fkey" FOREIGN KEY ("airport_id", "runway_id") REFERENCES "runways"("airport_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_entries" ADD CONSTRAINT "audit_entries_airport_id_fkey" FOREIGN KEY ("airport_id") REFERENCES "airports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Airport isolation follows the transaction's active Airport (ADR-0006).
ALTER TABLE "runways" ENABLE ROW LEVEL SECURITY;
CREATE POLICY airport_isolation ON "runways"
  USING ("airport_id" = current_setting('app.airport_id', true))
  WITH CHECK ("airport_id" = current_setting('app.airport_id', true));
GRANT SELECT, INSERT ON "runways" TO runwayledger_app;
GRANT UPDATE ("retired_at") ON "runways" TO runwayledger_app;

ALTER TABLE "runway_status_changes" ENABLE ROW LEVEL SECURITY;
CREATE POLICY airport_isolation ON "runway_status_changes"
  USING ("airport_id" = current_setting('app.airport_id', true))
  WITH CHECK ("airport_id" = current_setting('app.airport_id', true));
GRANT SELECT, INSERT ON "runway_status_changes" TO runwayledger_app;

ALTER TABLE "audit_entries" ENABLE ROW LEVEL SECURITY;
CREATE POLICY airport_isolation ON "audit_entries"
  USING ("airport_id" = current_setting('app.airport_id', true))
  WITH CHECK ("airport_id" = current_setting('app.airport_id', true));
GRANT SELECT, INSERT ON "audit_entries" TO runwayledger_app;
