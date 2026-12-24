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
  v_description text;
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

  SELECT balance INTO v_balance
  FROM wallet
  WHERE user_id = p_user_id
  FOR UPDATE;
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
    UPDATE wallet
    SET balance = balance - v_resource.hourly_rate,
        auto_paused = balance - v_resource.hourly_rate <= 0,
        updated_at = now()
    WHERE user_id = p_user_id
    RETURNING balance INTO v_balance;

    v_description := 'Hourly metering · ' || v_resource.name;
    INSERT INTO transactions (user_id, type, amount, description, balance_after)
    VALUES (p_user_id, 'usage', v_resource.hourly_rate, v_description, v_balance);

    INSERT INTO usage_records (user_id, resource_id, service, quantity, unit, amount, description)
    VALUES (p_user_id, v_resource.id, v_resource.kind, 1, 'hour', v_resource.hourly_rate, v_description);

    v_amount := v_amount + v_resource.hourly_rate;
    v_resource_count := v_resource_count + 1;
  END LOOP;

  IF v_balance <= 0 THEN
    UPDATE wallet SET auto_paused = true, updated_at = now() WHERE user_id = p_user_id;
    UPDATE resources
    SET status = 'paused',
        status_detail = concat_ws(' · ', nullif(status_detail, ''), 'Automatically paused: wallet balance is non-positive')
    WHERE user_id = p_user_id AND status = 'running';
  END IF;

  UPDATE usage_metering_cycles
  SET amount = v_amount, resource_count = v_resource_count, balance_after = v_balance
  WHERE id = v_cycle_id;

  RETURN jsonb_build_object(
    'amount', v_amount,
    'resource_count', v_resource_count,
    'balance', v_balance,
    'auto_paused', v_balance <= 0,
    'already_processed', false
  );
END;
$$;
REVOKE EXECUTE ON FUNCTION run_hourly_metering(text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION run_hourly_metering(text, timestamptz) TO service_role;
