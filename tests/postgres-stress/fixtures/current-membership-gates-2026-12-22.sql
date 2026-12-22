CREATE OR REPLACE FUNCTION public.consume_ai_service_usage(p_user uuid, p_service text, p_units integer DEFAULT 1)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  d date:=(now() at time zone 'UTC')::date;
  actor_key text;
  premium boolean:=false;
  cap integer;
  n integer;
begin
  if p_units is null or p_units<1 or p_units>24 then raise exception 'Invalid usage units'; end if;
  if p_service='public_speech' then
    if p_user is not null then raise exception 'Public preview must use the shared public budget'; end if;
    actor_key:='public-preview';
    cap:=200;
  else
    if p_user is null then raise exception 'Authentication required'; end if;
    actor_key:=p_user::text;
    select exists(select 1 from public.billing_entitlements
       where user_id=p_user and (founder or subscription_status in ('active','trialing'))) into premium;
    cap:=case p_service
      when 'pronunciation' then case when premium then 120 else 9 end
      when 'writing' then case when premium then 150 else 18 end
      when 'live_conversation' then case when premium then 40 else 4 end
      when 'live_conversation_lesson' then 3
      when 'live_conversation_extra' then 1
      when 'conversation_assessment' then case when premium then 80 else 12 end
      when 'speech_generation' then case when premium then 600 else 60 end
      when 'personalization' then case when premium then 60 else 6 end
      else null end;
    if cap is null then raise exception 'Unknown AI service'; end if;
  end if;
  if p_units<=cap then
    insert into public.ai_service_daily_usage(actor,day,service,used) values(actor_key,d,p_service,p_units)
    on conflict(actor,day,service) do update
      set used=public.ai_service_daily_usage.used+excluded.used
      where public.ai_service_daily_usage.used+excluded.used<=cap
    returning used into n;
  end if;
  if n is null then
    select used into n from public.ai_service_daily_usage where actor=actor_key and day=d and service=p_service;
    return jsonb_build_object('allowed',false,'service',p_service,'day',d,'limit',cap,'remaining',greatest(0,cap-coalesce(n,0)),'is_premium',premium);
  end if;
  return jsonb_build_object('allowed',true,'service',p_service,'day',d,'limit',cap,'remaining',greatest(0,cap-n),'is_premium',premium);
end;
$function$;

