-- Phase 7.5: account-owned, idempotent deletion request intake only.
-- No deletion of users, provider records or billing is performed here.
begin;

create table public.account_deletion_requests_v1 (
  user_id uuid primary key references auth.users(id) on delete cascade,
  requested_at timestamptz not null default statement_timestamp()
);
alter table public.account_deletion_requests_v1 enable row level security;
revoke all on public.account_deletion_requests_v1 from public, anon, authenticated, service_role;
grant select (user_id, requested_at), insert (user_id)
  on public.account_deletion_requests_v1 to authenticated;
grant select on public.account_deletion_requests_v1 to service_role;
create policy deletion_requests_own_read on public.account_deletion_requests_v1
  for select to authenticated using ((select auth.uid()) = user_id);
create policy deletion_requests_own_insert on public.account_deletion_requests_v1
  for insert to authenticated with check ((select auth.uid()) = user_id);

create function public.account_deletion_status_v1()
returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
  v_requested_at timestamptz;
begin
  if v_owner is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  select r.requested_at into v_requested_at
    from public.account_deletion_requests_v1 as r where r.user_id = v_owner;
  return jsonb_build_object('pending', v_requested_at is not null, 'requested_at', v_requested_at);
end;
$$;
revoke all on function public.account_deletion_status_v1() from public, anon, authenticated, service_role;
grant execute on function public.account_deletion_status_v1() to authenticated;

create function public.submit_account_deletion_request_v1(p_confirmation text)
returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
begin
  if v_owner is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  if p_confirmation is distinct from 'DELETE' then
    raise exception 'confirmation_required' using errcode = '22023';
  end if;
  insert into public.account_deletion_requests_v1 (user_id)
    values (v_owner) on conflict (user_id) do nothing;
  return public.account_deletion_status_v1();
end;
$$;
revoke all on function public.submit_account_deletion_request_v1(text) from public, anon, authenticated, service_role;
grant execute on function public.submit_account_deletion_request_v1(text) to authenticated;

comment on table public.account_deletion_requests_v1 is
  'Pending authenticated account deletion requests; no automatic fulfillment. Row is removed when the auth account is deleted.';
commit;
