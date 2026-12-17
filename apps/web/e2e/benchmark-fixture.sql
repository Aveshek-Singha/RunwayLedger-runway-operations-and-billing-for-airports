-- Optional performance fixture. Run after db:seed in a separate disposable database.
DO $$
BEGIN
  IF current_database() <> 'runwayledger_ui_benchmark' THEN
    RAISE EXCEPTION 'Performance fixture requires runwayledger_ui_benchmark';
  END IF;
  IF EXISTS (SELECT 1 FROM movements WHERE flight_number = 'BENCH0001') THEN
    RAISE EXCEPTION 'Performance fixture already exists; use a fresh database';
  END IF;
  CREATE TEMP TABLE ui_bench_ids (n integer, movement_id text) ON COMMIT DROP;
  INSERT INTO ui_bench_ids SELECT n, gen_random_uuid()::text FROM generate_series(1, 508) n;
  INSERT INTO movements (id, airport_id, direction, flight_number, aircraft_id, operator_id, route, passengers, priority, emergency)
  SELECT b.movement_id, m.airport_id, m.direction,
    CASE WHEN b.n <= 500 THEN 'BENCH' ELSE 'BENCHQ' END || lpad(b.n::text, 4, '0'),
    m.aircraft_id, m.operator_id, m.route, m.passengers, b.n = 502, b.n = 501
  FROM ui_bench_ids b CROSS JOIN movements m
  WHERE m.airport_id = '20000000-0000-4000-8000-000000000001' AND m.flight_number = 'DAC101';
  INSERT INTO movement_entries (airport_id, movement_id, sequence, state, occurred_at, actor_id, runway_id)
  SELECT e.airport_id, b.movement_id, 1,
    CASE WHEN b.n <= 500 THEN 'landed'::"MovementState" ELSE 'landing_requested'::"MovementState" END,
    e.occurred_at + b.n * interval '1 second', e.actor_id,
    CASE WHEN b.n <= 500 THEN e.runway_id ELSE NULL END
  FROM ui_bench_ids b CROSS JOIN movement_entries e
  JOIN movements m ON m.id = e.movement_id AND m.airport_id = e.airport_id
  WHERE m.airport_id = '20000000-0000-4000-8000-000000000001'
    AND m.flight_number = 'DAC101' AND e.state = 'landed';
  INSERT INTO invoices (id, airport_id, movement_id, happened_at, currency, mtow_kg, vat_rate_basis_points,
    tariff_version_id, bdt_per_usd, exchange_rate_effective_date, pricing, manual_lines,
    invoice_number, issued_at, issued_by_id, issued_by_name)
  SELECT gen_random_uuid()::text, i.airport_id, b.movement_id, i.happened_at, i.currency, i.mtow_kg,
    i.vat_rate_basis_points, i.tariff_version_id, i.bdt_per_usd, i.exchange_rate_effective_date,
    i.pricing, i.manual_lines, 1000 + b.n, i.issued_at, i.issued_by_id, i.issued_by_name
  FROM ui_bench_ids b CROSS JOIN invoices i
  WHERE b.n <= 500 AND i.airport_id = '20000000-0000-4000-8000-000000000001' AND i.invoice_number = 1;
END $$;
