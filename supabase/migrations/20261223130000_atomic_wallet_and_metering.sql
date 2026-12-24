CREATE OR REPLACE FUNCTION sync_clerk_profile(
  p_user_id text,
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
  v_profile profiles;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
    OR p_user_id IS NULL OR length(trim(p_user_id)) = 0 THEN
    RAISE EXCEPTION 'service role and Clerk user id required';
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

  SELECT balance INTO v_balance FROM wallet WHERE user_id = p_user_id;
  UPDATE profiles
  SET wallet_balance = v_balance, updated_at = now()
  WHERE id = p_user_id
  RETURNING * INTO v_profile;

  RETURN to_jsonb(v_profile);
END;
$$;
REVOKE EXECUTE ON FUNCTION sync_clerk_profile(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION sync_clerk_profile(text, text, text) TO service_role;

ALTER TABLE profiles
  ALTER COLUMN wallet_balance TYPE numeric USING wallet_balance::numeric;

DROP FUNCTION IF EXISTS deposit_wallet_for_user(text, numeric, text, text);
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
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' OR p_user_id IS NULL THEN
    RAISE EXCEPTION 'service role and Clerk user id required';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > 100000
    OR p_payment_id IS NULL OR length(p_payment_id) = 0 THEN
    RAISE EXCEPTION 'invalid deposit';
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

  UPDATE resources SET status = 'running' WHERE user_id = p_user_id AND status = 'paused';
  INSERT INTO transactions (user_id, type, amount, description, balance_after, provider_payment_id)
  VALUES (p_user_id, 'deposit', p_amount, p_description, v_balance, p_payment_id);

  RETURN jsonb_build_object('balance', v_balance, 'auto_paused', false);
END;
$$;
REVOKE EXECUTE ON FUNCTION deposit_wallet_for_user(text, numeric, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION deposit_wallet_for_user(text, numeric, text, text, text, text) TO service_role;

CREATE TABLE IF NOT EXISTS usage_metering_cycles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  cycle_start timestamptz NOT NULL,
  amount numeric NOT NULL DEFAULT 0,
  resource_count integer NOT NULL DEFAULT 0,
  balance_after numeric NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, cycle_start)
);

ALTER TABLE usage_metering_cycles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON usage_metering_cycles FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON usage_metering_cycles TO service_role;
CREATE INDEX IF NOT EXISTS usage_metering_cycles_user_created_idx
  ON usage_metering_cycles(user_id, created_at DESC);

CREATE OR REPLACE FUNCTION run_hourly_metering(
  p_user_id text,
  p_cycle_start timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cycle_id uuid;
  v_amount numeric := 0;
  v_resource_count integer := 0;
  v_balance numeric := 0;
  v_resource record;
  v_usage jsonb;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
    OR p_user_id IS NULL OR length(trim(p_user_id)) = 0 THEN
    RAISE EXCEPTION 'service role and Clerk user id required';
  END IF;
  IF p_cycle_start IS NULL OR date_trunc('hour', p_cycle_start) <> p_cycle_start THEN
    RAISE EXCEPTION 'metering cycle must start on an hour boundary';
  END IF;

  INSERT INTO usage_metering_cycles (user_id, cycle_start)
  VALUES (p_user_id, p_cycle_start)
  ON CONFLICT (user_id, cycle_start) DO NOTHING
  RETURNING id INTO v_cycle_id;

  IF v_cycle_id IS NULL THEN
    SELECT amount, resource_count, balance_after
    INTO v_amount, v_resource_count, v_balance
    FROM usage_metering_cycles
    WHERE user_id = p_user_id AND cycle_start = p_cycle_start;
    RETURN jsonb_build_object(
      'amount', v_amount,
      'resource_count', v_resource_count,
      'balance', v_balance,
      'already_processed', true
    );
  END IF;

  PERFORM 1 FROM wallet WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'wallet unavailable';
  END IF;

  FOR v_resource IN
    SELECT id, name, kind, hourly_rate
    FROM resources
    WHERE user_id = p_user_id AND status = 'running' AND hourly_rate > 0
    ORDER BY id
    FOR UPDATE
  LOOP
    v_usage := record_wallet_usage(
      p_user_id,
      v_resource.hourly_rate,
      'Hourly metering · ' || v_resource.name,
      v_resource.kind,
      1,
      'hour',
      v_resource.id
    );
    v_amount := v_amount + v_resource.hourly_rate;
    v_resource_count := v_resource_count + 1;
    v_balance := (v_usage ->> 'balance')::numeric;
  END LOOP;

  IF v_resource_count = 0 THEN
    SELECT balance INTO v_balance FROM wallet WHERE user_id = p_user_id;
  END IF;

  UPDATE usage_metering_cycles
  SET amount = v_amount, resource_count = v_resource_count, balance_after = v_balance
  WHERE id = v_cycle_id;

  RETURN jsonb_build_object(
    'amount', v_amount,
    'resource_count', v_resource_count,
    'balance', v_balance,
    'already_processed', false
  );
END;
$$;
REVOKE EXECUTE ON FUNCTION run_hourly_metering(text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION run_hourly_metering(text, timestamptz) TO service_role;

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON profiles TO service_role;

ALTER TABLE console_audit_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON console_audit_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON console_audit_logs TO service_role;

ALTER TABLE wallet ENABLE ROW LEVEL SECURITY;
ALTER TABLE resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON wallet, resources, transactions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON wallet, resources, transactions TO service_role;