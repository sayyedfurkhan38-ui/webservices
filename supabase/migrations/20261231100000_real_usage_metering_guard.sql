-- Forward migration: Prevent automatic wallet deductions for unused, placeholder,
-- sandbox, or unprovisioned resources. Only genuinely provisioned provider resources
-- with a verified external_id are metered.
-- Backward-compatible and idempotent.

CREATE OR REPLACE FUNCTION public.run_hourly_metering(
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
    RAISE EXCEPTION 'service role and user id required';
  END IF;
  IF p_cycle_start IS NULL OR date_trunc('hour', p_cycle_start) <> p_cycle_start THEN
    RAISE EXCEPTION 'metering cycle must start on an hour boundary';
  END IF;

  INSERT INTO public.usage_metering_cycles (user_id, cycle_start)
  VALUES (p_user_id, p_cycle_start)
  ON CONFLICT (user_id, cycle_start) DO NOTHING
  RETURNING id INTO v_cycle_id;

  IF v_cycle_id IS NULL THEN
    SELECT amount, resource_count, balance_after
    INTO v_amount, v_resource_count, v_balance
    FROM public.usage_metering_cycles
    WHERE user_id = p_user_id AND cycle_start = p_cycle_start;
    RETURN jsonb_build_object(
      'amount', v_amount,
      'resource_count', v_resource_count,
      'balance', v_balance,
      'already_processed', true
    );
  END IF;

  SELECT balance INTO v_balance
  FROM public.wallet
  WHERE user_id = p_user_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'wallet unavailable';
  END IF;

  -- Strictly bill ONLY genuinely provisioned provider resources (non-empty external_id,
  -- not synthetic cws-* IDs, and not sandbox/test-launch records).
  FOR v_resource IN
    SELECT id, name, kind, hourly_rate
    FROM public.resources
    WHERE user_id = p_user_id
      AND status = 'running'
      AND hourly_rate > 0
      AND external_id IS NOT NULL
      AND length(trim(external_id)) > 0
      AND external_id NOT LIKE 'cws-%'
      AND COALESCE(lower(status_detail), '') NOT LIKE '%sandbox%'
      AND COALESCE(lower(status_detail), '') NOT LIKE '%test-launch%'
    ORDER BY id
    FOR UPDATE
  LOOP
    UPDATE public.wallet
    SET balance = balance - v_resource.hourly_rate,
        auto_paused = balance - v_resource.hourly_rate <= 0,
        updated_at = now()
    WHERE user_id = p_user_id
    RETURNING balance INTO v_balance;

    v_description := 'Hourly metering · ' || v_resource.name;
    INSERT INTO public.transactions (user_id, type, amount, description, balance_after)
    VALUES (p_user_id, 'usage', v_resource.hourly_rate, v_description, v_balance);

    INSERT INTO public.usage_records (user_id, resource_id, service, quantity, unit, amount, description)
    VALUES (p_user_id, v_resource.id, v_resource.kind, 1, 'hour', v_resource.hourly_rate, v_description);

    v_amount := v_amount + v_resource.hourly_rate;
    v_resource_count := v_resource_count + 1;
  END LOOP;

  IF v_balance <= 0 THEN
    UPDATE public.wallet SET auto_paused = true, updated_at = now() WHERE user_id = p_user_id;
    UPDATE public.resources
    SET status = 'paused',
        status_detail = concat_ws(' · ', nullif(status_detail, ''), 'Automatically paused: wallet balance is non-positive')
    WHERE user_id = p_user_id
      AND status = 'running'
      AND external_id IS NOT NULL
      AND length(trim(external_id)) > 0
      AND external_id NOT LIKE 'cws-%';
  END IF;

  UPDATE public.usage_metering_cycles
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

REVOKE EXECUTE ON FUNCTION public.run_hourly_metering(text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.run_hourly_metering(text, timestamptz) TO service_role;

CREATE OR REPLACE FUNCTION public.run_catchup_metering(
  p_user_id text,
  p_max_hours integer DEFAULT 72
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now_hour timestamptz := date_trunc('hour', now());
  v_last_cycle timestamptz;
  v_earliest_resource timestamptz;
  v_start_hour timestamptz;
  v_cursor timestamptz;
  v_max integer := LEAST(GREATEST(COALESCE(p_max_hours, 72), 1), 168);
  v_cycles_run integer := 0;
  v_total_amount numeric := 0;
  v_last_balance numeric := 0;
  v_cycle_res jsonb;
  v_auto_paused boolean := false;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' OR p_user_id IS NULL OR length(trim(p_user_id)) = 0 THEN
    RAISE EXCEPTION 'service role and user id required';
  END IF;

  SELECT max(cycle_start) INTO v_last_cycle
  FROM public.usage_metering_cycles
  WHERE user_id = p_user_id;

  -- Only consider genuinely provisioned provider resources.
  SELECT date_trunc('hour', min(created_at)) INTO v_earliest_resource
  FROM public.resources
  WHERE user_id = p_user_id
    AND status = 'running'
    AND hourly_rate > 0
    AND external_id IS NOT NULL
    AND length(trim(external_id)) > 0
    AND external_id NOT LIKE 'cws-%'
    AND COALESCE(lower(status_detail), '') NOT LIKE '%sandbox%'
    AND COALESCE(lower(status_detail), '') NOT LIKE '%test-launch%';

  IF v_earliest_resource IS NULL THEN
    SELECT balance, auto_paused INTO v_last_balance, v_auto_paused
    FROM public.wallet WHERE user_id = p_user_id;
    RETURN jsonb_build_object(
      'cycles_run', 0,
      'amount', 0,
      'balance', COALESCE(v_last_balance, 0),
      'auto_paused', COALESCE(v_auto_paused, false),
      'last_cycle', v_now_hour
    );
  END IF;

  IF v_last_cycle IS NOT NULL THEN
    v_start_hour := v_last_cycle + interval '1 hour';
  ELSE
    v_start_hour := GREATEST(v_earliest_resource, v_now_hour - make_interval(hours => v_max - 1));
  END IF;

  IF v_start_hour < v_now_hour - make_interval(hours => v_max - 1) THEN
    v_start_hour := v_now_hour - make_interval(hours => v_max - 1);
  END IF;

  IF v_start_hour > v_now_hour THEN
    SELECT balance, auto_paused INTO v_last_balance, v_auto_paused
    FROM public.wallet WHERE user_id = p_user_id;
    RETURN jsonb_build_object(
      'cycles_run', 0,
      'amount', 0,
      'balance', COALESCE(v_last_balance, 0),
      'auto_paused', COALESCE(v_auto_paused, false),
      'last_cycle', v_now_hour
    );
  END IF;

  v_cursor := v_start_hour;
  WHILE v_cursor <= v_now_hour AND v_cycles_run < v_max LOOP
    v_cycle_res := public.run_hourly_metering(p_user_id, v_cursor);
    v_last_balance := COALESCE((v_cycle_res->>'balance')::numeric, v_last_balance);
    v_auto_paused := COALESCE((v_cycle_res->>'auto_paused')::boolean, v_last_balance <= 0);
    IF NOT COALESCE((v_cycle_res->>'already_processed')::boolean, false) THEN
      v_total_amount := v_total_amount + COALESCE((v_cycle_res->>'amount')::numeric, 0);
      v_cycles_run := v_cycles_run + 1;
    END IF;
    EXIT WHEN v_auto_paused;
    v_cursor := v_cursor + interval '1 hour';
  END LOOP;

  RETURN jsonb_build_object(
    'cycles_run', v_cycles_run,
    'amount', v_total_amount,
    'balance', v_last_balance,
    'auto_paused', v_auto_paused,
    'last_cycle', v_now_hour
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.run_catchup_metering(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.run_catchup_metering(text, integer) TO service_role;
