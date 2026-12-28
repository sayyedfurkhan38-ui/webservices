-- Forward migration: Enterprise Control Plane tables (projects, resource lifecycle state events, budget alerts, support tickets, notifications, service quotas).
-- Backward-compatible and idempotent (IF NOT EXISTS everywhere).

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  name text not null check (char_length(name) between 2 and 80),
  slug text not null check (char_length(slug) between 2 and 80),
  environment text not null default 'production' check (environment in ('production', 'staging', 'development')),
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, slug)
);

create index if not exists idx_projects_user_created on public.projects (user_id, created_at desc);

create table if not exists public.resource_state_events (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  resource_id text not null,
  provider text not null,
  from_state text,
  to_state text not null check (to_state in ('requested', 'validated', 'queued', 'provisioning', 'active', 'updating', 'suspended', 'failed', 'deleting', 'deleted')),
  reason text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_resource_state_events_resource on public.resource_state_events (user_id, resource_id, created_at desc);

create table if not exists public.budget_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  name text not null check (char_length(name) between 2 and 80),
  monthly_limit_inr numeric(14, 2) not null check (monthly_limit_inr >= 10),
  threshold_percent integer not null default 80 check (threshold_percent between 10 and 100),
  notify_email text,
  enabled boolean not null default true,
  last_triggered_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_budget_alerts_user on public.budget_alerts (user_id, created_at desc);

create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  subject text not null check (char_length(subject) between 4 and 140),
  category text not null default 'general' check (category in ('general', 'billing', 'provisioning', 'security', 'outage')),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  description text not null check (char_length(description) between 10 and 4000),
  status text not null default 'open' check (status in ('open', 'in_progress', 'waiting_customer', 'resolved', 'closed')),
  resource_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_support_tickets_user on public.support_tickets (user_id, created_at desc);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  category text not null check (category in ('billing', 'provisioning', 'security', 'system', 'support')),
  severity text not null default 'info' check (severity in ('info', 'warning', 'error')),
  title text not null,
  body text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_user on public.notifications (user_id, created_at desc);

create table if not exists public.service_quotas (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  resource_kind text not null,
  max_count integer not null check (max_count >= 0),
  updated_at timestamptz not null default now(),
  unique (user_id, resource_kind)
);

-- Strict RLS: accessible strictly via server-side service_role.
alter table public.projects enable row level security;
alter table public.resource_state_events enable row level security;
alter table public.budget_alerts enable row level security;
alter table public.support_tickets enable row level security;
alter table public.notifications enable row level security;
alter table public.service_quotas enable row level security;

revoke all on public.projects from anon, authenticated;
revoke all on public.resource_state_events from anon, authenticated;
revoke all on public.budget_alerts from anon, authenticated;
revoke all on public.support_tickets from anon, authenticated;
revoke all on public.notifications from anon, authenticated;
revoke all on public.service_quotas from anon, authenticated;

grant select, insert, update, delete on public.projects to service_role;
grant select, insert, update, delete on public.resource_state_events to service_role;
grant select, insert, update, delete on public.budget_alerts to service_role;
grant select, insert, update, delete on public.support_tickets to service_role;
grant select, insert, update, delete on public.notifications to service_role;
grant select, insert, update, delete on public.service_quotas to service_role;
