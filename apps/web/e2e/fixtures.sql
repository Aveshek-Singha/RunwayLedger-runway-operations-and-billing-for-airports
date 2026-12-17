-- Run only against a disposable, migrated database after db:seed.
-- The credential hash is copied from the seeded demo account.
DO $$
BEGIN
  IF current_database() NOT IN ('runwayledger_ui_baseline', 'runwayledger_ui_test') THEN
    RAISE EXCEPTION 'Browser fixtures require runwayledger_ui_baseline or runwayledger_ui_test';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM accounts a JOIN users u ON u.id = a.user_id
    WHERE u.email = 'dac.atc@demo.runwayledger.example' AND a.provider_id = 'credential'
  ) THEN
    RAISE EXCEPTION 'Seed the demo fixture first';
  END IF;
  INSERT INTO users (id, name, email, email_verified, role)
  VALUES
    ('b0000000-0000-4000-8000-000000000001', 'Browser multi', 'browser.multi@example.test', true, 'user'),
    ('b0000000-0000-4000-8000-000000000002', 'Browser no membership', 'browser.none@example.test', true, 'user'),
    ('b0000000-0000-4000-8000-000000000003', 'Browser directory', 'browser.super@example.test', true, 'super_admin')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO accounts (id, account_id, provider_id, user_id, password, updated_at)
  SELECT u.id, u.id, 'credential', u.id, a.password, now()
  FROM users u CROSS JOIN accounts a JOIN users source ON source.id = a.user_id
  WHERE u.email IN ('browser.multi@example.test', 'browser.none@example.test', 'browser.super@example.test')
    AND source.email = 'dac.atc@demo.runwayledger.example' AND a.provider_id = 'credential'
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO airport_members (id, airport_id, user_id, role)
  VALUES
    ('b0000000-0000-4000-8000-000000000011', '20000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', 'atc'),
    ('b0000000-0000-4000-8000-000000000012', '20000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000001', 'finance')
  ON CONFLICT (id) DO NOTHING;
END $$;
