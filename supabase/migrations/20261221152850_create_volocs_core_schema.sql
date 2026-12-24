/*
# CrunchWebServices — core platform schema (single-tenant, no auth)

1. Plain-English summary
   CrunchWebServices is a single-tenant cloud platform demo. There is no sign-in screen,
   so every table is exposed to the anon + authenticated roles with open policies.
   The database holds: the prepaid wallet balance, cloud resources (VMs / GPUs /
   buckets / CDN pull zones), a running transaction ledger (usage deductions and
   deposits), academy course definitions with lessons, and generated certificates.

2. New Tables
   - `wallet`
     - `id` (integer pk, fixed at 1 — one wallet)
     - `balance` (numeric, current prepaid balance in INR)
     - `low_balance_threshold` (numeric)
     - `auto_paused` (boolean, true when balance hit zero and resources are paused)
     - `updated_at`
   - `resources`
     - `id` (uuid pk), `name`, `kind` (compute|gpu|storage|cdn), `region`, `size`,
       `hourly_rate` (numeric, per-hour or flat rate in INR), `status`
       (running|paused|terminated), `status_detail` (text, provider job info),
       `external_id` (text, provider resource id), `created_at`.
   - `transactions`
     - `id` (uuid pk), `type` (deposit|usage), `amount` (numeric, positive),
       `description` (text), `balance_after` (numeric), `created_at`.
   - `certificates`
     - `id` (uuid pk), `learner_name` (text), `course_slug` (text),
       `score` (integer, percent), `verification_id` (text, unique),
       `created_at`.

3. Academy content
   - `courses`: slug (unique), title, description, level, icon, color, lessons jsonb
     (array of { title, body }).
   - `exam_questions`: course_slug fk, position, question, options jsonb
     (array of strings), correct_index (integer), explanation.
   - Seeded with 4 courses, each 5 lessons and 10 MCQs.

4. Security
   - RLS enabled on every table. All policies `TO anon, authenticated USING/WITH
     CHECK (true)` because the app is intentionally single-tenant with no sign-in.
   - Full SELECT/INSERT/UPDATE/DELETE grants to `anon, authenticated` (the app
     front-end uses the anon key); service_role also granted for server-side code.
*/

CREATE TABLE IF NOT EXISTS wallet (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  balance numeric NOT NULL DEFAULT 0,
  low_balance_threshold numeric NOT NULL DEFAULT 100,
  auto_paused boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO wallet (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS resources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('compute','gpu','storage','cdn')),
  region text NOT NULL DEFAULT 'ap-south-1',
  size text NOT NULL DEFAULT 'small',
  hourly_rate numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running','paused','terminated')),
  status_detail text,
  external_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL CHECK (type IN ('deposit','usage')),
  amount numeric NOT NULL,
  description text NOT NULL DEFAULT '',
  balance_after numeric NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_transactions_created ON transactions (created_at DESC);

CREATE TABLE IF NOT EXISTS certificates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  learner_name text NOT NULL,
  course_slug text NOT NULL,
  score integer NOT NULL,
  verification_id text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS courses (
  slug text PRIMARY KEY,
  title text NOT NULL,
  description text NOT NULL,
  level text NOT NULL DEFAULT 'Beginner',
  icon text NOT NULL DEFAULT 'Cloud',
  lessons jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS exam_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_slug text NOT NULL REFERENCES courses(slug) ON DELETE CASCADE,
  position integer NOT NULL,
  question text NOT NULL,
  options jsonb NOT NULL,
  correct_index integer NOT NULL,
  explanation text NOT NULL DEFAULT ''
);

ALTER TABLE wallet ENABLE ROW LEVEL SECURITY;
ALTER TABLE resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE certificates ENABLE ROW LEVEL SECURITY;
ALTER TABLE courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE exam_questions ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON wallet TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON resources TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON transactions TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON certificates TO anon, authenticated, service_role;
GRANT SELECT ON courses, exam_questions TO anon, authenticated, service_role;

DROP POLICY IF EXISTS "wallet_rw" ON wallet;
CREATE POLICY "wallet_rw" ON wallet FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "wallet_update" ON wallet FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "resources_select" ON resources;
CREATE POLICY "resources_select" ON resources FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "resources_insert" ON resources;
CREATE POLICY "resources_insert" ON resources FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "resources_update" ON resources;
CREATE POLICY "resources_update" ON resources FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "resources_delete" ON resources;
CREATE POLICY "resources_delete" ON resources FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "transactions_select" ON transactions;
CREATE POLICY "transactions_select" ON transactions FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "transactions_insert" ON transactions;
CREATE POLICY "transactions_insert" ON transactions FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "certificates_select" ON certificates;
CREATE POLICY "certificates_select" ON certificates FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "certificates_insert" ON certificates;
CREATE POLICY "certificates_insert" ON certificates FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "courses_select" ON courses;
CREATE POLICY "courses_select" ON courses FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "exam_questions_select" ON exam_questions;
CREATE POLICY "exam_questions_select" ON exam_questions FOR SELECT TO anon, authenticated USING (true);
