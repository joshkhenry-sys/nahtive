-- REVIEW ONLY. Not an automatically applied migration. Keep v1 unchanged.
-- Same ledger, same locks, same 600-second global budget; v2 is founder-only.
begin;
alter table public.converse_live_leases_v1 drop constraint converse_live_leases_v1_session_seconds_check;
alter table public.converse_live_leases_v1 add constraint converse_live_leases_v1_session_seconds_check check(session_seconds between 30 and 180);
create function public.converse_live_reserve_v2(p_user uuid,p_lease uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  t timestamptz; month_start timestamptz; month_end timestamptz; month_key date;
  user_used bigint; pilot_used bigint; available bigint; seconds integer; stop_time timestamptz;
begin
  if p_user is null or p_lease is null then return jsonb_build_object('allowed',false,'code','invalid_request'); end if;
  -- One pilot-wide transaction lock, including reconciliation. A database
  -- uniqueness constraint independently prevents simultaneous pending leases.
  perform pg_advisory_xact_lock(4367398801::bigint);
  if not exists(select 1 from public.converse_live_pilot_users_v1 where user_id=p_user and enabled)
     or not exists(select 1 from public.billing_entitlements where user_id=p_user and founder) then
    return jsonb_build_object('allowed',false,'code','pilot_not_enabled');
  end if;
  -- Never reopen a provider on a duplicate or uncertain request.
  if exists(select 1 from public.converse_live_leases_v1 where id=p_lease) then
    return jsonb_build_object('allowed',false,'code','duplicate_request');
  end if;
  if exists(select 1 from public.converse_live_leases_v1 where state<>'closed') then
    return jsonb_build_object('allowed',false,'code','pilot_session_unconfirmed');
  end if;
  if exists(select 1 from public.converse_live_leases_v1 where state='closed' and charged_seconds>reserved_seconds) then
    return jsonb_build_object('allowed',false,'code','pilot_overrun_review');
  end if;
  t:=clock_timestamp();
  month_start:=date_trunc('month',t at time zone 'UTC') at time zone 'UTC';
  month_end:=((month_start at time zone 'UTC')+interval '1 month') at time zone 'UTC';
  month_key:=(month_start at time zone 'UTC')::date;
  select coalesce(sum(charged_seconds),0) into user_used from public.converse_live_leases_v1 where budget_month=month_key and user_id=p_user;
  select coalesce(sum(charged_seconds),0) into pilot_used from public.converse_live_leases_v1 where budget_month=month_key;
  -- Eventual 60-minute per-user monthly limit. Private pilot: global 10-minute
  -- monthly ceiling, 180-second persistent relay ceiling, 15 seconds reserved for overhead.
  available:=least(3600-user_used,600-pilot_used,floor(extract(epoch from month_end-t))::bigint);
  if available<45 then return jsonb_build_object('allowed',false,'code','live_allowance_reached'); end if;
  seconds:=least(180,available-15);
  stop_time:=t+seconds*interval '1 second';
  insert into public.converse_live_leases_v1(id,user_id,budget_month,created_at,stop_at,session_seconds,reserved_seconds,charged_seconds)
    values(p_lease,p_user,month_key,t,stop_time,seconds,seconds+15,seconds+15);
  return jsonb_build_object('allowed',true,'lease_id',p_lease,'session_seconds',seconds,'reserved_seconds',seconds+15,
    'stop_at',stop_time,'user_remaining_seconds',3600-user_used-seconds-15,'pilot_remaining_seconds',600-pilot_used-seconds-15);
end $$;

revoke all on function public.converse_live_reserve_v2(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.converse_live_reserve_v2(uuid,uuid) to service_role;
commit;
