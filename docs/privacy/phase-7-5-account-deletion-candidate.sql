-- Staged intake, closed by default. Worker activation is a separate owner action.
begin;
create schema if not exists nahtive_deletion_private;
revoke all on schema nahtive_deletion_private from public,anon,authenticated,service_role;
grant usage on schema nahtive_deletion_private to authenticated;

create table nahtive_deletion_private.intake_policy (
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false
);
insert into nahtive_deletion_private.intake_policy(singleton,enabled) values(true,false);
alter table nahtive_deletion_private.intake_policy enable row level security;
revoke all on nahtive_deletion_private.intake_policy from public,anon,authenticated,service_role;

create table public.account_deletion_requests_v1 (
  user_id uuid primary key references auth.users(id) on delete cascade,
  requested_at timestamptz not null default statement_timestamp(),
  billing_consent_version text not null check(billing_consent_version='delete-web-cancel-now-v1')
);
alter table public.account_deletion_requests_v1 enable row level security;
revoke all on public.account_deletion_requests_v1 from public, anon, authenticated, service_role;
grant select (user_id, requested_at) on public.account_deletion_requests_v1 to authenticated;
grant select on public.account_deletion_requests_v1 to service_role;
create policy deletion_requests_own_read on public.account_deletion_requests_v1
  for select to authenticated using ((select auth.uid()) = user_id);

-- Only these private, owner-executed helpers can read the switch or insert.
-- No caller-selected account ID, no direct INSERT grants, no dynamic SQL.
-- Exposed public wrappers below are SECURITY INVOKER.
create function nahtive_deletion_private.status()
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_owner uuid := auth.uid(); v_requested_at timestamptz; v_enabled boolean;
begin
  if v_owner is null then raise exception 'authentication_required' using errcode='42501'; end if;
  select enabled into v_enabled from nahtive_deletion_private.intake_policy where singleton;
  select r.requested_at into v_requested_at from public.account_deletion_requests_v1 r where r.user_id=v_owner;
  return jsonb_build_object('available',coalesce(v_enabled,false),'pending',v_requested_at is not null,'requested_at',v_requested_at);
end;
$$;
revoke all on function nahtive_deletion_private.status() from public,anon,authenticated,service_role;
grant execute on function nahtive_deletion_private.status() to authenticated;

create function nahtive_deletion_private.submit(p_confirmation text,p_billing_consent text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_owner uuid := auth.uid();
begin
  if v_owner is null then raise exception 'authentication_required' using errcode='42501'; end if;
  if p_confirmation is distinct from 'DELETE' or p_billing_consent is distinct from 'delete-web-cancel-now-v1' then raise exception 'confirmation_required' using errcode='22023'; end if;
  -- Lock the switch across the insert; disabling intake serializes against submission.
  if not exists(select 1 from nahtive_deletion_private.intake_policy where singleton and enabled for share) then
    raise exception 'deletion_intake_unavailable' using errcode='55000';
  end if;
  -- Serialize with checkout admission for this exact owner.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_owner::text,7505));
  insert into public.account_deletion_requests_v1(user_id,billing_consent_version) values(v_owner,p_billing_consent) on conflict(user_id) do nothing;
  return nahtive_deletion_private.status();
end;
$$;
revoke all on function nahtive_deletion_private.submit(text,text) from public,anon,authenticated,service_role;
grant execute on function nahtive_deletion_private.submit(text,text) to authenticated;

create function public.account_deletion_status_v2()
returns jsonb language sql security invoker set search_path = ''
as $$select nahtive_deletion_private.status()$$;
revoke all on function public.account_deletion_status_v2() from public,anon,authenticated,service_role;
grant execute on function public.account_deletion_status_v2() to authenticated;

create function public.submit_account_deletion_request_v2(p_confirmation text,p_billing_consent text)
returns jsonb language sql security invoker set search_path = ''
as $$select nahtive_deletion_private.submit(p_confirmation,p_billing_consent)$$;
revoke all on function public.submit_account_deletion_request_v2(text,text) from public,anon,authenticated,service_role;
grant execute on function public.submit_account_deletion_request_v2(text,text) to authenticated;

comment on table public.account_deletion_requests_v1 is
 'Explicit authenticated deletion intake; no automatic fulfillment by this table. Removed with Auth account.';
commit;
