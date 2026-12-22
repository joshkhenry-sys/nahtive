-- Phase 6.8: production admission policy. Install disabled; configure/enable
-- only after owner-approved deployment. All usage remains on the same ledger.
begin;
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
