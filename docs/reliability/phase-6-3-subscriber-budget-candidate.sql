-- REVIEW CANDIDATE ONLY. Not an applied migration and not connected to the live gateway.
-- Keep v1 unchanged. The subscriber rollout starts disabled and empty.
begin;
create table public.converse_live_subscriber_policy_v3 (
  singleton boolean primary key default true check(singleton),
  enabled boolean not null default false,
  monthly_user_seconds integer not null default 3600 check(monthly_user_seconds between 600 and 3600),
  monthly_shared_seconds integer not null default 600 check(monthly_shared_seconds between 600 and 180000)
);
insert into public.converse_live_subscriber_policy_v3(singleton) values(true);
create table public.converse_live_subscriber_users_v3 (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default false
);
alter table public.converse_live_subscriber_policy_v3 enable row level security;
alter table public.converse_live_subscriber_users_v3 enable row level security;
revoke all on public.converse_live_subscriber_policy_v3,public.converse_live_subscriber_users_v3 from public,anon,authenticated,service_role;
grant select on public.converse_live_subscriber_policy_v3,public.converse_live_subscriber_users_v3 to service_role;

-- Share the existing authoritative ledger, uniqueness constraint, and lock.
-- Existing leases and v1 functions are unchanged. Only v3 can reserve v3 leases.
alter table public.converse_live_leases_v1 add column subscriber_v3 boolean not null default false;

