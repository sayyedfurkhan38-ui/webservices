-- Prepaid wallet: atomic top-up + all-or-nothing hourly resource charge.
-- A service is not billed for an hour unless the wallet can cover its full hourly rate.
create or replace function public.deposit_wallet_for_user(
  p_user_id text,
  p_amount numeric,
  p_description text default 'Wallet Deposit',
  p_payment_id text default '',
  p_full_name text default '',
  p_email text default ''
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_new numeric(14,2);
  v_existing numeric(14,2);
begin
  if p_amount is null or p_amount <= 0 then raise exception 'Deposit amount must be positive'; end if;
  if p_payment_id is null or p_payment_id = '' then raise exception 'Payment reference required'; end if;
  perform pg_advisory_xact_lock(hashtext(p_user_id));
  select balance_after into v_existing from public.transactions
    where user_id=p_user_id and reference_id=p_payment_id and status='completed'
    limit 1;
  if found then
    select wallet_balance into v_new from public.profiles where id=p_user_id;
    return jsonb_build_object('balance',coalesce(v_new,v_existing),'duplicate',true);
  end if;
  insert into public.profiles(id,email,full_name,wallet_balance,updated_at)
  values(p_user_id,coalesce(p_email,''),coalesce(p_full_name,''),0,now())
  on conflict(id) do nothing;
  update public.profiles set wallet_balance=coalesce(wallet_balance,0)+p_amount,
    email=case when coalesce(p_email,'')='' then email else p_email end,
    full_name=case when coalesce(p_full_name,'')='' then full_name else p_full_name end,
    updated_at=now()
  where id=p_user_id returning wallet_balance into v_new;
  insert into public.wallet(user_id,balance,auto_paused,updated_at)
  values(p_user_id,v_new,false,now())
  on conflict(user_id) do update set balance=excluded.balance,auto_paused=false,updated_at=now();
  insert into public.transactions(id,user_id,type,description,amount,balance_after,reference_id,status)
  values(gen_random_uuid()::text,p_user_id,'deposit',p_description,p_amount,v_new,p_payment_id,'completed');
  return jsonb_build_object('balance',v_new,'duplicate',false);
end;
$$;

create or replace function public.run_hourly_metering(
  p_user_id text,
  p_cycle_start timestamptz
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cycle text;
  v_total numeric(14,2) := 0;
  v_balance numeric(14,2) := 0;
  v_count integer := 0;
  v_next_cost numeric(14,2) := 0;
  r record;
begin
  perform pg_advisory_xact_lock(hashtext(p_user_id));
  insert into usage_metering_cycles(user_id,cycle_start)
    values(p_user_id,p_cycle_start)
    on conflict(user_id,cycle_start) do nothing returning id into v_cycle;
  if v_cycle is null then
    select amount,resource_count,balance_after into v_total,v_count,v_balance
      from usage_metering_cycles where user_id=p_user_id and cycle_start=p_cycle_start;
    return jsonb_build_object('amount',coalesce(v_total,0),'resource_count',coalesce(v_count,0),
      'balance',coalesce(v_balance,0),'already_processed',true,'should_stop',coalesce(v_balance,0)<=0);
  end if;

  select coalesce(wallet_balance,0) into v_balance from profiles where id=p_user_id for update;
  if not found then raise exception 'wallet unavailable'; end if;

  select coalesce(sum(hourly_rate),0),count(*) into v_next_cost,v_count
    from resources where user_id=p_user_id and status='running' and hourly_rate>0;
  if v_count=0 then
    update usage_metering_cycles set amount=0,resource_count=0,balance_after=v_balance where id=v_cycle;
    return jsonb_build_object('amount',0,'resource_count',0,'balance',v_balance,
      'already_processed',false,'should_stop',false,'insufficient_funds',false);
  end if;

  -- Never allow a partial hour charge or negative balance.
  if v_balance < v_next_cost then
    update resources set status='paused',status_detail=coalesce(status_detail,'')||' · paused: prepaid wallet cannot cover next full hour'
      where user_id=p_user_id and status='running' and hourly_rate>0;
    update wallet set balance=v_balance,auto_paused=true,updated_at=now() where user_id=p_user_id;
    update usage_metering_cycles set amount=0,resource_count=0,balance_after=v_balance where id=v_cycle;
    return jsonb_build_object('amount',0,'resource_count',0,'balance',v_balance,
      'already_processed',false,'should_stop',true,'insufficient_funds',true,'required',v_next_cost);
  end if;

  for r in select id,name,kind,hourly_rate from resources
      where user_id=p_user_id and status='running' and hourly_rate>0 order by id for update
  loop
    v_balance := v_balance-r.hourly_rate;
    v_total := v_total+r.hourly_rate;
    insert into transactions(id,user_id,type,description,amount,balance_after,status)
      values(gen_random_uuid()::text,p_user_id,'usage','Hourly usage · '||coalesce(r.name,r.id),
        r.hourly_rate,v_balance,'completed');
    insert into usage_records(user_id,resource_id,service,quantity,unit,amount,description,details)
      values(p_user_id,r.id,r.kind,1,'hour',r.hourly_rate,'Hourly usage · '||coalesce(r.name,r.id),
        'Metering cycle '||p_cycle_start::text);
  end loop;

  update profiles set wallet_balance=v_balance,updated_at=now() where id=p_user_id;
  update wallet set balance=v_balance,auto_paused=(v_balance < v_next_cost),updated_at=now() where user_id=p_user_id;
  if v_balance < v_next_cost then
    update resources set status='paused',status_detail=coalesce(status_detail,'')||' · paused: prepaid balance below next hourly total'
      where user_id=p_user_id and status='running' and hourly_rate>0;
  end if;
  update usage_metering_cycles set amount=v_total,resource_count=v_count,balance_after=v_balance where id=v_cycle;
  return jsonb_build_object('amount',v_total,'resource_count',v_count,'balance',v_balance,
    'already_processed',false,'should_stop',(v_balance < v_next_cost),'insufficient_funds',(v_balance < v_next_cost),
    'required',v_next_cost);
end;
$$;

-- Server-only RPCs; API routes use the service-role client.
revoke all on function public.deposit_wallet_for_user(text,numeric,text,text,text,text) from public, anon, authenticated;
grant execute on function public.deposit_wallet_for_user(text,numeric,text,text,text,text) to service_role;
revoke all on function public.run_hourly_metering(text,timestamptz) from public, anon, authenticated;
grant execute on function public.run_hourly_metering(text,timestamptz) to service_role;
