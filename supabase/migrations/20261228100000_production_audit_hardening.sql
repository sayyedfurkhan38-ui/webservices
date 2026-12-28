-- Forward, non-destructive production audit hardening migration.
-- Preserves all existing customer rows and table structures.

-- 1) Idempotency keys for usage deductions and ledger entries
ALTER TABLE transactions
  ADD COLUMN IF NOT EXISTS idempotency_key text;

CREATE UNIQUE INDEX IF NOT EXISTS transactions_user_idempotency_key_idx
  ON transactions(user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

ALTER TABLE usage_records
  ADD COLUMN IF NOT EXISTS idempotency_key text;

CREATE UNIQUE INDEX IF NOT EXISTS usage_records_user_idempotency_key_idx
  ON usage_records(user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- 2) Strictly idempotent deposit function (no double-crediting, no blind flipping paused VMs to running)
CREATE OR REPLACE FUNCTION deposit_wallet_for_user(
  p_user_id text,
  p_amount numeric,
  p_description text,
  p_payment_id text,
  p_full_name text,
  p_email text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_balance numeric;
  v_existing_balance numeric;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' OR p_user_id IS NULL THEN
    RAISE EXCEPTION 'service role and Clerk user id required';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > 100000
    OR p_payment_id IS NULL OR length(trim(p_payment_id)) = 0 THEN
    RAISE EXCEPTION 'invalid deposit';
  END IF;

  -- Serialize concurrent webhook + client verify calls for the same payment id
  PERFORM pg_advisory_xact_lock(hashtextextended(p_payment_id, 0));

  SELECT balance_after INTO v_existing_balance
  FROM transactions
  WHERE provider_payment_id = p_payment_id
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'balance', v_existing_balance,
      'auto_paused', false,
      'already_credited', true
    );
  END IF;

  INSERT INTO profiles (id, full_name, email, updated_at)
  VALUES (p_user_id, COALESCE(p_full_name, ''), COALESCE(p_email, ''), now())
  ON CONFLICT (id) DO UPDATE
    SET full_name = EXCLUDED.full_name,
        email = EXCLUDED.email,
        updated_at = now();

  INSERT INTO wallet (user_id)
  VALUES (p_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  UPDATE wallet
  SET balance = balance + p_amount, auto_paused = false, updated_at = now()
  WHERE user_id = p_user_id
  RETURNING balance INTO v_balance;

  INSERT INTO transactions (user_id, type, amount, description, balance_after, provider_payment_id, idempotency_key)
  VALUES (p_user_id, 'deposit', p_amount, p_description, v_balance, p_payment_id, 'deposit:' || p_payment_id);

  -- Paused provider resources remain paused until explicitly started and confirmed via provider API.
  RETURN jsonb_build_object(
    'balance', v_balance,
    'auto_paused', false,
    'already_credited', false
  );
END;
$$;
REVOKE EXECUTE ON FUNCTION deposit_wallet_for_user(text, numeric, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION deposit_wallet_for_user(text, numeric, text, text, text, text) TO service_role;

-- 3) Idempotent record_wallet_usage (supports optional p_idempotency_key)
CREATE OR REPLACE FUNCTION record_wallet_usage(
  p_user_id text,
  p_amount numeric,
  p_description text,
  p_service text,
  p_quantity numeric,
  p_unit text,
  p_resource_id uuid DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_balance numeric;
  v_paused boolean := false;
  v_existing_balance numeric;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' OR p_user_id IS NULL THEN
    RAISE EXCEPTION 'service role and Clerk user id required';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > 100000
    OR p_quantity IS NULL OR p_quantity <= 0 OR p_quantity > 1000000000
    OR p_service IS NULL OR length(p_service) = 0
    OR p_unit IS NULL OR length(p_unit) = 0 THEN
    RAISE EXCEPTION 'invalid usage record';
  END IF;
  IF p_resource_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM resources WHERE id = p_resource_id AND user_id = p_user_id
  ) THEN
    RAISE EXCEPTION 'resource does not belong to user';
  END IF;

  IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(p_user_id || ':' || p_idempotency_key, 0));
    SELECT balance_after INTO v_existing_balance
    FROM transactions
    WHERE user_id = p_user_id AND idempotency_key = p_idempotency_key
    LIMIT 1;
    IF FOUND THEN
      SELECT auto_paused INTO v_paused FROM wallet WHERE user_id = p_user_id;
      RETURN jsonb_build_object(
        'balance', v_existing_balance,
        'auto_paused', COALESCE(v_paused, false),
        'already_processed', true
      );
    END IF;
  END IF;

  UPDATE wallet
  SET balance = balance - p_amount, updated_at = now()
  WHERE user_id = p_user_id
  RETURNING balance INTO v_balance;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'wallet unavailable';
  END IF;

  IF v_balance <= 0 THEN
    v_balance := 0;
    UPDATE wallet SET balance = 0, auto_paused = true WHERE user_id = p_user_id;
    UPDATE resources SET status = 'paused' WHERE user_id = p_user_id AND status = 'running';
    v_paused := true;
  ELSE
    SELECT auto_paused INTO v_paused FROM wallet WHERE user_id = p_user_id;
  END IF;

  INSERT INTO transactions (user_id, type, amount, description, balance_after, idempotency_key)
  VALUES (p_user_id, 'usage', p_amount, p_description, v_balance, NULLIF(trim(p_idempotency_key), ''));

  INSERT INTO usage_records (user_id, resource_id, service, quantity, unit, amount, description, idempotency_key)
  VALUES (p_user_id, p_resource_id, p_service, p_quantity, p_unit, p_amount, p_description, NULLIF(trim(p_idempotency_key), ''));

  RETURN jsonb_build_object('balance', v_balance, 'auto_paused', v_paused, 'already_processed', false);
END;
$$;
REVOKE EXECUTE ON FUNCTION record_wallet_usage(text, numeric, text, text, numeric, text, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION record_wallet_usage(text, numeric, text, text, numeric, text, uuid, text) TO service_role;

-- 4) Real invoices table backed by usage_records
CREATE TABLE IF NOT EXISTS invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number text NOT NULL UNIQUE,
  user_id text NOT NULL,
  period_start timestamptz NOT NULL,
  period_end timestamptz NOT NULL,
  currency text NOT NULL DEFAULT 'INR' CHECK (currency IN ('INR', 'USD')),
  subtotal numeric(12, 2) NOT NULL DEFAULT 0,
  tax_rate numeric(5, 4) NOT NULL DEFAULT 0.18,
  tax_amount numeric(12, 2) NOT NULL DEFAULT 0,
  total numeric(12, 2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'issued' CHECK (status IN ('issued', 'zero_usage', 'void')),
  line_items jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, period_start, period_end)
);

CREATE INDEX IF NOT EXISTS invoices_user_period_idx ON invoices(user_id, period_start DESC);
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON invoices FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON invoices TO service_role;

-- 5) Fix Supabase security warnings: close public answer-key exposure on exam_questions
--    and tighten views and sequences to service_role only.
DROP POLICY IF EXISTS "exam_questions_select" ON exam_questions;
REVOKE ALL ON TABLE exam_questions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE exam_questions TO service_role;

REVOKE ALL ON cloud_resources, wallet_transactions FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON courses FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE wallet_id_seq FROM PUBLIC, anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE wallet_id_seq TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_class WHERE relkind = 'S' AND relname = 'console_audit_logs_id_seq') THEN
    REVOKE ALL ON SEQUENCE console_audit_logs_id_seq FROM PUBLIC, anon, authenticated;
    GRANT USAGE, SELECT ON SEQUENCE console_audit_logs_id_seq TO service_role;
  END IF;
END;
$$;
