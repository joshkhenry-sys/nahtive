-- Stage 5 lesson voice sessions: independent turn limits; existing lesson allowance remains authoritative.
create table public.lesson_voice_sessions_v1 (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  lesson_id text not null check (char_length(lesson_id) between 1 and 128),
  level text not null check (level in ('A1','A2','B1','B2','C1','C2')),
  situation text not null check (char_length(situation) between 1 and 900),
  objective text not null check (char_length(objective)<=300),
  target text not null check (char_length(target)<=250),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  turns integer not null default 0 check (turns>=0),
  turn_limit integer not null check (turn_limit in (8,12)),
  daily_limit integer not null check (daily_limit in (32,120))
);
create index lesson_voice_sessions_v1_user_created on public.lesson_voice_sessions_v1(user_id,created_at);
alter table public.lesson_voice_sessions_v1 enable row level security;
revoke all on public.lesson_voice_sessions_v1 from public,anon,authenticated;
grant select,insert,update,delete on public.lesson_voice_sessions_v1 to service_role;

create or replace function public.lesson_voice_start_v1(p_user uuid,p_level text,p_lesson_id text,p_situation text,p_objective text,p_target text)
returns jsonb language plpgsql set search_path='' as $$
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
end $$;

create or replace function public.lesson_voice_reserve_turn_v1(p_user uuid,p_session uuid)
returns jsonb language plpgsql set search_path='' as $$
declare s public.lesson_voice_sessions_v1; used integer;
begin
  if p_user is null or p_session is null then return jsonb_build_object('allowed',false,'code','session_ended'); end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user::text,90620));
  select * into s from public.lesson_voice_sessions_v1 where id=p_session and user_id=p_user for update;
  if not found or s.expires_at<=now() then return jsonb_build_object('allowed',false,'code','session_ended'); end if;
  select coalesce(sum(turns),0)::integer into used from public.lesson_voice_sessions_v1
    where user_id=p_user and (created_at at time zone 'UTC')::date=(s.created_at at time zone 'UTC')::date;
  if s.turns>=s.turn_limit or used>=s.daily_limit then return jsonb_build_object('allowed',false,'code','turn_limit'); end if;
  update public.lesson_voice_sessions_v1 set turns=turns+1 where id=s.id;
  return jsonb_build_object('allowed',true,'level',s.level,'situation',s.situation,'objective',s.objective,'target',s.target,
    'remaining',least(s.turn_limit-s.turns-1,s.daily_limit-used-1));
end $$;
revoke all on function public.lesson_voice_start_v1(uuid,text,text,text,text,text),public.lesson_voice_reserve_turn_v1(uuid,uuid) from public,anon,authenticated;
grant execute on function public.lesson_voice_start_v1(uuid,text,text,text,text,text),public.lesson_voice_reserve_turn_v1(uuid,uuid) to service_role;
