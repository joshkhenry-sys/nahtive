begin;
select pg_advisory_xact_lock(4367398801::bigint);
DO $$ BEGIN IF EXISTS(SELECT 1 FROM public.converse_live_leases_v1 WHERE state<>'closed') THEN RAISE EXCEPTION 'Pending voice leases; rollout paused'; END IF; END $$;
-- REVIEW CANDIDATE ONLY. Not an applied migration and not connected to the live gateway.
-- Keep v1 unchanged. The subscriber rollout starts disabled and empty.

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

-- Phase 6.5 review candidate; apply only AFTER the reviewed 6.3 migration.
-- NOT applied or connected to production. Default parallel admission remains one.

select pg_advisory_xact_lock(4367398801::bigint);
-- Refuse to alter lease constraints during a live or unresolved session.
do $$ begin
  if exists(select 1 from public.converse_live_leases_v1 where state<>'closed') then
    raise exception 'Resolve all existing voice leases before applying concurrency candidate';
  end if;
end $$;
alter table public.converse_live_subscriber_policy_v3
  add column max_parallel_sessions integer not null default 1 check(max_parallel_sessions between 1 and 5);
alter table public.converse_live_leases_v1
  add column concurrent_v4 boolean not null default false,
  add column uncertain_at timestamptz,
  add constraint converse_live_v4_subscriber_only check(not concurrent_v4 or subscriber_v3),
  add constraint converse_live_uncertain_v4_only check(uncertain_at is null or concurrent_v4);
-- All reservation RPCs retain the same global advisory lock. Independently
-- enforce one pending lease per account and a single legacy-exclusive lease.
-- v1/v3 retain their global pending check and cannot overlap with v4.
drop index public.converse_live_leases_v1_one_pending;
create unique index converse_live_leases_v4_one_pending_per_user
  on public.converse_live_leases_v1(user_id) where state<>'closed' and user_id is not null;
create unique index converse_live_leases_v4_one_legacy_pending
  on public.converse_live_leases_v1((true)) where state<>'closed' and not concurrent_v4;

create function public.converse_live_reserve_v4(p_user uuid,p_lease uuid)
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
  t:=clock_timestamp();
  -- All existing/legacy reservations share the same transaction lock. Only
  -- fresh v4 subscriber reservations can coexist. Any uncertainty freezes new
  -- admissions while existing leases retain their original hard deadline.
  if exists(select 1 from public.converse_live_leases_v1 where state='closed' and charged_seconds>reserved_seconds) then
    return jsonb_build_object('allowed',false,'code','pilot_overrun_review');
  end if;
  if exists(select 1 from public.converse_live_leases_v1 where state<>'closed'
    and (not concurrent_v4 or uncertain_at is not null or stop_at<=t or user_id is null)) then
    return jsonb_build_object('allowed',false,'code','pilot_session_unconfirmed');
  end if;
  if exists(select 1 from public.converse_live_leases_v1 where state<>'closed' and user_id=p_user) then
    return jsonb_build_object('allowed',false,'code','subscriber_session_active');
  end if;
  if (select count(*) from public.converse_live_leases_v1 where state<>'closed')>=policy.max_parallel_sessions then
    return jsonb_build_object('allowed',false,'code','subscriber_capacity_reached');
  end if;
  month_start:=date_trunc('month',t at time zone 'UTC') at time zone 'UTC';
  month_end:=((month_start at time zone 'UTC')+interval '1 month') at time zone 'UTC';
  month_key:=(month_start at time zone 'UTC')::date;
  select coalesce(sum(charged_seconds),0) into user_used from public.converse_live_leases_v1 where budget_month=month_key and user_id=p_user;
  select coalesce(sum(charged_seconds),0) into shared_used from public.converse_live_leases_v1 where budget_month=month_key;
  available:=least(policy.monthly_user_seconds-user_used,policy.monthly_shared_seconds-shared_used,floor(extract(epoch from month_end-t))::bigint);
  if available<45 then return jsonb_build_object('allowed',false,'code','live_allowance_reached'); end if;
  seconds:=least(90,available-15);
  stop_time:=t+seconds*interval '1 second';
  insert into public.converse_live_leases_v1(id,user_id,budget_month,created_at,stop_at,session_seconds,reserved_seconds,charged_seconds,subscriber_v3,concurrent_v4)
    values(p_lease,p_user,month_key,t,stop_time,seconds,seconds+15,seconds+15,true,true);
  -- This retains the v3 subscriber client contract. Do not send it to the existing v1 gateway (its
  -- validation and UI deliberately enforce the private 600-second balance).
  return jsonb_build_object('allowed',true,'budget_scope','subscriber','lease_id',p_lease,
    'session_seconds',seconds,'reserved_seconds',seconds+15,'stop_at',stop_time,
    'user_remaining_seconds',policy.monthly_user_seconds-user_used-seconds-15,
    'shared_remaining_seconds',policy.monthly_shared_seconds-shared_used-seconds-15);
