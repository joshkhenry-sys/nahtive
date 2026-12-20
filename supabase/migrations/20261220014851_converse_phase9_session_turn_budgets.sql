-- Isolated Converse turn accounting. No transcript or recordings are stored.
create table public.converse_sessions_v1 (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  level text not null check (level in ('A1','A2','B1','B2','C1','C2')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  turns integer not null default 0 check (turns>=0),
  turn_limit integer not null check (turn_limit in (12,30)),
  daily_limit integer not null check (daily_limit in (12,120))
);
create index converse_sessions_v1_user_created on public.converse_sessions_v1(user_id,created_at);
alter table public.converse_sessions_v1 enable row level security;
revoke all on public.converse_sessions_v1 from public, anon, authenticated;
grant select,insert,update,delete on public.converse_sessions_v1 to service_role;
create or replace function public.converse_start_v1(p_user uuid,p_level text)
returns jsonb language plpgsql set search_path='' as $$
declare q jsonb; s public.converse_sessions_v1; premium boolean;
begin
  if p_user is null or p_level is null or p_level not in ('A1','A2','B1','B2','C1','C2') then raise exception 'Invalid request'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user::text,90619));
  q:=public.consume_live_conversation_usage(p_user,'practice',null,'Open Spanish conversation');
  if not coalesce((q->>'allowed')::boolean,false) then return q; end if;
  premium:=coalesce((q->>'is_premium')::boolean,false);
  -- Expire older sessions for this account; keep today's counters until UTC reset.
  update public.converse_sessions_v1 set expires_at=least(expires_at,now()) where user_id=p_user and expires_at>now();
  delete from public.converse_sessions_v1 where user_id=p_user and created_at<now()-interval '2 days';
  insert into public.converse_sessions_v1(user_id,level,expires_at,turn_limit,daily_limit)
    values(p_user,p_level,now()+case when premium then interval '10 minutes' else interval '4 minutes' end,
    case when premium then 30 else 12 end,case when premium then 120 else 12 end)
    returning * into s;
  return q||jsonb_build_object('session_id',s.id,'seconds',case when premium then 600 else 240 end,'turn_limit',s.turn_limit);
end $$;
create or replace function public.converse_reserve_turn_v1(p_user uuid,p_session uuid)
returns jsonb language plpgsql set search_path='' as $$
declare s public.converse_sessions_v1; used integer;
begin
  if p_user is null or p_session is null then return jsonb_build_object('allowed',false,'code','session_ended'); end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user::text,90619));
  select * into s from public.converse_sessions_v1 where id=p_session and user_id=p_user for update;
  if not found or s.expires_at<=now() then return jsonb_build_object('allowed',false,'code','session_ended'); end if;
  -- Count sessions by creation day. Sessions cannot bypass the bound by overlapping midnight.
  select coalesce(sum(turns),0)::integer into used from public.converse_sessions_v1
    where user_id=p_user and (created_at at time zone 'UTC')::date=(s.created_at at time zone 'UTC')::date;
  if s.turns>=s.turn_limit or used>=s.daily_limit then return jsonb_build_object('allowed',false,'code','turn_limit'); end if;
  update public.converse_sessions_v1 set turns=turns+1 where id=s.id;
  return jsonb_build_object('allowed',true,'level',s.level,'remaining',least(s.turn_limit-s.turns-1,s.daily_limit-used-1));
end $$;
revoke all on function public.converse_start_v1(uuid,text), public.converse_reserve_turn_v1(uuid,uuid) from public,anon,authenticated;
grant execute on function public.converse_start_v1(uuid,text),public.converse_reserve_turn_v1(uuid,uuid) to service_role;
