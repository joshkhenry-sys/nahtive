-- STAGING ONLY. Apply after phase-7-2-native-subscription-candidate.sql in
-- isolated testing; provider verification and real store settings are not live.
begin;
create table public.native_store_access_policy_v1 (
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false
);
insert into public.native_store_access_policy_v1(singleton,enabled) values(true,false);
alter table public.native_store_access_policy_v1 enable row level security;
revoke all on public.native_store_access_policy_v1 from public,anon,authenticated,service_role;
grant select on public.native_store_access_policy_v1 to service_role;

-- The effective result is a projection, not a rewrite of provider records.
-- Native access is default-off, active production observations only; a
-- Stripe cancellation cannot erase valid Apple/Google or Founder access.
create view public.billing_effective_entitlements_v1 with (security_invoker=true) as
with active_native as (
 select m.user_id,bool_or(m.provider='apple') as apple_active,bool_or(m.provider='google') as google_active
 from public.native_store_memberships_v1 m
 join public.native_store_products_v1 p using(provider,environment,product_id)
 cross join public.native_store_access_policy_v1 a
 where a.singleton and a.enabled and p.enabled and m.environment='production' and m.status='active' and m.access_until>statement_timestamp()
 group by m.user_id
)
select coalesce(b.user_id,n.user_id) as user_id,
 coalesce(b.founder,false) as founder,
 case when coalesce(n.apple_active,false) or coalesce(n.google_active,false) then 'active' else coalesce(b.subscription_status,'none') end as subscription_status,
 coalesce(b.subscription_status='active',false) as stripe_active,
 coalesce(b.subscription_status='trialing',false) as stripe_trialing,
 coalesce(n.apple_active,false) as apple_active,
 coalesce(n.google_active,false) as google_active,
 coalesce(b.stripe_customer_id is not null,false) as has_stripe_customer
from public.billing_entitlements b full outer join active_native n on n.user_id=b.user_id;
revoke all on public.billing_effective_entitlements_v1 from public,anon,authenticated,service_role;
grant select on public.billing_effective_entitlements_v1 to service_role;

