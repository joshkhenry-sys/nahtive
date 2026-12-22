-- Phase 6.5 review candidate; apply only AFTER the reviewed 6.3 migration.
-- NOT applied or connected to production. Default parallel admission remains one.
begin;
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
commit;
