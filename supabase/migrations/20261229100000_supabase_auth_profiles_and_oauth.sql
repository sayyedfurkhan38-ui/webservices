-- Forward migration: Supabase Auth profile tracking (OAuth provider, avatar, last sign-in)
-- and catch-up hourly metering RPC (so daily cron or manual triggers accurately bill missed hours).
-- Backward-compatible and idempotent: preserves all existing Clerk/customer rows and balances.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS auth_provider text NOT NULL DEFAULT 'email',
  ADD COLUMN IF NOT EXISTS avatar_url text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS last_sign_in_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles (lower(email));
CREATE INDEX IF NOT EXISTS idx_profiles_provider ON public.profiles (auth_provider);

-- Syncs any authenticated user (Supabase Auth UUID or legacy Clerk ID) into profiles + wallet.
CREATE OR REPLACE FUNCTION public.sync_auth_profile(
  p_user_id text,
  p_full_name text,
  p_email text,
  p_auth_provider text DEFAULT 'email',
  p_avatar_url text DEFAULT '',
  p_last_sign_in_at timestamptz DEFAULT now()
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' OR p_user_id IS NULL OR length(trim(p_user_id)) = 0 THEN
    RAISE EXCEPTION 'service role and user id required';
  END IF;

  INSERT INTO public.wallet (user_id)
  VALUES (p_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.profiles (id, full_name, email, auth_provider, avatar_url, last_sign_in_at, wallet_balance, updated_at)
  VALUES (
    p_user_id,
    COALESCE(NULLIF(trim(p_full_name), ''), 'CrunchWebServices Customer'),
    COALESCE(lower(trim(p_email)), ''),
    COALESCE(NULLIF(lower(trim(p_auth_provider)), ''), 'email'),
    COALESCE(trim(p_avatar_url), ''),
    COALESCE(p_last_sign_in_at, now()),
    COALESCE((SELECT balance FROM public.wallet WHERE user_id = p_user_id), 0),
    now()
  )
  ON CONFLICT (id) DO UPDATE SET
    full_name = COALESCE(NULLIF(trim(EXCLUDED.full_name), ''), public.profiles.full_name),
    email = COALESCE(NULLIF(lower(trim(EXCLUDED.email)), ''), public.profiles.email),
    auth_provider = COALESCE(NULLIF(lower(trim(EXCLUDED.auth_provider)), ''), public.profiles.auth_provider),
    avatar_url = COALESCE(NULLIF(trim(EXCLUDED.avatar_url), ''), public.profiles.avatar_url),
    last_sign_in_at = GREATEST(COALESCE(public.profiles.last_sign_in_at, EXCLUDED.last_sign_in_at), EXCLUDED.last_sign_in_at),
    wallet_balance = COALESCE((SELECT balance FROM public.wallet WHERE user_id = p_user_id), public.profiles.wallet_balance),
    updated_at = now();
END;
$$;

REVOKE EXECUTE ON FUNCTION public.sync_auth_profile(text, text, text, text, text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_auth_profile(text, text, text, text, text, timestamptz) TO service_role;

-- Catches up ALL missed hourly metering cycles for a user up to p_max_hours (default 72h).
-- Idempotent via usage_metering_cycles(user_id, cycle_start) unique index — never double-charges.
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

  SELECT date_trunc('hour', min(created_at)) INTO v_earliest_resource
  FROM public.resources
  WHERE user_id = p_user_id AND status = 'running' AND hourly_rate > 0;

  IF v_earliest_resource IS NULL AND v_last_cycle IS NULL THEN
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

  -- Always include current hour boundary if not yet metered.
  IF v_start_hour > v_now_hour THEN
    v_start_hour := v_now_hour;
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
