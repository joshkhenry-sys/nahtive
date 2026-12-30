CREATE OR REPLACE FUNCTION public.converse_live_operations_snapshot_v5()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
    'shared_monthly_seconds',p.monthly_shared_seconds,'shared_warning_seconds',p.monthly_shared_seconds,'shared_cap_enforced',p.shared_cap_enforced,'founder_unlimited',p.include_founder and exists(select 1 from public.billing_entitlements b where b.founder and public.converse_live_subscriber_eligible_v6(b.user_id)), 'founder_monthly_seconds',null::integer,
    'enabled_paid_subscribers',(select count(*) from public.billing_entitlements b where b.subscription_status='active' and public.converse_live_subscriber_eligible_v6(b.user_id)),
    'eligible_founders',(select count(*) from public.billing_entitlements b where b.founder and public.converse_live_subscriber_eligible_v6(b.user_id)),
    'confirmed_seconds',l.confirmed_seconds,'reserved_seconds',l.reserved_seconds,
    'subscriber_confirmed_seconds',l.subscriber_confirmed_seconds,'subscriber_reserved_seconds',l.subscriber_reserved_seconds,
    'shared_remaining_seconds',case when p.shared_cap_enforced then greatest(0,p.monthly_shared_seconds-l.confirmed_seconds-l.reserved_seconds) else null end,
    'founder_remaining_seconds',null::bigint,
    'pending_total',l.pending_total,'fresh_starting',l.fresh_starting,'fresh_bound',l.fresh_bound,
    'uncertain_pending',l.uncertain_pending,'prior_month_pending',l.prior_month_pending,'legacy_pending',l.legacy_pending,
    'overruns_all_time',l.overruns_all_time,'overrun_seconds_month',l.overrun_seconds_month,
    'sessions_month',l.sessions_month,'confirmed_sessions_month',l.confirmed_sessions_month,
    'oldest_pending_seconds',l.oldest_pending_seconds)
  from public.converse_live_subscriber_policy_v3 p cross join ledger l cross join clock c
  where p.singleton;
$function$
;
DO $check$ DECLARE s jsonb; BEGIN s:=public.converse_live_operations_snapshot_v5(); IF s IS NULL OR NOT (s ? 'founder_unlimited') OR s->'founder_monthly_seconds' IS DISTINCT FROM 'null'::jsonb OR s->'founder_remaining_seconds' IS DISTINCT FROM 'null'::jsonb THEN RAISE EXCEPTION 'Founder monitoring regression'; END IF; IF has_function_privilege('anon','public.converse_live_operations_snapshot_v5()','EXECUTE') OR has_function_privilege('authenticated','public.converse_live_operations_snapshot_v5()','EXECUTE') THEN RAISE EXCEPTION 'Snapshot exposed'; END IF; END $check$;