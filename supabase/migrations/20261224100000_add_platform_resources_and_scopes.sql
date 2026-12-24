ALTER TABLE resources DROP CONSTRAINT IF EXISTS resources_kind_check;
ALTER TABLE resources ADD CONSTRAINT resources_kind_check
  CHECK (kind IN ('compute', 'gpu', 'storage', 'cdn', 'database', 'cache', 'function', 'monitoring', 'iam', 'secret'));

ALTER TABLE console_api_keys
  ADD COLUMN IF NOT EXISTS scopes text[] NOT NULL DEFAULT ARRAY['*']::text[];
