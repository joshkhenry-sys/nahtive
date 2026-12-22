-- Founder compatibility for previously installed native apps.
-- Keep real usage accounting and legacy exclusivity; never reset/delete usage.
begin;
select pg_advisory_xact_lock(4367398801::bigint);
alter table public.converse_live_leases_v1 add column legacy_founder_compat boolean not null default false;
alter table public.converse_live_leases_v1 add constraint converse_legacy_founder_scope_check check(not legacy_founder_compat or not subscriber_v3);
create or replace function public.converse_live_reserve_v1(p_user uuid,p_lease uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  t timestamptz; month_start timestamptz; month_end timestamptz; month_key date;
  user_used bigint; pilot_used bigint; available bigint; seconds integer; stop_time timestamptz; policy public.converse_live_subscriber_policy_v3; founder_account boolean; founder_compat boolean;
begin
  if current_setting('transaction_isolation')<>'read committed' then
    return jsonb_build_object('allowed',false,'code','unsupported_isolation');
  end if;
  if p_user is null or p_lease is null then return jsonb_build_object('allowed',false,'code','invalid_request'); end if;
  -- One pilot-wide transaction lock, including reconciliation. A database
  -- uniqueness constraint independently prevents simultaneous pending leases.
  perform pg_advisory_xact_lock(4367398801::bigint);
  if not exists(select 1 from public.converse_live_pilot_users_v1 where user_id=p_user and enabled)
     or not exists(select 1 from public.billing_entitlements where user_id=p_user and (founder or subscription_status='active')) then
    return jsonb_build_object('allowed',false,'code','pilot_not_enabled');
  end if;
  -- Only the already-allowlisted, server-verified Founder entitlement can
  -- receive this compatibility treatment. The subscriber policy remains the
  -- owner-controlled emergency admission switch for that account.
  select * into policy from public.converse_live_subscriber_policy_v3 where singleton;
  founder_account:=exists(select 1 from public.billing_entitlements where user_id=p_user and founder);
  founder_compat:=founder_account and coalesce(policy.include_founder,false);
  if founder_account and (not coalesce(policy.enabled,false) or not public.converse_live_subscriber_eligible_v6(p_user)) then
    return jsonb_build_object('allowed',false,'code','pilot_not_enabled');
  end if;
  -- Never reopen a provider on a duplicate or uncertain request.
  if exists(select 1 from public.converse_live_leases_v1 where id=p_lease) then
    return jsonb_build_object('allowed',false,'code','duplicate_request');
  end if;
  if exists(select 1 from public.converse_live_leases_v1 where state<>'closed') then
    return jsonb_build_object('allowed',false,'code','pilot_session_unconfirmed');
  end if;
  if exists(select 1 from public.converse_live_leases_v1 where state='closed' and charged_seconds>reserved_seconds) then
    return jsonb_build_object('allowed',false,'code','pilot_overrun_review');
  end if;
  t:=clock_timestamp();
  month_start:=date_trunc('month',t at time zone 'UTC') at time zone 'UTC';
  month_end:=((month_start at time zone 'UTC')+interval '1 month') at time zone 'UTC';
  month_key:=(month_start at time zone 'UTC')::date;
  select coalesce(sum(charged_seconds),0) into user_used from public.converse_live_leases_v1 where budget_month=month_key and user_id=p_user;
  select coalesce(sum(charged_seconds),0) into pilot_used from public.converse_live_leases_v1 where budget_month=month_key;
  -- Eventual 60-minute per-user monthly limit. Private pilot: global 10-minute
  -- monthly ceiling, 90-second session ceiling, 15 seconds reserved for overhead.
  if founder_compat then
    available:=floor(extract(epoch from month_end-t))::bigint;
    if policy.shared_cap_enforced then available:=least(available,policy.monthly_shared_seconds-pilot_used); end if;
  else
    available:=least(3600-user_used,600-pilot_used,floor(extract(epoch from month_end-t))::bigint);
  end if;
  if available<45 then return jsonb_build_object('allowed',false,'code','live_allowance_reached'); end if;
  seconds:=least(90,available-15);
  stop_time:=t+seconds*interval '1 second';
  insert into public.converse_live_leases_v1(id,user_id,budget_month,created_at,stop_at,session_seconds,reserved_seconds,charged_seconds,legacy_founder_compat)
    values(p_lease,p_user,month_key,t,stop_time,seconds,seconds+15,seconds+15,founder_compat);
  -- Old installed clients require a bounded numeric test balance. For the
  -- Founder only, this is a fresh compatibility window, NOT a monthly
  -- balance. All actual charged usage remains on the unchanged ledger.
  return jsonb_build_object('allowed',true,'lease_id',p_lease,'session_seconds',seconds,'reserved_seconds',seconds+15,
    'stop_at',stop_time,'user_remaining_seconds',case when founder_compat then 3600-seconds-15 else 3600-user_used-seconds-15 end,'pilot_remaining_seconds',case when founder_compat then 600-seconds-15 else 600-pilot_used-seconds-15 end);
end $$;

create or replace function public.converse_live_bind_v1(p_lease uuid,p_provider_session text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r public.converse_live_leases_v1;
begin
  if current_setting('transaction_isolation')<>'read committed' then
    return jsonb_build_object('ok',false,'code','unsupported_isolation');
  end if;
  if p_lease is null or p_provider_session is null or length(p_provider_session) not between 1 and 256 then
    return jsonb_build_object('ok',false,'code','invalid_request');
  end if;
  perform pg_advisory_xact_lock(4367398801::bigint);
  select * into r from public.converse_live_leases_v1 where id=p_lease and not subscriber_v3 for update;
  if not found then return jsonb_build_object('ok',false,'code','lease_unknown'); end if;
  if r.state='bound' and r.provider_session_id=p_provider_session then
    return jsonb_build_object('ok',true,'stop_at',r.stop_at,'may_stream',r.user_id is not null and clock_timestamp()<r.stop_at and exists(select 1 from public.converse_live_pilot_users_v1 where user_id=r.user_id and enabled) and exists(select 1 from public.billing_entitlements where user_id=r.user_id and (founder or subscription_status='active')) and (not r.legacy_founder_compat or (exists(select 1 from public.converse_live_subscriber_policy_v3 where singleton and enabled and include_founder) and exists(select 1 from public.billing_entitlements where user_id=r.user_id and founder) and public.converse_live_subscriber_eligible_v6(r.user_id))));
  end if;
  if r.state<>'reserved' then return jsonb_build_object('ok',false,'code','lease_already_bound'); end if;
  -- Bind even if startup was late so verified closure can reconcile billing.
  -- The gateway must close immediately if may_stream is false.
  update public.converse_live_leases_v1 set state='bound',provider_session_id=p_provider_session where id=p_lease;
  return jsonb_build_object('ok',true,'stop_at',r.stop_at,'may_stream',r.user_id is not null and clock_timestamp()<r.stop_at and exists(select 1 from public.converse_live_pilot_users_v1 where user_id=r.user_id and enabled) and exists(select 1 from public.billing_entitlements where user_id=r.user_id and (founder or subscription_status='active')) and (not r.legacy_founder_compat or (exists(select 1 from public.converse_live_subscriber_policy_v3 where singleton and enabled and include_founder) and exists(select 1 from public.billing_entitlements where user_id=r.user_id and founder) and public.converse_live_subscriber_eligible_v6(r.user_id))));
exception when unique_violation then return jsonb_build_object('ok',false,'code','provider_already_bound');
end $$;

commit;
