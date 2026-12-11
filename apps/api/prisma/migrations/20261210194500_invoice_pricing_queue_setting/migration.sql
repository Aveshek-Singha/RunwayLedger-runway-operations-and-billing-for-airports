-- The pricing queue's name becomes configuration, so row-level security reads it from a
-- session setting the same way it reads the Airport. The tenant check is unchanged: a
-- tenant transaction still may only enqueue a pricing job for the Airport it is scoped
-- to, and only for the pricing queue.
DROP POLICY IF EXISTS invoice_job_insert ON pgboss.job_common;
DROP POLICY IF EXISTS invoice_job_return ON pgboss.job_common;

CREATE POLICY invoice_job_insert ON pgboss.job_common FOR INSERT TO runwayledger_app
  WITH CHECK (
    name = current_setting('app.invoice_pricing_queue', true)
    AND data->>'airportId' = current_setting('app.airport_id', true)
  );
CREATE POLICY invoice_job_return ON pgboss.job_common FOR SELECT TO runwayledger_app
  USING (
    name = current_setting('app.invoice_pricing_queue', true)
    AND data->>'airportId' = current_setting('app.airport_id', true)
  );
