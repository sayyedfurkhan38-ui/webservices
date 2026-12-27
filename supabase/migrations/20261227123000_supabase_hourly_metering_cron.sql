create schema if not exists private;
create table if not exists private.cws_scheduler_secrets (
  name text primary key,
  secret_value text not null,
  updated_at timestamptz not null default now()
);
revoke all on schema private from public, anon, authenticated;
revoke all on table private.cws_scheduler_secrets from public, anon, authenticated;
insert into private.cws_scheduler_secrets(name,secret_value)
values('vercel_cron_secret','cws_meter_cron_7Hk4Qp9vZ2mX8rN6sT5dL3aW1yB0fG9cE6uJ4iK8oR2xV5pS7nD3qM1zA9bC6')
on conflict(name) do update set secret_value=excluded.secret_value,updated_at=now();

create or replace function public.cws_trigger_hourly_metering()
returns bigint
language plpgsql
security definer
set search_path = public, private, net
as $$
declare v_secret text; v_request_id bigint;
begin
  select secret_value into v_secret from private.cws_scheduler_secrets where name='vercel_cron_secret';
  if v_secret is null or v_secret='' then raise exception 'Vercel cron secret missing'; end if;
  select net.http_get(
    'https://crunchwebservices.vercel.app/api/billing/meter',
    '{}'::jsonb,
    jsonb_build_object('Authorization','Bearer '||v_secret,'Content-Type','application/json'),
    15000
  ) into v_request_id;
  return v_request_id;
end;
$$;
revoke all on function public.cws_trigger_hourly_metering() from public, anon, authenticated;
grant execute on function public.cws_trigger_hourly_metering() to service_role;
select cron.unschedule(jobid) from cron.job where jobname='cws-wallet-meter-hourly';
select cron.schedule('cws-wallet-meter-hourly','0 * * * *','select public.cws_trigger_hourly_metering();');