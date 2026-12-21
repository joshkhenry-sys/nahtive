-- Phase 5.4: additive Edge pilot budget. No pilot users are enabled by this migration.
-- Server-owned provider transport is a prerequisite for any paid start.
-- Seconds are reserved before opening a provider socket, then reconciled only
-- from provider-confirmed closure. An unresolved lease blocks all pilot starts.
begin;

create table public.converse_live_pilot_users_v1 (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default false
);
create table public.converse_live_leases_v1 (
  id uuid primary key, -- server-generated unique request/lease ID
  user_id uuid references auth.users(id) on delete set null,
  budget_month date not null,
  created_at timestamptz not null,
  stop_at timestamptz not null,
  session_seconds integer not null check(session_seconds between 30 and 90),
  reserved_seconds integer not null check(reserved_seconds=session_seconds+15),
  charged_seconds integer not null check(charged_seconds between 0 and 86400),
  state text not null default 'reserved' check(state in ('reserved','bound','closed')),
  provider_session_id text unique check(provider_session_id is null or length(provider_session_id) between 1 and 256),
  closed_at timestamptz,
  check(stop_at=created_at+session_seconds*interval '1 second'),
  check(
    (state='reserved' and provider_session_id is null and closed_at is null and charged_seconds=reserved_seconds) or
    (state='bound' and provider_session_id is not null and closed_at is null and charged_seconds=reserved_seconds) or
    (state='closed' and provider_session_id is not null and closed_at is not null)
  )
);
create index converse_live_leases_v1_month on public.converse_live_leases_v1(budget_month,user_id);
create unique index converse_live_leases_v1_one_pending on public.converse_live_leases_v1((true)) where state<>'closed';
alter table public.converse_live_pilot_users_v1 enable row level security;
alter table public.converse_live_leases_v1 enable row level security;
revoke all on public.converse_live_pilot_users_v1,public.converse_live_leases_v1 from public,anon,authenticated,service_role;
grant select on public.converse_live_pilot_users_v1 to service_role;
grant select,insert,update on public.converse_live_leases_v1 to service_role;

create function public.converse_live_reserve_v1(p_user uuid,p_lease uuid)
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
     or not exists(select 1 from public.billing_entitlements where user_id=p_user and (founder or subscription_status='active')) then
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
  -- monthly ceiling, 90-second session ceiling, 15 seconds reserved for overhead.
  available:=least(3600-user_used,600-pilot_used,floor(extract(epoch from month_end-t))::bigint);
  if available<45 then return jsonb_build_object('allowed',false,'code','live_allowance_reached'); end if;
  seconds:=least(90,available-15);
  stop_time:=t+seconds*interval '1 second';
  insert into public.converse_live_leases_v1(id,user_id,budget_month,created_at,stop_at,session_seconds,reserved_seconds,charged_seconds)
    values(p_lease,p_user,month_key,t,stop_time,seconds,seconds+15,seconds+15);
  return jsonb_build_object('allowed',true,'lease_id',p_lease,'session_seconds',seconds,'reserved_seconds',seconds+15,
    'stop_at',stop_time,'user_remaining_seconds',3600-user_used-seconds-15,'pilot_remaining_seconds',600-pilot_used-seconds-15);
end $$;

-- Called only by trusted gateway after its own provider emits session.started.
create function public.converse_live_bind_v1(p_lease uuid,p_provider_session text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r public.converse_live_leases_v1;
begin
  if p_lease is null or p_provider_session is null or length(p_provider_session) not between 1 and 256 then
    return jsonb_build_object('ok',false,'code','invalid_request');
  end if;
  perform pg_advisory_xact_lock(4367398801::bigint);
  select * into r from public.converse_live_leases_v1 where id=p_lease for update;
  if not found then return jsonb_build_object('ok',false,'code','lease_unknown'); end if;
  if r.state='bound' and r.provider_session_id=p_provider_session then
    return jsonb_build_object('ok',true,'stop_at',r.stop_at,'may_stream',r.user_id is not null and clock_timestamp()<r.stop_at and exists(select 1 from public.converse_live_pilot_users_v1 where user_id=r.user_id and enabled) and exists(select 1 from public.billing_entitlements where user_id=r.user_id and (founder or subscription_status='active')));
  end if;
  if r.state<>'reserved' then return jsonb_build_object('ok',false,'code','lease_already_bound'); end if;
  -- Bind even if startup was late so verified closure can reconcile billing.
  -- The gateway must close immediately if may_stream is false.
  update public.converse_live_leases_v1 set state='bound',provider_session_id=p_provider_session where id=p_lease;
  return jsonb_build_object('ok',true,'stop_at',r.stop_at,'may_stream',r.user_id is not null and clock_timestamp()<r.stop_at and exists(select 1 from public.converse_live_pilot_users_v1 where user_id=r.user_id and enabled) and exists(select 1 from public.billing_entitlements where user_id=r.user_id and (founder or subscription_status='active')));
exception when unique_violation then return jsonb_build_object('ok',false,'code','provider_already_bound');
end $$;

-- Only trusted server-side provider session.closed usage is accepted. No client
-- timestamps, timer completion, estimates, or disconnects may release a lease.
create function public.converse_live_finalize_v1(p_lease uuid,p_provider_session text,p_usage_seconds numeric)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r public.converse_live_leases_v1; actual integer;
begin
  if p_lease is null or p_provider_session is null or p_usage_seconds is null or p_usage_seconds<0 or p_usage_seconds>86400 then
    return jsonb_build_object('ok',false,'code','invalid_usage');
  end if;
  actual:=ceil(p_usage_seconds)::integer;
  perform pg_advisory_xact_lock(4367398801::bigint);
  select * into r from public.converse_live_leases_v1 where id=p_lease for update;
  if not found or r.provider_session_id is distinct from p_provider_session or r.state='reserved' then
    return jsonb_build_object('ok',false,'code','provider_mismatch');
  end if;
  if r.state='closed' then
    return jsonb_build_object('ok',r.charged_seconds=actual,'code','already_finalized','charged_seconds',r.charged_seconds);
  end if;
  -- Record real overrun rather than silently cap usage at the reservation.
  update public.converse_live_leases_v1 set charged_seconds=actual,state='closed',closed_at=clock_timestamp() where id=p_lease;
  return jsonb_build_object('ok',true,'charged_seconds',actual,'overrun',actual>r.reserved_seconds);
end $$;

revoke all on function public.converse_live_reserve_v1(uuid,uuid),
  public.converse_live_bind_v1(uuid,text),public.converse_live_finalize_v1(uuid,text,numeric) from public,anon,authenticated,service_role;
grant execute on function public.converse_live_reserve_v1(uuid,uuid),
  public.converse_live_bind_v1(uuid,text),public.converse_live_finalize_v1(uuid,text,numeric) to service_role;
commit;
