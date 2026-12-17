-- Server-owned daily generation reservations, independent of device storage.
-- No client role can call these functions or modify the usage ledger.
create table if not exists public.lesson_generation_requests (
  user_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  day date not null,
  charged boolean not null,
  status text not null check (status in ('pending','completed','failed')),
  result jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, request_id)
);
alter table public.lesson_generation_requests enable row level security;
revoke all on public.lesson_generation_requests from public, anon, authenticated;
grant select, insert, update, delete on public.lesson_generation_requests to service_role;
create index if not exists lesson_generation_requests_pending_idx
on public.lesson_generation_requests (user_id, updated_at) where status = 'pending';

-- Account-local lock guards reservations, expiry, and refunds from racing.
create or replace function public.lesson_generation_quota(p_user uuid)
returns jsonb language plpgsql set search_path = '' as $$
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
$$;

create or replace function public.reserve_lesson_generation_v2(p_user uuid,p_request uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare
  q jsonb;
  previous public.lesson_generation_requests%rowtype;
  d date := (now() at time zone 'UTC')::date;
  paid boolean;
  n integer;
begin
  q := public.lesson_generation_quota(p_user);
  select * into previous from public.lesson_generation_requests where user_id=p_user and request_id=p_request;
  if found and previous.status='completed' then
    return jsonb_build_object('status','completed','lesson',previous.result,'quota',q);
  elsif found and previous.status='pending' then
    return jsonb_build_object('status','in_progress','quota',q);
  end if;
  paid := (q->>'is_premium')::boolean;
  if not paid then
    insert into public.billing_daily_usage(user_id,day,used) values(p_user,d,1)
      on conflict(user_id,day) do update set used=public.billing_daily_usage.used+1
      where public.billing_daily_usage.used<3 returning used into n;
    if n is null then
      return jsonb_build_object('status','limit','quota',q);
    end if;
  end if;
  insert into public.lesson_generation_requests(user_id,request_id,day,charged,status,result,updated_at)
    values(p_user,p_request,d,not paid,'pending',null,now())
    on conflict(user_id,request_id) do update
      set day=excluded.day,charged=excluded.charged,status='pending',result=null,updated_at=now();
  return jsonb_build_object('status','reserved','quota',public.lesson_generation_quota(p_user));
end;
$$;

create or replace function public.finish_lesson_generation_v2(p_user uuid,p_request uuid,p_success boolean,p_result jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  r public.lesson_generation_requests%rowtype;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user::text,0));
  select * into r from public.lesson_generation_requests where user_id=p_user and request_id=p_request;
  if not found then
    return jsonb_build_object('status','missing','quota',public.lesson_generation_quota(p_user));
  end if;
  if r.status='pending' then
    if p_success and p_result is not null then
      update public.lesson_generation_requests set status='completed',result=p_result,updated_at=now()
        where user_id=p_user and request_id=p_request;
      r.status := 'completed';
    else
      update public.lesson_generation_requests set status='failed',result=null,updated_at=now()
        where user_id=p_user and request_id=p_request;
      if r.charged then
        update public.billing_daily_usage set used=greatest(used-1,0)
          where user_id=p_user and day=r.day;
      end if;
      r.status := 'failed';
    end if;
  end if;
  return jsonb_build_object('status',r.status,'quota',public.lesson_generation_quota(p_user));
end;
$$;

revoke all on function public.lesson_generation_quota(uuid) from public, anon, authenticated;
revoke all on function public.reserve_lesson_generation_v2(uuid,uuid) from public, anon, authenticated;
revoke all on function public.finish_lesson_generation_v2(uuid,uuid,boolean,jsonb) from public, anon, authenticated;
grant execute on function public.lesson_generation_quota(uuid) to service_role;
grant execute on function public.reserve_lesson_generation_v2(uuid,uuid) to service_role;
grant execute on function public.finish_lesson_generation_v2(uuid,uuid,boolean,jsonb) to service_role;

-- Preserve today's previously saved free generations at cutover. Do not reset existing usage.
insert into public.billing_daily_usage(user_id,day,used)
select l.user_id,(now() at time zone 'UTC')::date,least(count(*)::integer,3)
from public.generated_lessons l
where l.created_at >= date_trunc('day',now() at time zone 'UTC') at time zone 'UTC'
and not exists(select 1 from public.billing_entitlements e where e.user_id=l.user_id
  and (e.founder or e.subscription_status in ('active','trialing')))
group by l.user_id
on conflict (user_id,day) do update set used=greatest(public.billing_daily_usage.used,excluded.used);
