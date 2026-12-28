-- Forward migration: Control Plane jobs, webhook replay log, provider health history, and billing disputes.
-- Backward-compatible and safe to re-run (IF NOT EXISTS everywhere).

create table if not exists public.provisioning_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  resource_id text,
  provider text not null,
  operation text not null,
  status text not null check (status in ('queued', 'running', 'succeeded', 'failed')),
  attempts integer not null default 1 check (attempts >= 0),
  idempotency_key text unique,
  last_error text,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_provisioning_jobs_user_created
  on public.provisioning_jobs (user_id, created_at desc);

create index if not exists idx_provisioning_jobs_status
  on public.provisioning_jobs (status, updated_at desc);

create table if not exists public.webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  event_id text not null,
  event_type text not null,
  status text not null check (status in ('received', 'processed', 'ignored', 'failed')),
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  payload_summary jsonb not null default '{}'::jsonb,
  unique (provider, event_id)
);

create index if not exists idx_webhook_events_received
  on public.webhook_events (received_at desc);

create table if not exists public.provider_health_records (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  status text not null check (status in ('operational', 'degraded', 'unavailable', 'not_configured')),
  latency_ms integer check (latency_ms is null or latency_ms >= 0),
  detail text,
  checked_at timestamptz not null default now()
);

create index if not exists idx_provider_health_checked
  on public.provider_health_records (provider, checked_at desc);

create table if not exists public.billing_disputes (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  transaction_id text,
  amount numeric(14, 2) not null check (amount > 0),
  reason text not null,
  status text not null default 'open' check (status in ('open', 'under_review', 'resolved', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_billing_disputes_user_created
  on public.billing_disputes (user_id, created_at desc);

-- Lock down all new operational tables with RLS (accessible strictly via service_role on the server).
alter table public.provisioning_jobs enable row level security;
alter table public.webhook_events enable row level security;
alter table public.provider_health_records enable row level security;
alter table public.billing_disputes enable row level security;

revoke all on public.provisioning_jobs from anon, authenticated;
revoke all on public.webhook_events from anon, authenticated;
revoke all on public.provider_health_records from anon, authenticated;
revoke all on public.billing_disputes from anon, authenticated;

grant select, insert, update, delete on public.provisioning_jobs to service_role;
grant select, insert, update, delete on public.webhook_events to service_role;
grant select, insert, update, delete on public.provider_health_records to service_role;
grant select, insert, update, delete on public.billing_disputes to service_role;
