-- Phase 6.7 review candidate; apply only after reviewed 6.3/6.5/6.6 candidates.
-- NOT applied to production. Real PostgreSQL 17.12 reproduced over-admission
-- under REPEATABLE READ: an advisory lock serializes calls but cannot refresh
-- their transaction snapshots. Admission and binding require READ COMMITTED.
-- No policy/budget increase or automatic rollout.
begin;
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
commit;
