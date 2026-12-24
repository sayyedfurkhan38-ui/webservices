/*
# Wallet ledger functions (atomic deduct + deposit with auto-pause/resume)

1. Plain-English summary
   Adds two SECURITY DEFINER functions the frontend calls as RPC:
   - `deduct_wallet(amount, description)`: atomically subtracts a usage amount
     from the single wallet row, writes a 'usage' transaction, and when the
     balance hits zero sets auto_paused = true and pauses all running resources.
   - `deposit_wallet(amount, description)`: adds funds, writes a 'deposit'
     transaction, clears auto_paused and resumes paused resources.
   Atomicity matters: the balance read-modify-write and the ledger insert must
   happen together or concurrent usage ticks could corrupt the balance.

2. Security
   - Functions are intentionally public RPCs for this single-tenant no-auth app
     (anon + authenticated call them directly); they operate only on the fixed
     wallet row (id = 1) and take no user identifiers.
   - Amounts are validated: must be > 0 and finite.
   - EXECUTE granted to anon, authenticated; revoked from PUBLIC to keep it explicit.
*/

CREATE OR REPLACE FUNCTION deduct_wallet(p_amount numeric, p_description text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_balance numeric;
  v_paused boolean := false;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > 100000 THEN
    RAISE EXCEPTION 'invalid amount';
  END IF;

  UPDATE wallet
  SET balance = balance - p_amount, updated_at = now()
  WHERE id = 1
  RETURNING balance INTO v_balance;

  IF v_balance <= 0 THEN
    v_balance := 0;
    UPDATE wallet SET balance = 0, auto_paused = true WHERE id = 1;
    UPDATE resources SET status = 'paused' WHERE status = 'running';
    v_paused := true;
  ELSE
    SELECT auto_paused INTO v_paused FROM wallet WHERE id = 1;
  END IF;

  INSERT INTO transactions (type, amount, description, balance_after)
  VALUES ('usage', p_amount, p_description, v_balance);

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
  v_balance numeric;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > 100000 THEN
    RAISE EXCEPTION 'invalid amount';
  END IF;

  UPDATE wallet
  SET balance = balance + p_amount, auto_paused = false, updated_at = now()
  WHERE id = 1
  RETURNING balance INTO v_balance;

  UPDATE resources SET status = 'running' WHERE status = 'paused';

  INSERT INTO transactions (type, amount, description, balance_after)
  VALUES ('deposit', p_amount, p_description, v_balance);

  RETURN jsonb_build_object('balance', v_balance, 'auto_paused', false);
END;
$$;

REVOKE EXECUTE ON FUNCTION deduct_wallet(numeric, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION deduct_wallet(numeric, text) TO anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION deposit_wallet(numeric, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION deposit_wallet(numeric, text) TO anon, authenticated, service_role;
