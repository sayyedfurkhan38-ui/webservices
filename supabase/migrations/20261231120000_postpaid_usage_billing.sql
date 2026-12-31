-- Crunch postpaid usage billing foundation.
-- Usage is accrued to a customer billing account; no prepaid wallet balance is debited.
CREATE TABLE IF NOT EXISTS billing_accounts (
  user_id text PRIMARY KEY,
  credit_limit numeric(14,2) NOT NULL DEFAULT 1000 CHECK (credit_limit >= 0),
  outstanding numeric(14,2) NOT NULL DEFAULT 0 CHECK (outstanding >= 0),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','on_hold','suspended')),
  billing_cycle_day smallint NOT NULL DEFAULT 1 CHECK (billing_cycle_day BETWEEN 1 AND 28),
  currency text NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS billing_usage_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  resource_id uuid,
  cycle_start timestamptz NOT NULL,
  service text NOT NULL,
  resource_name text NOT NULL,
  quantity numeric(16,6) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL,
  unit_rate numeric(14,6) NOT NULL CHECK (unit_rate >= 0),
  amount numeric(14,4) NOT NULL CHECK (amount >= 0),
  idempotency_key text NOT NULL,
  status text NOT NULL DEFAULT 'accrued' CHECK (status IN ('accrued','invoiced','void')),
  invoice_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS billing_usage_ledger_user_period_idx
  ON billing_usage_ledger(user_id, cycle_start DESC);
CREATE INDEX IF NOT EXISTS billing_usage_ledger_invoice_idx
  ON billing_usage_ledger(invoice_id) WHERE invoice_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS postpaid_metering_cycles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  cycle_start timestamptz NOT NULL,
  amount numeric(14,4) NOT NULL DEFAULT 0,
  resource_count integer NOT NULL DEFAULT 0,
  outstanding_after numeric(14,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, cycle_start)
);

ALTER TABLE invoices ADD COLUMN IF NOT EXISTS payment_status text NOT NULL DEFAULT 'unpaid';
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS due_at timestamptz;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS razorpay_order_id text;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS razorpay_payment_id text;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS paid_at timestamptz;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS payment_attempts integer NOT NULL DEFAULT 0;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'invoices'::regclass AND conname = 'invoices_payment_status_check'
  ) THEN
    ALTER TABLE invoices ADD CONSTRAINT invoices_payment_status_check
      CHECK (payment_status IN ('unpaid','pending','paid','failed','overdue'));
  END IF;
END $$;

ALTER TABLE billing_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing_usage_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE postpaid_metering_cycles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON billing_accounts, billing_usage_ledger, postpaid_metering_cycles FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON billing_accounts, billing_usage_ledger, postpaid_metering_cycles TO service_role;
GRANT SELECT, UPDATE ON invoices TO service_role;

