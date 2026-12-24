CREATE SEQUENCE IF NOT EXISTS wallet_id_seq;
ALTER TABLE wallet ALTER COLUMN id DROP DEFAULT;
ALTER TABLE wallet DROP CONSTRAINT IF EXISTS wallet_id_check;
SELECT setval('wallet_id_seq', COALESCE((SELECT MAX(id) FROM wallet), 0) + 1, false);
ALTER TABLE wallet ALTER COLUMN id SET DEFAULT nextval('wallet_id_seq');
ALTER SEQUENCE wallet_id_seq OWNED BY wallet.id;

ALTER TABLE wallet ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE resources ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS provider_payment_id text;

CREATE UNIQUE INDEX IF NOT EXISTS wallet_user_id_key ON wallet(user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS resources_user_id_created_at_idx ON resources(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS transactions_user_id_created_at_idx ON transactions(user_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS transactions_provider_payment_id_key
  ON transactions(provider_payment_id) WHERE provider_payment_id IS NOT NULL;

CREATE OR REPLACE FUNCTION create_user_wallet()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO wallet (user_id) VALUES (NEW.id)
  ON CONFLICT (user_id) WHERE user_id IS NOT NULL DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS create_wallet_for_new_user ON auth.users;
CREATE TRIGGER create_wallet_for_new_user
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION create_user_wallet();
REVOKE EXECUTE ON FUNCTION create_user_wallet() FROM PUBLIC, anon, authenticated;

INSERT INTO wallet (user_id)
SELECT id FROM auth.users
ON CONFLICT (user_id) WHERE user_id IS NOT NULL DO NOTHING;

DROP POLICY IF EXISTS "wallet_rw" ON wallet;
DROP POLICY IF EXISTS "wallet_update" ON wallet;
CREATE POLICY wallet_select_own ON wallet
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "resources_select" ON resources;
DROP POLICY IF EXISTS "resources_insert" ON resources;
DROP POLICY IF EXISTS "resources_update" ON resources;
DROP POLICY IF EXISTS "resources_delete" ON resources;
CREATE POLICY resources_select_own ON resources
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "transactions_select" ON transactions;
DROP POLICY IF EXISTS "transactions_insert" ON transactions;
CREATE POLICY transactions_select_own ON transactions
  FOR SELECT TO authenticated USING (user_id = auth.uid());

REVOKE ALL ON wallet FROM anon;
REVOKE ALL ON resources FROM anon;
REVOKE ALL ON transactions FROM anon;
REVOKE INSERT, UPDATE, DELETE ON wallet FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON resources FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON transactions FROM authenticated;
GRANT SELECT ON wallet, resources, transactions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON wallet, resources, transactions TO service_role;

CREATE OR REPLACE FUNCTION deduct_wallet(p_amount numeric, p_description text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_balance numeric;
  v_paused boolean := false;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'authentication required';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > 100000 THEN
    RAISE EXCEPTION 'invalid amount';
  END IF;

  UPDATE wallet
  SET balance = balance - p_amount, updated_at = now()
  WHERE user_id = v_user_id
  RETURNING balance INTO v_balance;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'wallet unavailable';
  END IF;

  IF v_balance <= 0 THEN
    v_balance := 0;
    UPDATE wallet SET balance = 0, auto_paused = true WHERE user_id = v_user_id;
    UPDATE resources SET status = 'paused' WHERE user_id = v_user_id AND status = 'running';
    v_paused := true;
  ELSE
    SELECT auto_paused INTO v_paused FROM wallet WHERE user_id = v_user_id;
  END IF;

  INSERT INTO transactions (user_id, type, amount, description, balance_after)
  VALUES (v_user_id, 'usage', p_amount, p_description, v_balance);
  RETURN jsonb_build_object('balance', v_balance, 'auto_paused', v_paused);
END;
$$;

CREATE OR REPLACE FUNCTION deposit_wallet(p_amount numeric, p_description text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_balance numeric;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'authentication required';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > 100000 THEN
    RAISE EXCEPTION 'invalid amount';
  END IF;

  UPDATE wallet
  SET balance = balance + p_amount, auto_paused = false, updated_at = now()
  WHERE user_id = v_user_id
  RETURNING balance INTO v_balance;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'wallet unavailable';
  END IF;

  UPDATE resources SET status = 'running' WHERE user_id = v_user_id AND status = 'paused';
  INSERT INTO transactions (user_id, type, amount, description, balance_after)
  VALUES (v_user_id, 'deposit', p_amount, p_description, v_balance);
  RETURN jsonb_build_object('balance', v_balance, 'auto_paused', false);
END;
$$;

REVOKE EXECUTE ON FUNCTION deduct_wallet(numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION deduct_wallet(numeric, text) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION deposit_wallet(numeric, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION deposit_wallet(numeric, text) TO service_role;

CREATE OR REPLACE FUNCTION deposit_wallet_for_user(
  p_user_id uuid,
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
    RAISE EXCEPTION 'service role required';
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

REVOKE EXECUTE ON FUNCTION deposit_wallet_for_user(uuid, numeric, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION deposit_wallet_for_user(uuid, numeric, text, text) TO service_role;
