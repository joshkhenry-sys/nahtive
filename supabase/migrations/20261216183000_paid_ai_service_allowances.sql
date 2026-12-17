-- Shared, account-level paid AI usage ledger. No quotas can be modified by clients.
create table if not exists public.ai_service_daily_usage (
  actor text not null,
  day date not null,
  service text not null check(service in ('pronunciation','writing','live_conversation','conversation_assessment','speech_generation','personalization','public_speech')),
  used integer not null check(used >= 0),
  primary key(actor,day,service)
);
alter table public.ai_service_daily_usage enable row level security;
revoke all on public.ai_service_daily_usage from public, anon, authenticated;
grant select,insert,update,delete on public.ai_service_daily_usage to service_role;

create or replace function public.consume_ai_service_usage(p_user uuid,p_service text,p_units integer default 1)
returns jsonb language plpgsql set search_path='' as $$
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
      when 'pronunciation' then case when premium then 120 else 12 end
      when 'writing' then case when premium then 150 else 18 end
      when 'live_conversation' then case when premium then 40 else 6 end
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
$$;
revoke all on function public.consume_ai_service_usage(uuid,text,integer) from public, anon, authenticated;
grant execute on function public.consume_ai_service_usage(uuid,text,integer) to service_role;
