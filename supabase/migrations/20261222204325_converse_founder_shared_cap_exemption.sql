-- Explicit owner-approved founder personal-cap exemption, bounded by the same
-- shared budget. Keep admission disabled until the endpoint is deployed.
begin;
select pg_advisory_xact_lock(4367398801::bigint);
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
  -- Founder is exempt from the personal cap, never the shared commitment or
  -- concurrent/account session safeguards.
  available:=least(case when founder_unlimited then policy.monthly_shared_seconds else policy.monthly_user_seconds-user_used end,policy.monthly_shared_seconds-shared_used,floor(extract(epoch from month_end-t))::bigint);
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
    'shared_remaining_seconds',policy.monthly_shared_seconds-shared_used-seconds-15);
end $$;
commit;
