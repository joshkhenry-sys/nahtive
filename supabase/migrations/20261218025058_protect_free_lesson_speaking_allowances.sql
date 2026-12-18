-- Protected lesson starts and extra/replay starts are separate for Free.
-- Premium retains a single shared 40-session allowance.
alter table public.ai_service_daily_usage drop constraint ai_service_daily_usage_service_check;
alter table public.ai_service_daily_usage add constraint ai_service_daily_usage_service_check
  check (service in ('pronunciation','writing','live_conversation','live_conversation_lesson','live_conversation_extra','conversation_assessment','speech_generation','personalization','public_speech'));

create table if not exists public.lesson_speaking_daily_claims(
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  lesson_id text not null check (char_length(lesson_id) between 1 and 128),
  primary key(user_id,day,lesson_id)
);
alter table public.lesson_speaking_daily_claims enable row level security;
revoke all on table public.lesson_speaking_daily_claims from public, anon, authenticated;
grant select, insert, delete on public.lesson_speaking_daily_claims to service_role;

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

revoke all on function public.consume_ai_service_usage(uuid,text,integer) from public, anon, authenticated;
grant execute on function public.consume_ai_service_usage(uuid,text,integer) to service_role;

create or replace function public.consume_live_conversation_usage(p_user uuid,p_mode text,p_lesson_id text default null,p_situation text default null)
returns jsonb
language plpgsql
security invoker
set search_path to ''
as $function$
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
revoke all on function public.consume_live_conversation_usage(uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.consume_live_conversation_usage(uuid,text,text,text) to service_role;
