-- Phase 6.9: staged change. Default true retains existing admission behavior.
-- Owner flips the switch only after the compatible gateway is deployed.
begin;
select pg_advisory_xact_lock(4367398801::bigint);
alter table public.converse_live_subscriber_policy_v3
 add column shared_cap_enforced boolean not null default true;
create or replace function public.converse_live_reserve_v4(p_user uuid,p_lease uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  policy public.converse_live_subscriber_policy_v3;
  t timestamptz; month_start timestamptz; month_end timestamptz; month_key date;
  user_used bigint; shared_used bigint; available bigint; seconds integer; stop_time timestamptz; founder_unlimited boolean;
begin
  if current_setting('transaction_isolation')<>'read committed' then
    return jsonb_build_object('allowed',false,'code','unsupported_isolation');
  end if;
  if p_user is null or p_lease is null then return jsonb_build_object('allowed',false,'code','invalid_request'); end if;
  perform pg_advisory_xact_lock(4367398801::bigint);
  select * into policy from public.converse_live_subscriber_policy_v3 where singleton;
  if not found or not policy.enabled then return jsonb_build_object('allowed',false,'code','subscriber_rollout_disabled'); end if;
  -- Paid membership and explicit eligible founder access are server-verified.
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
  founder_unlimited:=policy.include_founder and exists(select 1 from public.billing_entitlements e join public.converse_live_pilot_users_v1 u on u.user_id=e.user_id where e.user_id=p_user and e.founder and u.enabled);
  -- The owner may use aggregate usage as a monitoring threshold rather
  -- than a customer admission limit. Every reservation stays on the ledger.
  available:=least(case when founder_unlimited then floor(extract(epoch from month_end-t))::bigint else policy.monthly_user_seconds-user_used end,floor(extract(epoch from month_end-t))::bigint);
  if policy.shared_cap_enforced then
    available:=least(available,policy.monthly_shared_seconds-shared_used);
  end if;
  if available<45 then return jsonb_build_object('allowed',false,'code','live_allowance_reached'); end if;
  seconds:=least(90,available-15);
  stop_time:=t+seconds*interval '1 second';
  insert into public.converse_live_leases_v1(id,user_id,budget_month,created_at,stop_at,session_seconds,reserved_seconds,charged_seconds,subscriber_v3,concurrent_v4)
    values(p_lease,p_user,month_key,t,stop_time,seconds,seconds+15,seconds+15,true,true);
  -- This retains the v3 subscriber client contract. Do not send it to the existing v1 gateway (its
  -- validation and UI deliberately enforce the private 600-second balance).
  return jsonb_build_object('allowed',true,'budget_scope','subscriber','lease_id',p_lease,
    'session_seconds',seconds,'reserved_seconds',seconds+15,'stop_at',stop_time,
    'founder_unlimited',founder_unlimited,'user_remaining_seconds',case when founder_unlimited then null else policy.monthly_user_seconds-user_used-seconds-15 end,
    'shared_cap_enforced',policy.shared_cap_enforced,
    'shared_remaining_seconds',case when policy.shared_cap_enforced then policy.monthly_shared_seconds-shared_used-seconds-15 else null end);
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
    'shared_monthly_seconds',p.monthly_shared_seconds,'shared_warning_seconds',p.monthly_shared_seconds,'shared_cap_enforced',p.shared_cap_enforced,'founder_monthly_seconds',600,
    'enabled_paid_subscribers',(select count(*) from public.billing_entitlements b where b.subscription_status='active' and public.converse_live_subscriber_eligible_v6(b.user_id)),
    'eligible_founders',(select count(*) from public.billing_entitlements b where b.founder and public.converse_live_subscriber_eligible_v6(b.user_id)),
    'confirmed_seconds',l.confirmed_seconds,'reserved_seconds',l.reserved_seconds,
    'subscriber_confirmed_seconds',l.subscriber_confirmed_seconds,'subscriber_reserved_seconds',l.subscriber_reserved_seconds,
    'shared_remaining_seconds',case when p.shared_cap_enforced then greatest(0,p.monthly_shared_seconds-l.confirmed_seconds-l.reserved_seconds) else null end,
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