end $$;

create function public.converse_live_bind_v4(p_lease uuid,p_provider_session text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r public.converse_live_leases_v1; may_stream boolean;
begin
  if p_lease is null or p_provider_session is null or length(p_provider_session) not between 1 and 256 then
    return jsonb_build_object('ok',false,'code','invalid_request');
  end if;
  perform pg_advisory_xact_lock(4367398801::bigint);
  select * into r from public.converse_live_leases_v1 where id=p_lease and concurrent_v4 for update;
  if not found then return jsonb_build_object('ok',false,'code','lease_unknown'); end if;
  if r.state='reserved' then
    -- Even a revoked/late provider start must be bound for reconciliation.
    update public.converse_live_leases_v1 set state='bound',provider_session_id=p_provider_session where id=p_lease;
  elsif r.state<>'bound' or r.provider_session_id is distinct from p_provider_session then
    return jsonb_build_object('ok',false,'code','lease_already_bound');
  end if;
  may_stream:=r.user_id is not null and r.uncertain_at is null and clock_timestamp()<r.stop_at
    and exists(select 1 from public.converse_live_subscriber_policy_v3 where singleton and enabled)
    and exists(select 1 from public.converse_live_subscriber_users_v3 where user_id=r.user_id and enabled)
    and exists(select 1 from public.billing_entitlements where user_id=r.user_id and subscription_status='active')
    and not exists(select 1 from public.converse_live_leases_v1 where state='closed' and charged_seconds>reserved_seconds)
    and not exists(select 1 from public.converse_live_leases_v1 where state<>'closed' and id<>p_lease
      and (not concurrent_v4 or uncertain_at is not null or stop_at<=clock_timestamp() or user_id is null));
  return jsonb_build_object('ok',true,'stop_at',r.stop_at,'may_stream',may_stream);
exception when unique_violation then return jsonb_build_object('ok',false,'code','provider_already_bound');
end $$;

-- Prevent any older subscriber binder from claiming a v4 lease.
create or replace function public.converse_live_bind_v3(p_lease uuid,p_provider_session text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r public.converse_live_leases_v1; may_stream boolean;
begin
  if p_lease is null or p_provider_session is null or length(p_provider_session) not between 1 and 256 then
    return jsonb_build_object('ok',false,'code','invalid_request');
  end if;
  perform pg_advisory_xact_lock(4367398801::bigint);
  select * into r from public.converse_live_leases_v1 where id=p_lease and subscriber_v3 and not concurrent_v4 for update;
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

-- Trusted gateway records uncertainty without releasing reserved seconds.
-- A late valid provider closure may still settle the same lease through v1
-- finalize; the uncertainty record is retained for audit.
create function public.converse_live_mark_unconfirmed_v4(p_lease uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r public.converse_live_leases_v1;
begin
  if p_lease is null then return jsonb_build_object('ok',false,'code','invalid_request'); end if;
  perform pg_advisory_xact_lock(4367398801::bigint);
  select * into r from public.converse_live_leases_v1 where id=p_lease and concurrent_v4 for update;
  if not found then return jsonb_build_object('ok',true,'recorded',false,'code','lease_unknown'); end if;
  if r.state='closed' then return jsonb_build_object('ok',true,'recorded',false,'code','already_closed'); end if;
  update public.converse_live_leases_v1 set uncertain_at=coalesce(uncertain_at,clock_timestamp()) where id=p_lease;
  return jsonb_build_object('ok',true,'recorded',true);
end $$;

-- Operations-only aggregate status. Active reservations differ from genuinely
-- uncertain/expired leases; both continue to hold their full reserved charge.
create function public.converse_live_rollout_status_v4()
returns jsonb language sql security invoker set search_path='' as $$
  select public.converse_live_rollout_status_v3() || jsonb_build_object(
    'max_parallel_sessions',p.max_parallel_sessions,
    'pending_v4',(select count(*) from public.converse_live_leases_v1 where concurrent_v4 and state<>'closed'),
    'uncertain_pending',(select count(*) from public.converse_live_leases_v1 where state<>'closed' and
      (uncertain_at is not null or stop_at<=clock_timestamp() or user_id is null)),
    'legacy_pending',(select count(*) from public.converse_live_leases_v1 where not concurrent_v4 and state<>'closed'))
  from public.converse_live_subscriber_policy_v3 p where singleton;
$$;

revoke all on function public.converse_live_reserve_v4(uuid,uuid),public.converse_live_bind_v4(uuid,text),
  public.converse_live_mark_unconfirmed_v4(uuid),public.converse_live_rollout_status_v4() from public,anon,authenticated,service_role;
grant execute on function public.converse_live_reserve_v4(uuid,uuid),public.converse_live_bind_v4(uuid,text),
  public.converse_live_mark_unconfirmed_v4(uuid),public.converse_live_rollout_status_v4() to service_role;

-- Review candidate only, after the reviewed 6.3 and 6.5 SQL.
-- No new tables, writers, configuration changes, triggers or scheduled jobs.

create function public.converse_live_operations_snapshot_v5()
returns jsonb language sql stable security invoker set search_path='' as $$
  with clock as (
    select statement_timestamp() as t,
      date_trunc('month',statement_timestamp() at time zone 'UTC')::date as k
  ), classified as (
    select l.*, l.budget_month=c.k as this_month,
      l.state<>'closed' as pending,
      (l.state<>'closed' and (l.stop_at<=c.t or l.uncertain_at is not null or l.user_id is null)) as uncertain,
      l.state='closed' and l.charged_seconds>l.reserved_seconds as overrun
    from public.converse_live_leases_v1 l cross join clock c
  ), ledger as (
    select
      coalesce(sum(charged_seconds) filter(where this_month and not pending),0) as confirmed_seconds,
      coalesce(sum(charged_seconds) filter(where this_month and pending),0) as reserved_seconds,
      coalesce(sum(charged_seconds) filter(where this_month and not pending and subscriber_v3),0) as subscriber_confirmed_seconds,
      coalesce(sum(charged_seconds) filter(where this_month and pending and subscriber_v3),0) as subscriber_reserved_seconds,
      count(*) filter(where pending) as pending_total,
      count(*) filter(where pending and not uncertain and state='reserved') as fresh_starting,
      count(*) filter(where pending and not uncertain and state='bound') as fresh_bound,
      count(*) filter(where uncertain) as uncertain_pending,
      count(*) filter(where pending and not this_month) as prior_month_pending,
      count(*) filter(where pending and not concurrent_v4) as legacy_pending,
      count(*) filter(where overrun) as overruns_all_time,
      coalesce(sum(charged_seconds-reserved_seconds) filter(where this_month and overrun),0) as overrun_seconds_month,
      count(*) filter(where this_month) as sessions_month,
      count(*) filter(where this_month and not pending) as confirmed_sessions_month,
      coalesce(max(greatest(0,floor(extract(epoch from (select t from clock)-created_at)))) filter(where pending),0)::bigint as oldest_pending_seconds
    from classified
  )
  select jsonb_build_object(
    'schema_version',5,'as_of_utc',c.t,'month_utc',c.k,
    'subscriber_enabled',p.enabled,'max_parallel_sessions',p.max_parallel_sessions,
    'subscriber_monthly_user_seconds',p.monthly_user_seconds,
    'shared_monthly_seconds',p.monthly_shared_seconds,'founder_monthly_seconds',600,
    'enabled_paid_subscribers',(select count(*) from public.converse_live_subscriber_users_v3 u join public.billing_entitlements b on b.user_id=u.user_id where u.enabled and b.subscription_status='active'),
    'confirmed_seconds',l.confirmed_seconds,'reserved_seconds',l.reserved_seconds,
    'subscriber_confirmed_seconds',l.subscriber_confirmed_seconds,'subscriber_reserved_seconds',l.subscriber_reserved_seconds,
    'shared_remaining_seconds',greatest(0,p.monthly_shared_seconds-l.confirmed_seconds-l.reserved_seconds),
    'founder_remaining_seconds',greatest(0,600-l.confirmed_seconds-l.reserved_seconds),
    'pending_total',l.pending_total,'fresh_starting',l.fresh_starting,'fresh_bound',l.fresh_bound,
    'uncertain_pending',l.uncertain_pending,'prior_month_pending',l.prior_month_pending,'legacy_pending',l.legacy_pending,
    'overruns_all_time',l.overruns_all_time,'overrun_seconds_month',l.overrun_seconds_month,
    'sessions_month',l.sessions_month,'confirmed_sessions_month',l.confirmed_sessions_month,
    'oldest_pending_seconds',l.oldest_pending_seconds)
  from public.converse_live_subscriber_policy_v3 p cross join ledger l cross join clock c
  where p.singleton;
$$;
revoke all on function public.converse_live_operations_snapshot_v5() from public,anon,authenticated,service_role;
grant execute on function public.converse_live_operations_snapshot_v5() to service_role;

-- Phase 6.7 review candidate; apply only after reviewed 6.3/6.5/6.6 candidates.
-- NOT applied to production. Real PostgreSQL 17.12 reproduced over-admission
-- under REPEATABLE READ: an advisory lock serializes calls but cannot refresh
-- their transaction snapshots. Admission and binding require READ COMMITTED.
-- No policy/budget increase or automatic rollout.

select pg_advisory_xact_lock(4367398801::bigint);
do $$ begin
 if exists(select 1 from public.converse_live_leases_v1 where state<>'closed') then
  raise exception 'Resolve all existing voice leases before applying isolation candidate';
 end if;
end $$;
-- Cover the existing account foreign key (including closed rows).
create index converse_live_leases_v1_user_id_idx on public.converse_live_leases_v1(user_id);

create or replace function public.converse_live_reserve_v1(p_user uuid,p_lease uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  t timestamptz; month_start timestamptz; month_end timestamptz; month_key date;
  user_used bigint; pilot_used bigint; available bigint; seconds integer; stop_time timestamptz;
begin
  if current_setting('transaction_isolation')<>'read committed' then
    return jsonb_build_object('allowed',false,'code','unsupported_isolation');
  end if;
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

create or replace function public.converse_live_bind_v1(p_lease uuid,p_provider_session text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r public.converse_live_leases_v1;
begin
  if current_setting('transaction_isolation')<>'read committed' then
    return jsonb_build_object('ok',false,'code','unsupported_isolation');
  end if;
  if p_lease is null or p_provider_session is null or length(p_provider_session) not between 1 and 256 then
    return jsonb_build_object('ok',false,'code','invalid_request');
  end if;
  perform pg_advisory_xact_lock(4367398801::bigint);
  select * into r from public.converse_live_leases_v1 where id=p_lease and not subscriber_v3 for update;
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

create or replace function public.converse_live_reserve_v3(p_user uuid,p_lease uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  policy public.converse_live_subscriber_policy_v3;
  t timestamptz; month_start timestamptz; month_end timestamptz; month_key date;
  user_used bigint; shared_used bigint; available bigint; seconds integer; stop_time timestamptz;
begin
  if current_setting('transaction_isolation')<>'read committed' then
    return jsonb_build_object('allowed',false,'code','unsupported_isolation');
  end if;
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

create or replace function public.converse_live_bind_v3(p_lease uuid,p_provider_session text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r public.converse_live_leases_v1; may_stream boolean;
begin
  if current_setting('transaction_isolation')<>'read committed' then
    return jsonb_build_object('ok',false,'code','unsupported_isolation');
  end if;
  if p_lease is null or p_provider_session is null or length(p_provider_session) not between 1 and 256 then
    return jsonb_build_object('ok',false,'code','invalid_request');
  end if;
  perform pg_advisory_xact_lock(4367398801::bigint);
  select * into r from public.converse_live_leases_v1 where id=p_lease and subscriber_v3 and not concurrent_v4 for update;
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

create or replace function public.converse_live_reserve_v4(p_user uuid,p_lease uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  policy public.converse_live_subscriber_policy_v3;
  t timestamptz; month_start timestamptz; month_end timestamptz; month_key date;
  user_used bigint; shared_used bigint; available bigint; seconds integer; stop_time timestamptz;
begin
  if current_setting('transaction_isolation')<>'read committed' then
    return jsonb_build_object('allowed',false,'code','unsupported_isolation');
  end if;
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
  t:=clock_timestamp();
  -- All existing/legacy reservations share the same transaction lock. Only
  -- fresh v4 subscriber reservations can coexist. Any uncertainty freezes new
  -- admissions while existing leases retain their original hard deadline.
  if exists(select 1 from public.converse_live_leases_v1 where state='closed' and charged_seconds>reserved_seconds) then
    return jsonb_build_object('allowed',false,'code','pilot_overrun_review');
  end if;
  if exists(select 1 from public.converse_live_leases_v1 where state<>'closed'
    and (not concurrent_v4 or uncertain_at is not null or stop_at<=t or user_id is null)) then
    return jsonb_build_object('allowed',false,'code','pilot_session_unconfirmed');
  end if;
  if exists(select 1 from public.converse_live_leases_v1 where state<>'closed' and user_id=p_user) then
    return jsonb_build_object('allowed',false,'code','subscriber_session_active');
  end if;
  if (select count(*) from public.converse_live_leases_v1 where state<>'closed')>=policy.max_parallel_sessions then
    return jsonb_build_object('allowed',false,'code','subscriber_capacity_reached');
  end if;
  month_start:=date_trunc('month',t at time zone 'UTC') at time zone 'UTC';
  month_end:=((month_start at time zone 'UTC')+interval '1 month') at time zone 'UTC';
  month_key:=(month_start at time zone 'UTC')::date;
  select coalesce(sum(charged_seconds),0) into user_used from public.converse_live_leases_v1 where budget_month=month_key and user_id=p_user;
  select coalesce(sum(charged_seconds),0) into shared_used from public.converse_live_leases_v1 where budget_month=month_key;
  available:=least(policy.monthly_user_seconds-user_used,policy.monthly_shared_seconds-shared_used,floor(extract(epoch from month_end-t))::bigint);
  if available<45 then return jsonb_build_object('allowed',false,'code','live_allowance_reached'); end if;
  seconds:=least(90,available-15);
  stop_time:=t+seconds*interval '1 second';
  insert into public.converse_live_leases_v1(id,user_id,budget_month,created_at,stop_at,session_seconds,reserved_seconds,charged_seconds,subscriber_v3,concurrent_v4)
    values(p_lease,p_user,month_key,t,stop_time,seconds,seconds+15,seconds+15,true,true);
  -- This retains the v3 subscriber client contract. Do not send it to the existing v1 gateway (its
  -- validation and UI deliberately enforce the private 600-second balance).
  return jsonb_build_object('allowed',true,'budget_scope','subscriber','lease_id',p_lease,
    'session_seconds',seconds,'reserved_seconds',seconds+15,'stop_at',stop_time,
    'user_remaining_seconds',policy.monthly_user_seconds-user_used-seconds-15,
    'shared_remaining_seconds',policy.monthly_shared_seconds-shared_used-seconds-15);
end $$;

create or replace function public.converse_live_bind_v4(p_lease uuid,p_provider_session text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r public.converse_live_leases_v1; may_stream boolean;
begin
  if current_setting('transaction_isolation')<>'read committed' then
    return jsonb_build_object('ok',false,'code','unsupported_isolation');
  end if;
  if p_lease is null or p_provider_session is null or length(p_provider_session) not between 1 and 256 then
    return jsonb_build_object('ok',false,'code','invalid_request');
  end if;
  perform pg_advisory_xact_lock(4367398801::bigint);
  select * into r from public.converse_live_leases_v1 where id=p_lease and concurrent_v4 for update;
  if not found then return jsonb_build_object('ok',false,'code','lease_unknown'); end if;
  if r.state='reserved' then
    -- Even a revoked/late provider start must be bound for reconciliation.
    update public.converse_live_leases_v1 set state='bound',provider_session_id=p_provider_session where id=p_lease;
  elsif r.state<>'bound' or r.provider_session_id is distinct from p_provider_session then
    return jsonb_build_object('ok',false,'code','lease_already_bound');
  end if;
  may_stream:=r.user_id is not null and r.uncertain_at is null and clock_timestamp()<r.stop_at
    and exists(select 1 from public.converse_live_subscriber_policy_v3 where singleton and enabled)
    and exists(select 1 from public.converse_live_subscriber_users_v3 where user_id=r.user_id and enabled)
    and exists(select 1 from public.billing_entitlements where user_id=r.user_id and subscription_status='active')
    and not exists(select 1 from public.converse_live_leases_v1 where state='closed' and charged_seconds>reserved_seconds)
    and not exists(select 1 from public.converse_live_leases_v1 where state<>'closed' and id<>p_lease
      and (not concurrent_v4 or uncertain_at is not null or stop_at<=clock_timestamp() or user_id is null));
  return jsonb_build_object('ok',true,'stop_at',r.stop_at,'may_stream',may_stream);
exception when unique_violation then return jsonb_build_object('ok',false,'code','provider_already_bound');
end $$;

-- Existing grants retained by CREATE OR REPLACE. Reassert the explicit service-only boundary.
revoke all on function public.converse_live_reserve_v1(uuid,uuid),public.converse_live_bind_v1(uuid,text),
 public.converse_live_reserve_v3(uuid,uuid),public.converse_live_bind_v3(uuid,text),
 public.converse_live_reserve_v4(uuid,uuid),public.converse_live_bind_v4(uuid,text)
 from public,anon,authenticated,service_role;
grant execute on function public.converse_live_reserve_v1(uuid,uuid),public.converse_live_bind_v1(uuid,text),
 public.converse_live_reserve_v3(uuid,uuid),public.converse_live_bind_v3(uuid,text),
 public.converse_live_reserve_v4(uuid,uuid),public.converse_live_bind_v4(uuid,text) to service_role;

-- Phase 6.8: production admission policy. Install disabled; configure/enable
-- only after owner-approved deployment. All usage remains on the same ledger.

select pg_advisory_xact_lock(4367398801::bigint);
alter table public.converse_live_subscriber_policy_v3
 add column all_active_subscribers boolean not null default false,
 add column include_founder boolean not null default false;
-- Explicit disabled cohort row overrides automatic access. Founder access is
-- separately opt-in AND needs the original founder pilot allowlist.
create function public.converse_live_subscriber_eligible_v6(p_user uuid)
returns boolean language sql stable security invoker set search_path='' as $$
 select coalesce(exists(
  select 1 from public.billing_entitlements e cross join public.converse_live_subscriber_policy_v3 p
  where p.singleton and e.user_id=p_user
   and not exists(select 1 from public.converse_live_subscriber_users_v3 u where u.user_id=p_user and not u.enabled)
   and ((e.subscription_status='active' and (p.all_active_subscribers or exists(select 1 from public.converse_live_subscriber_users_v3 u where u.user_id=p_user and u.enabled)))
     or (p.include_founder and e.founder and exists(select 1 from public.converse_live_pilot_users_v1 u where u.user_id=p_user and u.enabled)))
 ),false);
$$;
revoke all on function public.converse_live_subscriber_eligible_v6(uuid) from public,anon,authenticated,service_role;
grant execute on function public.converse_live_subscriber_eligible_v6(uuid) to service_role;

create or replace function public.converse_live_reserve_v4(p_user uuid,p_lease uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  policy public.converse_live_subscriber_policy_v3;
  t timestamptz; month_start timestamptz; month_end timestamptz; month_key date;
  user_used bigint; shared_used bigint; available bigint; seconds integer; stop_time timestamptz;
begin
  if current_setting('transaction_isolation')<>'read committed' then
    return jsonb_build_object('allowed',false,'code','unsupported_isolation');
  end if;
  if p_user is null or p_lease is null then return jsonb_build_object('allowed',false,'code','invalid_request'); end if;
  perform pg_advisory_xact_lock(4367398801::bigint);
  select * into policy from public.converse_live_subscriber_policy_v3 where singleton;
  if not found or not policy.enabled then return jsonb_build_object('allowed',false,'code','subscriber_rollout_disabled'); end if;
  -- Founders stay on v1. Every v3 member must be explicitly opted in AND paid.
  if not public.converse_live_subscriber_eligible_v6(p_user) then
    return jsonb_build_object('allowed',false,'code','subscriber_not_enabled');
  end if;
  if exists(select 1 from public.converse_live_leases_v1 where id=p_lease) then
    return jsonb_build_object('allowed',false,'code','duplicate_request');
  end if;
  t:=clock_timestamp();
  -- All existing/legacy reservations share the same transaction lock. Only
  -- fresh v4 subscriber reservations can coexist. Any uncertainty freezes new
  -- admissions while existing leases retain their original hard deadline.
  if exists(select 1 from public.converse_live_leases_v1 where state='closed' and charged_seconds>reserved_seconds) then
    return jsonb_build_object('allowed',false,'code','pilot_overrun_review');
  end if;
  if exists(select 1 from public.converse_live_leases_v1 where state<>'closed'
    and (not concurrent_v4 or uncertain_at is not null or stop_at<=t or user_id is null)) then
    return jsonb_build_object('allowed',false,'code','pilot_session_unconfirmed');
  end if;
  if exists(select 1 from public.converse_live_leases_v1 where state<>'closed' and user_id=p_user) then
    return jsonb_build_object('allowed',false,'code','subscriber_session_active');
  end if;
  if (select count(*) from public.converse_live_leases_v1 where state<>'closed')>=policy.max_parallel_sessions then
    return jsonb_build_object('allowed',false,'code','subscriber_capacity_reached');
  end if;
  month_start:=date_trunc('month',t at time zone 'UTC') at time zone 'UTC';
  month_end:=((month_start at time zone 'UTC')+interval '1 month') at time zone 'UTC';
  month_key:=(month_start at time zone 'UTC')::date;
  select coalesce(sum(charged_seconds),0) into user_used from public.converse_live_leases_v1 where budget_month=month_key and user_id=p_user;
  select coalesce(sum(charged_seconds),0) into shared_used from public.converse_live_leases_v1 where budget_month=month_key;
  available:=least(policy.monthly_user_seconds-user_used,policy.monthly_shared_seconds-shared_used,floor(extract(epoch from month_end-t))::bigint);
  if available<45 then return jsonb_build_object('allowed',false,'code','live_allowance_reached'); end if;
  seconds:=least(90,available-15);
  stop_time:=t+seconds*interval '1 second';
  insert into public.converse_live_leases_v1(id,user_id,budget_month,created_at,stop_at,session_seconds,reserved_seconds,charged_seconds,subscriber_v3,concurrent_v4)
    values(p_lease,p_user,month_key,t,stop_time,seconds,seconds+15,seconds+15,true,true);
  -- This retains the v3 subscriber client contract. Do not send it to the existing v1 gateway (its
  -- validation and UI deliberately enforce the private 600-second balance).
  return jsonb_build_object('allowed',true,'budget_scope','subscriber','lease_id',p_lease,
    'session_seconds',seconds,'reserved_seconds',seconds+15,'stop_at',stop_time,
    'user_remaining_seconds',policy.monthly_user_seconds-user_used-seconds-15,
    'shared_remaining_seconds',policy.monthly_shared_seconds-shared_used-seconds-15);
end $$;

create or replace function public.converse_live_bind_v4(p_lease uuid,p_provider_session text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r public.converse_live_leases_v1; may_stream boolean;
begin
  if current_setting('transaction_isolation')<>'read committed' then
    return jsonb_build_object('ok',false,'code','unsupported_isolation');
  end if;
  if p_lease is null or p_provider_session is null or length(p_provider_session) not between 1 and 256 then
    return jsonb_build_object('ok',false,'code','invalid_request');
  end if;
  perform pg_advisory_xact_lock(4367398801::bigint);
  select * into r from public.converse_live_leases_v1 where id=p_lease and concurrent_v4 for update;
  if not found then return jsonb_build_object('ok',false,'code','lease_unknown'); end if;
  if r.state='reserved' then
    -- Even a revoked/late provider start must be bound for reconciliation.
    update public.converse_live_leases_v1 set state='bound',provider_session_id=p_provider_session where id=p_lease;
  elsif r.state<>'bound' or r.provider_session_id is distinct from p_provider_session then
    return jsonb_build_object('ok',false,'code','lease_already_bound');
  end if;
  may_stream:=r.user_id is not null and r.uncertain_at is null and clock_timestamp()<r.stop_at
    and exists(select 1 from public.converse_live_subscriber_policy_v3 where singleton and enabled)
    and public.converse_live_subscriber_eligible_v6(r.user_id)
    and not exists(select 1 from public.converse_live_leases_v1 where state='closed' and charged_seconds>reserved_seconds)
    and not exists(select 1 from public.converse_live_leases_v1 where state<>'closed' and id<>p_lease
      and (not concurrent_v4 or uncertain_at is not null or stop_at<=clock_timestamp() or user_id is null));
  return jsonb_build_object('ok',true,'stop_at',r.stop_at,'may_stream',may_stream);
exception when unique_violation then return jsonb_build_object('ok',false,'code','provider_already_bound');
end $$;

create or replace function public.converse_live_operations_snapshot_v5()
returns jsonb language sql stable security invoker set search_path='' as $$
  with clock as (
    select statement_timestamp() as t,
      date_trunc('month',statement_timestamp() at time zone 'UTC')::date as k
  ), classified as (
    select l.*, l.budget_month=c.k as this_month,
      l.state<>'closed' as pending,
      (l.state<>'closed' and (l.stop_at<=c.t or l.uncertain_at is not null or l.user_id is null)) as uncertain,
      l.state='closed' and l.charged_seconds>l.reserved_seconds as overrun
    from public.converse_live_leases_v1 l cross join clock c
  ), ledger as (
    select
      coalesce(sum(charged_seconds) filter(where this_month and not pending),0) as confirmed_seconds,
      coalesce(sum(charged_seconds) filter(where this_month and pending),0) as reserved_seconds,
      coalesce(sum(charged_seconds) filter(where this_month and not pending and subscriber_v3),0) as subscriber_confirmed_seconds,
      coalesce(sum(charged_seconds) filter(where this_month and pending and subscriber_v3),0) as subscriber_reserved_seconds,
      count(*) filter(where pending) as pending_total,
      count(*) filter(where pending and not uncertain and state='reserved') as fresh_starting,
      count(*) filter(where pending and not uncertain and state='bound') as fresh_bound,
      count(*) filter(where uncertain) as uncertain_pending,
      count(*) filter(where pending and not this_month) as prior_month_pending,
      count(*) filter(where pending and not concurrent_v4) as legacy_pending,
      count(*) filter(where overrun) as overruns_all_time,
      coalesce(sum(charged_seconds-reserved_seconds) filter(where this_month and overrun),0) as overrun_seconds_month,
      count(*) filter(where this_month) as sessions_month,
      count(*) filter(where this_month and not pending) as confirmed_sessions_month,
      coalesce(max(greatest(0,floor(extract(epoch from (select t from clock)-created_at)))) filter(where pending),0)::bigint as oldest_pending_seconds
    from classified
  )
  select jsonb_build_object(
    'schema_version',5,'as_of_utc',c.t,'month_utc',c.k,
    'subscriber_enabled',p.enabled,'all_active_subscribers',p.all_active_subscribers,'include_founder',p.include_founder,'max_parallel_sessions',p.max_parallel_sessions,
    'subscriber_monthly_user_seconds',p.monthly_user_seconds,
    'shared_monthly_seconds',p.monthly_shared_seconds,'founder_monthly_seconds',600,
    'enabled_paid_subscribers',(select count(*) from public.billing_entitlements b where b.subscription_status='active' and public.converse_live_subscriber_eligible_v6(b.user_id)),
    'eligible_founders',(select count(*) from public.billing_entitlements b where b.founder and public.converse_live_subscriber_eligible_v6(b.user_id)),
    'confirmed_seconds',l.confirmed_seconds,'reserved_seconds',l.reserved_seconds,
    'subscriber_confirmed_seconds',l.subscriber_confirmed_seconds,'subscriber_reserved_seconds',l.subscriber_reserved_seconds,
    'shared_remaining_seconds',greatest(0,p.monthly_shared_seconds-l.confirmed_seconds-l.reserved_seconds),
    'founder_remaining_seconds',greatest(0,600-l.confirmed_seconds-l.reserved_seconds),
    'pending_total',l.pending_total,'fresh_starting',l.fresh_starting,'fresh_bound',l.fresh_bound,
    'uncertain_pending',l.uncertain_pending,'prior_month_pending',l.prior_month_pending,'legacy_pending',l.legacy_pending,
    'overruns_all_time',l.overruns_all_time,'overrun_seconds_month',l.overrun_seconds_month,
    'sessions_month',l.sessions_month,'confirmed_sessions_month',l.confirmed_sessions_month,
    'oldest_pending_seconds',l.oldest_pending_seconds)
  from public.converse_live_subscriber_policy_v3 p cross join ledger l cross join clock c
  where p.singleton;
$$;


commit;