create function public.converse_live_reserve_v3(p_user uuid,p_lease uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  policy public.converse_live_subscriber_policy_v3;
  t timestamptz; month_start timestamptz; month_end timestamptz; month_key date;
  user_used bigint; shared_used bigint; available bigint; seconds integer; stop_time timestamptz;
begin
  if p_user is null or p_lease is null then return jsonb_build_object('allowed',false,'code','invalid_request'); end if;
  perform pg_advisory_xact_lock(4367398801::bigint);
  select * into policy from public.converse_live_subscriber_policy_v3 where singleton;
  if not found or not policy.enabled then return jsonb_build_object('allowed',false,'code','subscriber_rollout_disabled'); end if;
  -- Founders stay on v1. Every v3 member must be explicitly opted in AND paid.
  if not exists(select 1 from public.converse_live_subscriber_users_v3 where user_id=p_user and enabled)
    or not exists(select 1 from public.billing_entitlements where user_id=p_user and subscription_status='active') then
    return jsonb_build_object('allowed',false,'code','subscriber_not_enabled');
  end if;
  if exists(select 1 from public.converse_live_leases_v1 where id=p_lease) then
    return jsonb_build_object('allowed',false,'code','duplicate_request');
  end if;
  -- Controlled cohort: intentionally one paid lease globally. Do not remove the
  -- independent unique index without a separately tested concurrency migration.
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
  select coalesce(sum(charged_seconds),0) into shared_used from public.converse_live_leases_v1 where budget_month=month_key;
  available:=least(policy.monthly_user_seconds-user_used,policy.monthly_shared_seconds-shared_used,floor(extract(epoch from month_end-t))::bigint);
  if available<45 then return jsonb_build_object('allowed',false,'code','live_allowance_reached'); end if;
  seconds:=least(90,available-15);
  stop_time:=t+seconds*interval '1 second';
  insert into public.converse_live_leases_v1(id,user_id,budget_month,created_at,stop_at,session_seconds,reserved_seconds,charged_seconds,subscriber_v3)
    values(p_lease,p_user,month_key,t,stop_time,seconds,seconds+15,seconds+15,true);
  -- This is a v3 contract. Do not send it to the existing v1 gateway (its
  -- validation and UI deliberately enforce the private 600-second balance).
  return jsonb_build_object('allowed',true,'budget_scope','subscriber','lease_id',p_lease,
    'session_seconds',seconds,'reserved_seconds',seconds+15,'stop_at',stop_time,
    'user_remaining_seconds',policy.monthly_user_seconds-user_used-seconds-15,
    'shared_remaining_seconds',policy.monthly_shared_seconds-shared_used-seconds-15);
end $$;

create function public.converse_live_bind_v3(p_lease uuid,p_provider_session text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r public.converse_live_leases_v1; may_stream boolean;
begin
  if p_lease is null or p_provider_session is null or length(p_provider_session) not between 1 and 256 then
    return jsonb_build_object('ok',false,'code','invalid_request');
  end if;
  perform pg_advisory_xact_lock(4367398801::bigint);
  select * into r from public.converse_live_leases_v1 where id=p_lease and subscriber_v3 for update;
  if not found then return jsonb_build_object('ok',false,'code','lease_unknown'); end if;
  if r.state='reserved' then
    -- Even a revoked/late provider start must be bound for reconciliation.
    update public.converse_live_leases_v1 set state='bound',provider_session_id=p_provider_session where id=p_lease;
  elsif r.state<>'bound' or r.provider_session_id is distinct from p_provider_session then
    return jsonb_build_object('ok',false,'code','lease_already_bound');
  end if;
  may_stream:=r.user_id is not null and clock_timestamp()<r.stop_at
    and exists(select 1 from public.converse_live_subscriber_policy_v3 where singleton and enabled)
    and exists(select 1 from public.converse_live_subscriber_users_v3 where user_id=r.user_id and enabled)
    and exists(select 1 from public.billing_entitlements where user_id=r.user_id and subscription_status='active')
    and not exists(select 1 from public.converse_live_leases_v1 where state='closed' and charged_seconds>reserved_seconds);
  return jsonb_build_object('ok',true,'stop_at',r.stop_at,'may_stream',may_stream);
exception when unique_violation then return jsonb_build_object('ok',false,'code','provider_already_bound');
end $$;

-- Read-only owner/service readiness snapshot without account IDs or provider IDs.
-- Never expose this result to learners. It includes global operating spend.
create function public.converse_live_rollout_status_v3()
returns jsonb language sql security invoker set search_path='' as $$
  with month_key as (select date_trunc('month',clock_timestamp() at time zone 'UTC')::date as k),
  ledger as (
    select coalesce(sum(charged_seconds) filter(where budget_month=(select k from month_key) and state='closed'),0) confirmed_seconds,
      coalesce(sum(charged_seconds) filter(where budget_month=(select k from month_key) and state<>'closed'),0) reserved_seconds,
      count(*) filter(where state<>'closed') unresolved,
      count(*) filter(where state='closed' and charged_seconds>reserved_seconds) overruns
    from public.converse_live_leases_v1
  )
  select jsonb_build_object('enabled',p.enabled,'monthly_user_seconds',p.monthly_user_seconds,
      'monthly_shared_seconds',p.monthly_shared_seconds,
      'confirmed_seconds',l.confirmed_seconds,'reserved_seconds',l.reserved_seconds,
      'unresolved',l.unresolved,'overruns',l.overruns,
      'shared_remaining_seconds',greatest(0,p.monthly_shared_seconds-l.confirmed_seconds-l.reserved_seconds),
      'enabled_paid_subscribers',(select count(*) from public.converse_live_subscriber_users_v3 u join public.billing_entitlements b on b.user_id=u.user_id where u.enabled and b.subscription_status='active'),
      'month_utc',(select k from month_key))
    from public.converse_live_subscriber_policy_v3 p cross join ledger l where p.singleton;
$$;

revoke all on function public.converse_live_reserve_v3(uuid,uuid),
  public.converse_live_bind_v3(uuid,text),public.converse_live_rollout_status_v3() from public,anon,authenticated,service_role;
grant execute on function public.converse_live_reserve_v3(uuid,uuid),
  public.converse_live_bind_v3(uuid,text),public.converse_live_rollout_status_v3() to service_role;
-- Finalize via existing service-only converse_live_finalize_v1: actual provider
-- session.closed is still mandatory; missing events and overruns stay blocked.
commit;
