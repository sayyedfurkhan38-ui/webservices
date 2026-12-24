ALTER TABLE transactions
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'completed',
  ADD COLUMN IF NOT EXISTS deposit_request_id uuid REFERENCES wallet_deposit_requests(id) ON DELETE SET NULL;
ALTER TABLE transactions
  ADD CONSTRAINT transactions_status_check CHECK (status IN ('pending', 'completed', 'rejected'));
CREATE UNIQUE INDEX IF NOT EXISTS transactions_deposit_request_id_key
  ON transactions(deposit_request_id) WHERE deposit_request_id IS NOT NULL;

CREATE OR REPLACE VIEW cloud_resources WITH (security_invoker = true) AS
SELECT id, user_id, name, kind, region, size, hourly_rate, status, status_detail, external_id, created_at
FROM resources;

CREATE OR REPLACE VIEW wallet_transactions WITH (security_invoker = true) AS
SELECT id, user_id, type, amount, description, balance_after, provider_payment_id, created_at, status, deposit_request_id
FROM transactions;

GRANT SELECT, INSERT, UPDATE, DELETE ON cloud_resources, wallet_transactions TO service_role;

CREATE TABLE IF NOT EXISTS usage_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  resource_id uuid REFERENCES resources(id) ON DELETE SET NULL,
  service text NOT NULL,
  quantity numeric(16, 6) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL,
  amount numeric(12, 4) NOT NULL CHECK (amount > 0),
  description text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS usage_records_user_created_idx
  ON usage_records(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS usage_records_resource_created_idx
  ON usage_records(resource_id, created_at DESC);

ALTER TABLE usage_records ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON usage_records FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON usage_records TO service_role;

CREATE TABLE IF NOT EXISTS org_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL,
  user_id text NOT NULL,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'admin', 'developer', 'viewer')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, user_id)
);

CREATE INDEX IF NOT EXISTS org_members_user_idx ON org_members(user_id);

ALTER TABLE org_members ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON org_members FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON org_members TO service_role;

ALTER TABLE wallet_deposit_requests ALTER COLUMN utr DROP NOT NULL;
ALTER TABLE wallet_deposit_requests
  ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'INR',
  ADD COLUMN IF NOT EXISTS company_name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS billing_address text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS tax_id text NOT NULL DEFAULT '';
ALTER TABLE wallet_deposit_requests DROP CONSTRAINT IF EXISTS wallet_deposit_requests_payment_method_check;
ALTER TABLE wallet_deposit_requests
  ADD CONSTRAINT wallet_deposit_requests_payment_method_check
  CHECK (payment_method IN ('upi', 'neft_rtgs', 'wire_invoice'));
ALTER TABLE wallet_deposit_requests
  ADD CONSTRAINT wallet_deposit_requests_currency_check CHECK (currency IN ('INR', 'USD'));

CREATE OR REPLACE FUNCTION submit_wallet_deposit_request(
  p_user_id text,
  p_amount numeric,
  p_payment_method text,
  p_utr text,
  p_company_name text,
  p_billing_address text,
  p_tax_id text
)
RETURNS wallet_deposit_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_request wallet_deposit_requests;
  v_balance numeric;
  v_currency text;
  v_description text;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' OR p_user_id IS NULL THEN
    RAISE EXCEPTION 'service role and Clerk user id required';
  END IF;
  IF p_amount IS NULL OR p_amount < 100 OR p_amount > 100000 THEN
    RAISE EXCEPTION 'invalid deposit request amount';
  END IF;
  IF p_payment_method IS NULL OR p_payment_method NOT IN ('upi', 'neft_rtgs', 'wire_invoice') THEN
    RAISE EXCEPTION 'unsupported deposit method';
  END IF;
  IF p_payment_method = 'wire_invoice' AND COALESCE(length(trim(p_company_name)), 0) = 0 THEN
    RAISE EXCEPTION 'company name required for wire invoice';
  END IF;
  IF p_payment_method <> 'wire_invoice' AND COALESCE(length(trim(p_utr)), 0) NOT BETWEEN 8 AND 40 THEN
    RAISE EXCEPTION 'valid payment reference required';
  END IF;

  SELECT balance INTO v_balance FROM wallet WHERE user_id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'wallet unavailable';
  END IF;
  v_currency := CASE WHEN p_payment_method = 'wire_invoice' THEN 'USD' ELSE 'INR' END;
  INSERT INTO wallet_deposit_requests (
    user_id, amount, currency, payment_method, utr, company_name, billing_address, tax_id
  ) VALUES (
    p_user_id, p_amount, v_currency, p_payment_method, p_utr,
    COALESCE(trim(p_company_name), ''), COALESCE(trim(p_billing_address), ''), COALESCE(trim(p_tax_id), '')
  ) RETURNING * INTO v_request;

  v_description := CASE
    WHEN p_payment_method = 'wire_invoice' THEN 'Pending wire invoice request ' || v_request.id
    ELSE 'Pending ' || upper(p_payment_method) || ' transfer · ' || p_utr
  END;
  INSERT INTO transactions (user_id, type, amount, description, balance_after, status, deposit_request_id)
  VALUES (p_user_id, 'deposit', p_amount, v_description, v_balance, 'pending', v_request.id);
  RETURN v_request;
END;
$$;
REVOKE EXECUTE ON FUNCTION submit_wallet_deposit_request(text, numeric, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION submit_wallet_deposit_request(text, numeric, text, text, text, text, text) TO service_role;

CREATE OR REPLACE FUNCTION record_wallet_usage(
  p_user_id text,
  p_amount numeric,
  p_description text,
  p_service text,
  p_quantity numeric,
  p_unit text,
  p_resource_id uuid DEFAULT NULL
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

  INSERT INTO usage_records (user_id, resource_id, service, quantity, unit, amount, description)
  VALUES (p_user_id, p_resource_id, p_service, p_quantity, p_unit, p_amount, p_description);

  RETURN jsonb_build_object('balance', v_balance, 'auto_paused', v_paused);
END;
$$;
REVOKE EXECUTE ON FUNCTION record_wallet_usage(text, numeric, text, text, numeric, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION record_wallet_usage(text, numeric, text, text, numeric, text, uuid) TO service_role;

CREATE OR REPLACE FUNCTION deduct_wallet_for_user(
  p_user_id text,
  p_amount numeric,
  p_description text
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT record_wallet_usage(p_user_id, p_amount, p_description, 'other', 1, 'charge', NULL);
$$;
REVOKE EXECUTE ON FUNCTION deduct_wallet_for_user(text, numeric, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION deduct_wallet_for_user(text, numeric, text) TO service_role;
