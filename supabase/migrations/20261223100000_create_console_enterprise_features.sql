CREATE TABLE IF NOT EXISTS wallet_deposit_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  amount numeric(12, 2) NOT NULL CHECK (amount >= 100 AND amount <= 100000),
  payment_method text NOT NULL CHECK (payment_method IN ('upi', 'neft_rtgs')),
  utr text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (payment_method, utr)
);

ALTER TABLE resources DROP CONSTRAINT IF EXISTS resources_kind_check;
ALTER TABLE resources ADD CONSTRAINT resources_kind_check
  CHECK (kind IN ('compute', 'gpu', 'storage', 'cdn', 'database'));

CREATE INDEX IF NOT EXISTS wallet_deposit_requests_user_created_idx
  ON wallet_deposit_requests(user_id, created_at DESC);

ALTER TABLE wallet_deposit_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON wallet_deposit_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON wallet_deposit_requests TO service_role;

CREATE TABLE IF NOT EXISTS console_api_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  name text NOT NULL,
  key_prefix text NOT NULL,
  key_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

CREATE INDEX IF NOT EXISTS console_api_keys_user_created_idx
  ON console_api_keys(user_id, created_at DESC);

ALTER TABLE console_api_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON console_api_keys FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON console_api_keys TO service_role;

CREATE TABLE IF NOT EXISTS console_webhooks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  endpoint_url text NOT NULL,
  events text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS console_webhooks_user_created_idx
  ON console_webhooks(user_id, created_at DESC);

ALTER TABLE console_webhooks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON console_webhooks FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON console_webhooks TO service_role;

CREATE TABLE IF NOT EXISTS console_organization_profiles (
  user_id text PRIMARY KEY,
  organization_name text NOT NULL,
  legal_name text NOT NULL DEFAULT '',
  billing_address text NOT NULL DEFAULT '',
  country text NOT NULL DEFAULT 'IN',
  tax_id text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE console_organization_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON console_organization_profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON console_organization_profiles TO service_role;

CREATE TABLE IF NOT EXISTS console_ssh_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  key_type text NOT NULL,
  fingerprint text NOT NULL,
  public_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, fingerprint)
);

CREATE INDEX IF NOT EXISTS console_ssh_keys_user_created_idx
  ON console_ssh_keys(user_id, created_at DESC);

ALTER TABLE console_ssh_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON console_ssh_keys FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON console_ssh_keys TO service_role;

CREATE TABLE IF NOT EXISTS console_audit_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id text NOT NULL,
  event_type text NOT NULL,
  target_type text NOT NULL,
  target_id text,
  summary text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS console_audit_logs_user_created_idx
  ON console_audit_logs(user_id, created_at DESC);

ALTER TABLE console_audit_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON console_audit_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON console_audit_logs TO service_role;

CREATE OR REPLACE FUNCTION record_console_audit_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  row_data jsonb;
  actor_id text;
  object_id text;
  summary_text text;
BEGIN
  row_data := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
  actor_id := row_data ->> 'user_id';
  object_id := row_data ->> 'id';
  summary_text := COALESCE(
    row_data ->> 'name',
    row_data ->> 'organization_name',
    row_data ->> 'description',
    row_data ->> 'key_type',
    TG_TABLE_NAME
  );
  IF TG_TABLE_NAME = 'console_webhooks' THEN
    summary_text := 'Webhook endpoint';
  END IF;
  IF TG_TABLE_NAME = 'console_api_keys' AND TG_OP = 'UPDATE'
    AND (to_jsonb(NEW) - 'last_used_at') = (to_jsonb(OLD) - 'last_used_at') THEN
    RETURN NULL;
  END IF;
  IF TG_TABLE_NAME = 'wallet_deposit_requests' THEN
    summary_text := concat('Deposit request ', row_data ->> 'status', ' · ₹', row_data ->> 'amount');
  ELSIF TG_TABLE_NAME = 'transactions' THEN
    summary_text := concat(row_data ->> 'type', ' · ₹', row_data ->> 'amount', ' · ', row_data ->> 'description');
  END IF;

  IF actor_id IS NOT NULL THEN
    INSERT INTO console_audit_logs(user_id, event_type, target_type, target_id, summary)
    VALUES (actor_id, lower(TG_OP), TG_TABLE_NAME, object_id, summary_text);
  END IF;
  RETURN NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION record_console_audit_event() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'resources',
    'transactions',
    'wallet_deposit_requests',
    'console_api_keys',
    'console_webhooks',
    'console_organization_profiles',
    'console_ssh_keys'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS console_audit_event ON %I', table_name);
    EXECUTE format(
      'CREATE TRIGGER console_audit_event AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION record_console_audit_event()',
      table_name
    );
  END LOOP;
END;
$$;

UPDATE courses
SET lessons = jsonb_set(
  lessons,
  '{4,body}',
  to_jsonb(regexp_replace(
    lessons #>> '{4,body}',
    'infrastructure is defined in code \([^)]*\)',
    'cloud resources are managed through native CrunchWebServices APIs'
  ))
)
WHERE slug = 'cloud-fundamentals'
  AND lessons #>> '{4,body}' ~ 'infrastructure is defined in code';