CREATE OR REPLACE FUNCTION public.consume_live_conversation_usage(p_user uuid, p_mode text, p_lesson_id text DEFAULT NULL::text, p_situation text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  d date:=(now() at time zone 'UTC')::date;
  premium boolean;
  chosen text;
  claimed integer;
  q jsonb;
begin
  if p_user is null then raise exception 'Authentication required'; end if;
  if p_mode is null or p_mode not in ('lesson','practice','assessment') then raise exception 'Invalid conversation mode'; end if;
  select exists(select 1 from public.billing_entitlements where user_id=p_user and (founder or subscription_status in ('active','trialing'))) into premium;
  if premium then
    return public.consume_ai_service_usage(p_user,'live_conversation',1)||jsonb_build_object('bucket','premium');
  end if;

  if p_mode='lesson' then
    -- Prefer the explicit ID; only allow an unfinished, owned lesson.
    if p_lesson_id is not null and char_length(p_lesson_id) between 1 and 128 then
      if exists(select 1 from public.lesson_generation_requests where user_id=p_user and status='completed' and result->>'id'=p_lesson_id)
         or exists(select 1 from public.generated_lessons where user_id=p_user and id=p_lesson_id) then chosen:=p_lesson_id; end if;
    elsif p_lesson_id is null and nullif(p_situation,'') is not null then
      -- Compatibility for older installed app versions that omit lesson ID.
      select r.result->>'id' into chosen from public.lesson_generation_requests r
        where r.user_id=p_user and r.status='completed' and nullif(r.result->'opiScenario'->>'situationEn','') is not null
          and strpos(left(p_situation,1200), r.result->'opiScenario'->>'situationEn')>0
          and not exists(select 1 from public.learner_generated_attempts a where a.user_id=p_user and a.lesson_id=r.result->>'id')
        order by r.updated_at desc limit 1;
      if chosen is null then
        select g.id into chosen from public.generated_lessons g
          where g.user_id=p_user and nullif(g.lesson_data->'opiScenario'->>'situationEn','') is not null
            and strpos(left(p_situation,1200),g.lesson_data->'opiScenario'->>'situationEn')>0
            and not exists(select 1 from public.learner_generated_attempts a where a.user_id=p_user and a.lesson_id=g.id)
          order by g.created_at desc limit 1;
      end if;
    end if;
    if chosen is not null and not exists(select 1 from public.learner_generated_attempts where user_id=p_user and lesson_id=chosen) then
      insert into public.lesson_speaking_daily_claims(user_id,day,lesson_id) values(p_user,d,chosen)
        on conflict do nothing;
      get diagnostics claimed=row_count;
      if claimed=1 then
        q:=public.consume_ai_service_usage(p_user,'live_conversation_lesson',1);
        if (q->>'allowed')::boolean then return q||jsonb_build_object('bucket','lesson'); end if;
        delete from public.lesson_speaking_daily_claims where user_id=p_user and day=d and lesson_id=chosen;
      end if;
    end if;
  end if;
  -- One extra conversation/retry/replay/cumulative assessment per day.
  return public.consume_ai_service_usage(p_user,'live_conversation_extra',1)||jsonb_build_object('bucket','extra');
end;
$function$;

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
$function$;

CREATE OR REPLACE FUNCTION public.converse_live_subscriber_eligible_v6(p_user uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select coalesce(exists(
  select 1 from public.billing_entitlements e cross join public.converse_live_subscriber_policy_v3 p
  where p.singleton and e.user_id=p_user
   and not exists(select 1 from public.converse_live_subscriber_users_v3 u where u.user_id=p_user and not u.enabled)
   and ((e.subscription_status='active' and (p.all_active_subscribers or exists(select 1 from public.converse_live_subscriber_users_v3 u where u.user_id=p_user and u.enabled)))
     or (p.include_founder and e.founder and exists(select 1 from public.converse_live_pilot_users_v1 u where u.user_id=p_user and u.enabled)))
 ),false);
$function$;

CREATE OR REPLACE FUNCTION public.lesson_generation_quota(p_user uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  d date := (now() at time zone 'UTC')::date;
  n integer;
  premium boolean;
  expired record;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user::text,0));
  for expired in
    with stale as (
      update public.lesson_generation_requests
      set status='failed', updated_at=now()
      where user_id=p_user and status='pending' and updated_at < now()-interval '15 minutes'
      returning day, charged
    )
    select day, count(*)::integer as amount from stale where charged group by day
  loop
    update public.billing_daily_usage set used=greatest(0,used-expired.amount)
      where user_id=p_user and day=expired.day;
  end loop;
  select exists(select 1 from public.billing_entitlements
    where user_id=p_user and (founder or subscription_status in ('active','trialing'))) into premium;
  select used into n from public.billing_daily_usage where user_id=p_user and day=d;
  return jsonb_build_object('day',d,'remaining',case when premium then null else 3-coalesce(n,0) end,'is_premium',premium);
end;
$function$;

CREATE OR REPLACE FUNCTION public.lesson_voice_start_v1(p_user uuid, p_level text, p_lesson_id text, p_situation text, p_objective text, p_target text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  q jsonb; s public.lesson_voice_sessions_v1; premium boolean; daily_cap integer; used integer;
begin
  if p_user is null or p_level is null or p_level not in ('A1','A2','B1','B2','C1','C2')
    or p_lesson_id is null or char_length(p_lesson_id) not between 1 and 128
    or p_situation is null or char_length(p_situation) not between 1 and 900
    or p_objective is null or char_length(p_objective)>300 or p_target is null or char_length(p_target)>250 then
    raise exception 'Invalid lesson voice request';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user::text,90620));
  select exists(select 1 from public.billing_entitlements where user_id=p_user and (founder or subscription_status in ('active','trialing'))) into premium;
  daily_cap:=case when premium then 120 else 32 end;
  select coalesce(sum(turns),0)::integer into used from public.lesson_voice_sessions_v1
    where user_id=p_user and (created_at at time zone 'UTC')::date=(now() at time zone 'UTC')::date;
  if used>=daily_cap then
    return jsonb_build_object('allowed',false,'code','ai_daily_limit','is_premium',premium,'remaining',0,'limit',daily_cap);
  end if;
  -- Same entitlement/owned lesson claim logic and retry allowance as GPT-Live.
  q:=public.consume_live_conversation_usage(p_user,'lesson',p_lesson_id,p_situation);
  if not coalesce((q->>'allowed')::boolean,false) then return q; end if;
  premium:=coalesce((q->>'is_premium')::boolean,false);
  update public.lesson_voice_sessions_v1 set expires_at=least(expires_at,now()) where user_id=p_user and expires_at>now();
  delete from public.lesson_voice_sessions_v1 where user_id=p_user and created_at<now()-interval '2 days';
  insert into public.lesson_voice_sessions_v1(user_id,lesson_id,level,situation,objective,target,expires_at,turn_limit,daily_limit)
    values(p_user,p_lesson_id,p_level,p_situation,p_objective,p_target,
      now()+case when premium then interval '10 minutes' else interval '4 minutes' end,
      case when premium then 12 else 8 end,case when premium then 120 else 32 end)
      returning * into s;
  return q||jsonb_build_object('session_id',s.id,'seconds',case when premium then 600 else 240 end,'turn_limit',least(s.turn_limit,s.daily_limit-used));
end $function$;

CREATE OR REPLACE FUNCTION public.reserve_lesson_generation(p_user uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$ declare n integer; begin if exists(select 1 from public.billing_entitlements where user_id=p_user and (founder or subscription_status in ('active','trialing'))) then return true; end if; insert into public.billing_daily_usage(user_id,day,used) values(p_user,(now() at time zone 'UTC')::date,1) on conflict(user_id,day) do update set used=billing_daily_usage.used+1 where billing_daily_usage.used<3 returning used into n; return n is not null; end; $function$;