-- Only service role can query arbitrary user IDs. The proposed membership
-- endpoint derives p_user from a verified auth session, never the request body.
create function public.billing_membership_v1(p_user uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object(
  'founder',coalesce(e.founder,false),
  'subscription_status',coalesce(e.subscription_status,'none'),
  'premium',coalesce(e.founder or e.subscription_status in ('active','trialing'),false),
  'has_stripe_customer',coalesce(e.has_stripe_customer,false),
  'stripe_active',coalesce(e.stripe_active,false),'stripe_trialing',coalesce(e.stripe_trialing,false),
  'apple_active',coalesce(e.apple_active,false),'google_active',coalesce(e.google_active,false)
 )
 from (select p_user as uid) q left join public.billing_effective_entitlements_v1 e on e.user_id=q.uid;
$$;
revoke all on function public.billing_membership_v1(uuid) from public,anon,authenticated,service_role;
grant execute on function public.billing_membership_v1(uuid) to service_role;

-- Account-level checkout intent protects against concurrent checkout across
-- devices and providers. It never grants Premium. An unresolved checkout is
-- not abandoned merely because a client disconnects or time passes.
create table public.billing_purchase_intents_v1 (
 request_id uuid primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 provider text not null check(provider in ('stripe','apple','google')),
 created_at timestamptz not null default now(),
 resolved_at timestamptz,
 outcome text check(outcome in ('paid','canceled','expired','not_created')),
 check((resolved_at is null)=(outcome is null))
);
create unique index billing_purchase_intents_v1_pending_user on public.billing_purchase_intents_v1(user_id) where resolved_at is null;
alter table public.billing_purchase_intents_v1 enable row level security;
revoke all on public.billing_purchase_intents_v1 from public,anon,authenticated,service_role;
grant select,insert,update on public.billing_purchase_intents_v1 to service_role;

create function public.billing_begin_purchase_v1(p_user uuid,p_provider text,p_request uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if current_setting('transaction_isolation')<>'read committed' then return jsonb_build_object('allowed',false,'code','unsupported_isolation'); end if;
 if p_user is null or p_request is null or p_provider is null or p_provider not in ('stripe','apple','google') then return jsonb_build_object('allowed',false,'code','invalid_purchase_request'); end if;
 perform pg_advisory_xact_lock(hashtextextended('nahtive:purchase:'||p_user::text,0));
 if p_provider in ('apple','google') and not exists(select 1 from public.native_store_access_policy_v1 a cross join public.native_store_products_v1 p where a.singleton and a.enabled and p.provider=p_provider and p.environment='production' and p.enabled)
 then return jsonb_build_object('allowed',false,'code','native_store_disabled'); end if;
 if exists(select 1 from public.billing_effective_entitlements_v1 e where e.user_id=p_user and (e.founder or e.subscription_status in ('active','trialing')))
 or exists(select 1 from public.billing_entitlements b where b.user_id=p_user and b.stripe_subscription_id is not null and b.subscription_status not in ('canceled','incomplete_expired'))
 then return jsonb_build_object('allowed',false,'code','existing_membership'); end if;
 if exists(select 1 from public.native_store_memberships_v1 m join public.native_store_products_v1 p using(provider,environment,product_id)
 cross join public.native_store_access_policy_v1 a where a.singleton and a.enabled and p.enabled and m.user_id=p_user and m.environment='production' and m.status='pending')
 then return jsonb_build_object('allowed',false,'code','store_purchase_pending'); end if;
 if exists(select 1 from public.billing_purchase_intents_v1 i where i.request_id=p_request or (i.user_id=p_user and i.resolved_at is null))
 then return jsonb_build_object('allowed',false,'code','purchase_in_progress'); end if;
 insert into public.billing_purchase_intents_v1(request_id,user_id,provider) values(p_request,p_user,p_provider);
 return jsonb_build_object('allowed',true,'code','purchase_reserved');
exception when unique_violation then return jsonb_build_object('allowed',false,'code','purchase_in_progress');
end $$;

-- Only a trusted backend with independently verified terminal evidence may
-- call this. A client "cancel" or timeout is NOT terminal evidence. Provider
-- initiation and status adapters must be wired before enabling production use.
create function public.billing_resolve_purchase_v1(p_user uuid,p_request uuid,p_outcome text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r public.billing_purchase_intents_v1;
begin
 if current_setting('transaction_isolation')<>'read committed' then return jsonb_build_object('ok',false,'code','unsupported_isolation'); end if;
 if p_user is null or p_request is null or p_outcome is null or p_outcome not in ('paid','canceled','expired','not_created')
 then return jsonb_build_object('ok',false,'code','invalid_purchase_resolution'); end if;
 perform pg_advisory_xact_lock(hashtextextended('nahtive:purchase:'||p_user::text,0));
 select * into r from public.billing_purchase_intents_v1 i where i.request_id=p_request and i.user_id=p_user for update;
 if not found then return jsonb_build_object('ok',false,'code','purchase_unknown'); end if;
 if r.resolved_at is not null then return jsonb_build_object('ok',r.outcome=p_outcome,'code','already_resolved'); end if;
 -- Never clear a paid intent before the corresponding membership has been
 -- recorded. Stripe and store notifications remain authoritative.
 if p_outcome='paid' and not exists(select 1 from public.billing_effective_entitlements_v1 e where e.user_id=p_user and
 ((r.provider='stripe' and (e.stripe_active or e.stripe_trialing)) or (r.provider='apple' and e.apple_active) or (r.provider='google' and e.google_active)))
 then return jsonb_build_object('ok',false,'code','payment_not_recorded'); end if;
 update public.billing_purchase_intents_v1 i set resolved_at=clock_timestamp(),outcome=p_outcome where i.request_id=p_request;
 return jsonb_build_object('ok',true,'code','purchase_resolved');
end $$;
revoke all on function public.billing_begin_purchase_v1(uuid,text,uuid),public.billing_resolve_purchase_v1(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.billing_begin_purchase_v1(uuid,text,uuid),public.billing_resolve_purchase_v1(uuid,uuid,text) to service_role;
-- Reviewed core-gate replacements follow. Existing Stripe webhook and
-- legacy founder route still read/write the underlying source table.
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
    select exists(select 1 from public.billing_effective_entitlements_v1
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
  select exists(select 1 from public.billing_effective_entitlements_v1 where user_id=p_user and (founder or subscription_status in ('active','trialing'))) into premium;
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
    'enabled_paid_subscribers',(select count(*) from public.billing_effective_entitlements_v1 b where b.subscription_status='active' and public.converse_live_subscriber_eligible_v6(b.user_id)),
    'eligible_founders',(select count(*) from public.billing_effective_entitlements_v1 b where b.founder and public.converse_live_subscriber_eligible_v6(b.user_id)),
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
  select 1 from public.billing_effective_entitlements_v1 e cross join public.converse_live_subscriber_policy_v3 p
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
  select exists(select 1 from public.billing_effective_entitlements_v1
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
  select exists(select 1 from public.billing_effective_entitlements_v1 where user_id=p_user and (founder or subscription_status in ('active','trialing'))) into premium;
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
AS $function$ declare n integer; begin if exists(select 1 from public.billing_effective_entitlements_v1 where user_id=p_user and (founder or subscription_status in ('active','trialing'))) then return true; end if; insert into public.billing_daily_usage(user_id,day,used) values(p_user,(now() at time zone 'UTC')::date,1) on conflict(user_id,day) do update set used=billing_daily_usage.used+1 where billing_daily_usage.used<3 returning used into n; return n is not null; end; $function$;
create or replace function public.native_store_record_verified_v1(
 p_provider text,p_environment text,p_product text,p_purchase_key text,p_user uuid,
 p_status text,p_access_until timestamptz,p_observed_at timestamptz
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare prior public.native_store_memberships_v1;
begin
 if current_setting('transaction_isolation')<>'read committed' then return jsonb_build_object('ok',false,'code','unsupported_isolation'); end if;
 if p_user is null or p_provider is null or p_provider not in ('apple','google')
 or p_environment is null or p_environment not in ('sandbox','production') or p_product is null or length(p_product) not between 1 and 128
 or p_purchase_key is null or p_purchase_key !~ '^[a-f0-9]{64}$'
 or p_status is null or p_status not in ('active','expired','revoked','pending')
 or p_access_until is null or not isfinite(p_access_until) or p_observed_at is null or not isfinite(p_observed_at)
 or p_observed_at>clock_timestamp()+interval '10 seconds' then
  return jsonb_build_object('ok',false,'code','invalid_store_observation');
 end if;
 if not exists(select 1 from public.native_store_products_v1 p where p.provider=p_provider and p.environment=p_environment and p.product_id=p_product and p.enabled) then
  return jsonb_build_object('ok',false,'code','store_product_not_enabled');
 end if;
 -- Share the account lock with checkout reservation before taking the
 -- purchase lock. This serializes verified restore versus new checkout.
 perform pg_advisory_xact_lock(hashtextextended('nahtive:purchase:'||p_user::text,0));
 -- Serialize observations of one purchase; the unique constraint independently
 -- prevents duplicate ownership. Never reassign a purchase on restore.
 perform pg_advisory_xact_lock(hashtextextended('nahtive_store_v1:'||p_provider||':'||p_environment||':'||p_purchase_key,0));
 select * into prior from public.native_store_memberships_v1 m where m.provider=p_provider and m.environment=p_environment and m.purchase_key=p_purchase_key for update;
 if found then
  if prior.user_id<>p_user or prior.product_id<>p_product then return jsonb_build_object('ok',false,'code','store_ownership_conflict'); end if;
  if prior.observed_at>p_observed_at then return jsonb_build_object('ok',false,'code','stale_store_observation'); end if;
  if prior.observed_at=p_observed_at then
   return jsonb_build_object('ok',prior.status=p_status and prior.access_until=p_access_until,'code','duplicate_store_observation');
  end if;
  update public.native_store_memberships_v1 m set status=p_status,access_until=p_access_until,observed_at=p_observed_at where m.provider=p_provider and m.environment=p_environment and m.purchase_key=p_purchase_key;
 else
  insert into public.native_store_memberships_v1(provider,environment,product_id,purchase_key,user_id,status,access_until,observed_at)
   values(p_provider,p_environment,p_product,p_purchase_key,p_user,p_status,p_access_until,p_observed_at);
 end if;
 return jsonb_build_object('ok',true,'code','verified_observation_recorded');
end $$;
commit;
