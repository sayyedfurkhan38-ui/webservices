-- Razorpay GST ledger and customer withdrawal request queue.
create table if not exists public.wallet_tax_records (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  event_id text not null,
  payment_id text not null,
  order_id text not null,
  user_id text not null,
  gross_inr numeric(12,2) not null check (gross_inr >= 0),
  base_inr numeric(12,2) not null check (base_inr >= 0),
  gst_inr numeric(12,2) not null check (gst_inr >= 0),
  gst_rate numeric(5,4) not null default 0.18,
  status text not null default 'recorded',
  created_at timestamptz not null default now(),
  unique(provider,event_id),
  unique(provider,payment_id)
);
alter table public.wallet_tax_records enable row level security;
revoke all on public.wallet_tax_records from anon, authenticated;
grant all on public.wallet_tax_records to service_role;

create table if not exists public.payout_requests (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  amount_inr numeric(12,2) not null check (amount_inr >= 100),
  bank_account_holder text not null,
  bank_account_last4 text not null,
  bank_account_encrypted text not null,
  ifsc text not null,
  status text not null default 'pending' check (status in ('pending','approved','processing','paid','rejected')),
  admin_note text,
  provider_payout_id text,
  idempotency_key text not null,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  unique(user_id,idempotency_key)
);
alter table public.payout_requests enable row level security;
drop policy if exists payout_requests_own_select on public.payout_requests;
create policy payout_requests_own_select on public.payout_requests for select to authenticated using (user_id = auth.uid()::text);
drop policy if exists payout_requests_own_insert on public.payout_requests;
create policy payout_requests_own_insert on public.payout_requests for insert to authenticated with check (user_id = auth.uid()::text and status = 'pending');
revoke all on public.payout_requests from anon;
grant select,insert on public.payout_requests to authenticated;
grant all on public.payout_requests to service_role;
