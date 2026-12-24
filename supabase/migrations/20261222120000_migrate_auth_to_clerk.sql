DROP TRIGGER IF EXISTS create_wallet_for_new_user ON auth.users;
DROP FUNCTION IF EXISTS create_user_wallet();

ALTER TABLE wallet DROP CONSTRAINT IF EXISTS wallet_user_id_fkey;
ALTER TABLE resources DROP CONSTRAINT IF EXISTS resources_user_id_fkey;
ALTER TABLE transactions DROP CONSTRAINT IF EXISTS transactions_user_id_fkey;

DROP POLICY IF EXISTS wallet_select_own ON wallet;
DROP POLICY IF EXISTS resources_select_own ON resources;
DROP POLICY IF EXISTS transactions_select_own ON transactions;
DROP POLICY IF EXISTS wallet_rw ON wallet;
DROP POLICY IF EXISTS wallet_update ON wallet;
DROP POLICY IF EXISTS resources_select ON resources;
DROP POLICY IF EXISTS resources_insert ON resources;
DROP POLICY IF EXISTS resources_update ON resources;
DROP POLICY IF EXISTS resources_delete ON resources;
DROP POLICY IF EXISTS transactions_select ON transactions;
DROP POLICY IF EXISTS transactions_insert ON transactions;

ALTER TABLE wallet ALTER COLUMN user_id TYPE text USING user_id::text;
ALTER TABLE resources ALTER COLUMN user_id TYPE text USING user_id::text;
ALTER TABLE transactions ALTER COLUMN user_id TYPE text USING user_id::text;

DROP INDEX IF EXISTS wallet_user_id_key;
CREATE UNIQUE INDEX wallet_user_id_key ON wallet(user_id);
GRANT USAGE, SELECT ON SEQUENCE wallet_id_seq TO service_role;

CREATE TABLE IF NOT EXISTS profiles (
  id text PRIMARY KEY,
  full_name text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  wallet_balance numeric(12, 2) NOT NULL DEFAULT 0.00,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON profiles TO service_role;

REVOKE ALL ON wallet, resources, transactions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON wallet, resources, transactions TO service_role;

CREATE OR REPLACE FUNCTION sync_profile_wallet_balance()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.user_id IS NOT NULL THEN
    UPDATE profiles
    SET wallet_balance = NEW.balance, updated_at = now()
    WHERE id = NEW.user_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sync_profile_wallet_balance_trigger ON wallet;
CREATE TRIGGER sync_profile_wallet_balance_trigger
  AFTER INSERT OR UPDATE ON wallet
  FOR EACH ROW EXECUTE FUNCTION sync_profile_wallet_balance();
REVOKE EXECUTE ON FUNCTION sync_profile_wallet_balance() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION ensure_clerk_wallet(p_user_id text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' OR p_user_id IS NULL OR length(p_user_id) = 0 THEN
    RAISE EXCEPTION 'service role and Clerk user id required';
  END IF;

  INSERT INTO wallet (user_id)
  VALUES (p_user_id)
  ON CONFLICT (user_id) DO NOTHING;
END;
$$;
REVOKE EXECUTE ON FUNCTION ensure_clerk_wallet(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION ensure_clerk_wallet(text) TO service_role;

DROP FUNCTION IF EXISTS deduct_wallet(numeric, text);
DROP FUNCTION IF EXISTS deposit_wallet(numeric, text);
DROP FUNCTION IF EXISTS deposit_wallet_for_user(uuid, numeric, text, text);

CREATE OR REPLACE FUNCTION deduct_wallet_for_user(
  p_user_id text,
  p_amount numeric,
  p_description text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_balance numeric;
  v_paused boolean := false;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' OR p_user_id IS NULL THEN
    RAISE EXCEPTION 'service role and Clerk user id required';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > 100000 THEN
    RAISE EXCEPTION 'invalid amount';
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

  INSERT INTO transactions (user_id, type, amount, description, balance_after)
  VALUES (p_user_id, 'usage', p_amount, p_description, v_balance);
  RETURN jsonb_build_object('balance', v_balance, 'auto_paused', v_paused);
END;
$$;
REVOKE EXECUTE ON FUNCTION deduct_wallet_for_user(text, numeric, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION deduct_wallet_for_user(text, numeric, text) TO service_role;

CREATE OR REPLACE FUNCTION deposit_wallet_for_user(
  p_user_id text,
  p_amount numeric,
  p_description text,
  p_payment_id text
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
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > 100000 OR p_payment_id IS NULL OR length(p_payment_id) = 0 THEN
    RAISE EXCEPTION 'invalid deposit';
  END IF;

  UPDATE wallet
  SET balance = balance + p_amount, auto_paused = false, updated_at = now()
  WHERE user_id = p_user_id
  RETURNING balance INTO v_balance;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'wallet unavailable';
  END IF;

  UPDATE resources SET status = 'running' WHERE user_id = p_user_id AND status = 'paused';
  INSERT INTO transactions (user_id, type, amount, description, balance_after, provider_payment_id)
  VALUES (p_user_id, 'deposit', p_amount, p_description, v_balance, p_payment_id);
  RETURN jsonb_build_object('balance', v_balance, 'auto_paused', false);
END;
$$;
REVOKE EXECUTE ON FUNCTION deposit_wallet_for_user(text, numeric, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION deposit_wallet_for_user(text, numeric, text, text) TO service_role;