CREATE OR REPLACE FUNCTION run_postpaid_hourly_metering(p_user_id text, p_cycle_start timestamptz)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cycle_id uuid;
  v_resource record;
  v_amount numeric := 0;
  v_count integer := 0;
  v_outstanding numeric := 0;
  v_limit numeric := 0;
  v_status text;
  v_charge numeric;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' OR p_user_id IS NULL OR length(trim(p_user_id)) = 0 THEN
    RAISE EXCEPTION 'service role and user id required';
  END IF;
  IF p_cycle_start IS NULL OR date_trunc('hour', p_cycle_start) <> p_cycle_start THEN
    RAISE EXCEPTION 'cycle must start on an hour boundary';
  END IF;

  INSERT INTO billing_accounts(user_id) VALUES (p_user_id)
  ON CONFLICT(user_id) DO NOTHING;

  SELECT outstanding, credit_limit, status INTO v_outstanding, v_limit, v_status
  FROM billing_accounts WHERE user_id = p_user_id FOR UPDATE;

  INSERT INTO postpaid_metering_cycles(user_id, cycle_start)
  VALUES(p_user_id, p_cycle_start)
  ON CONFLICT(user_id, cycle_start) DO NOTHING
  RETURNING id INTO v_cycle_id;

  IF v_cycle_id IS NULL THEN
    SELECT amount, resource_count, outstanding_after INTO v_amount, v_count, v_outstanding
    FROM postpaid_metering_cycles WHERE user_id = p_user_id AND cycle_start = p_cycle_start;
    RETURN jsonb_build_object('amount',v_amount,'resource_count',v_count,'outstanding',v_outstanding,'already_processed',true);
  END IF;

  IF v_status <> 'active' OR v_outstanding >= v_limit THEN
    UPDATE postpaid_metering_cycles SET outstanding_after = v_outstanding WHERE id = v_cycle_id;
    RETURN jsonb_build_object('amount',0,'resource_count',0,'outstanding',v_outstanding,'account_status',v_status,'credit_limit_reached',true);
  END IF;

  FOR v_resource IN
    SELECT id, name, kind, hourly_rate
    FROM resources
    WHERE user_id = p_user_id AND status = 'running' AND hourly_rate > 0
      AND external_id IS NOT NULL AND external_id NOT LIKE 'cws-%'
      AND COALESCE(status_detail,'') NOT ILIKE '%sandbox%'
      AND COALESCE(status_detail,'') NOT ILIKE '%test-launch%'
    ORDER BY id
  LOOP
    v_charge := round(v_resource.hourly_rate::numeric, 4);
    INSERT INTO billing_usage_ledger(
      user_id, resource_id, cycle_start, service, resource_name,
      quantity, unit, unit_rate, amount, idempotency_key
    ) VALUES (
      p_user_id, v_resource.id, p_cycle_start, v_resource.kind, v_resource.name,
      1, 'hour', v_charge, v_charge,
      'hour:' || p_cycle_start::text || ':' || v_resource.id::text
    ) ON CONFLICT(user_id,idempotency_key) DO NOTHING;

    IF FOUND THEN
      v_amount := v_amount + v_charge;
      v_count := v_count + 1;
    END IF;
  END LOOP;

  UPDATE billing_accounts
  SET outstanding = outstanding + v_amount, updated_at = now()
  WHERE user_id = p_user_id
  RETURNING outstanding INTO v_outstanding;

  IF v_outstanding >= v_limit THEN
    UPDATE billing_accounts SET status = 'on_hold', updated_at = now() WHERE user_id = p_user_id;
  END IF;

  UPDATE postpaid_metering_cycles
  SET amount = v_amount, resource_count = v_count, outstanding_after = v_outstanding
  WHERE id = v_cycle_id;

  RETURN jsonb_build_object(
    'amount',v_amount,'resource_count',v_count,'outstanding',v_outstanding,
    'credit_limit',v_limit,'credit_limit_reached',v_outstanding >= v_limit,'already_processed',false
  );
END;
$$;
REVOKE EXECUTE ON FUNCTION run_postpaid_hourly_metering(text,timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION run_postpaid_hourly_metering(text,timestamptz) TO service_role;

CREATE OR REPLACE FUNCTION settle_postpaid_invoice(p_user_id text, p_invoice_id uuid, p_payment_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_invoice invoices%ROWTYPE; v_outstanding numeric;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN RAISE EXCEPTION 'service role required'; END IF;
  SELECT * INTO v_invoice FROM invoices WHERE id=p_invoice_id AND user_id=p_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'invoice not found'; END IF;
  IF v_invoice.payment_status = 'paid' THEN
    SELECT outstanding INTO v_outstanding FROM billing_accounts WHERE user_id=p_user_id;
    RETURN jsonb_build_object('already_paid',true,'outstanding',COALESCE(v_outstanding,0));
  END IF;
  UPDATE invoices SET payment_status='paid', razorpay_payment_id=p_payment_id, paid_at=now()
    WHERE id=p_invoice_id;
  UPDATE billing_usage_ledger SET status='invoiced', invoice_id=p_invoice_id
    WHERE user_id=p_user_id AND cycle_start >= v_invoice.period_start
      AND cycle_start < v_invoice.period_end AND status='accrued';
  UPDATE billing_accounts SET outstanding=GREATEST(0,outstanding-v_invoice.total),
    status=CASE WHEN GREATEST(0,outstanding-v_invoice.total) < credit_limit THEN 'active' ELSE status END,
    updated_at=now() WHERE user_id=p_user_id RETURNING outstanding INTO v_outstanding;
  RETURN jsonb_build_object('already_paid',false,'outstanding',COALESCE(v_outstanding,0));
END;
$$;
REVOKE EXECUTE ON FUNCTION settle_postpaid_invoice(text,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION settle_postpaid_invoice(text,uuid,text) TO service_role;
