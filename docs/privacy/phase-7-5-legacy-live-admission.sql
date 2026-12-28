-- Candidate. Deploy alongside the matching create-live-token version and
-- inventory update; do not enable deletion merely because this table exists.
begin;
create table nahtive_deletion_private.legacy_live_admissions (
 operation_id uuid primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 mode text not null check(mode in ('lesson','assessment')),
 started_at timestamptz not null default statement_timestamp(),
 provider_id text unique check(provider_id is null or (length(provider_id) between 1 and 256 and provider_id !~ '[[:cntrl:]]')),
 bound_at timestamptz,
 check((provider_id is null)=(bound_at is null))
);
create index legacy_live_admissions_owner on nahtive_deletion_private.legacy_live_admissions(user_id);
alter table nahtive_deletion_private.legacy_live_admissions enable row level security;
revoke all on nahtive_deletion_private.legacy_live_admissions from public,anon,authenticated,service_role;

create function nahtive_deletion_private.begin_legacy_live(p_owner uuid,p_operation uuid,p_mode text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_owner is null or p_operation is null or p_mode is null or p_mode not in ('lesson','assessment') then return false; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,7505));
 if not exists(select 1 from auth.users where id=p_owner) or exists(select 1 from public.account_deletion_requests_v1 where user_id=p_owner) then return false; end if;
 insert into nahtive_deletion_private.legacy_live_admissions(operation_id,user_id,mode)
 values(p_operation,p_owner,p_mode) on conflict(operation_id) do nothing;
 return found;
end $$;
-- A response can arrive after deletion intake. Record it rather than losing
-- track of a potentially live provider session. Never replace a bound ID.
create function nahtive_deletion_private.bind_legacy_live(p_owner uuid,p_operation uuid,p_provider text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_owner is null or p_operation is null or p_provider is null or length(p_provider) not between 1 and 256 or p_provider ~ '[[:cntrl:]]' then return false; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,7505));
 update nahtive_deletion_private.legacy_live_admissions
 set provider_id=coalesce(provider_id,p_provider),bound_at=coalesce(bound_at,statement_timestamp())
 where user_id=p_owner and operation_id=p_operation and (provider_id is null or provider_id=p_provider);
 return found;
end $$;
-- Called only by trusted server adapter after observing exact terminal event
-- on an authenticated provider sideband. Timeout/disconnect is not proof.
create function nahtive_deletion_private.finish_legacy_live(p_owner uuid,p_operation uuid,p_provider text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_owner is null or p_operation is null or p_provider is null then return false; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,7505));
 delete from nahtive_deletion_private.legacy_live_admissions
 where user_id=p_owner and operation_id=p_operation and provider_id=p_provider;
 return found;
end $$;
revoke all on function nahtive_deletion_private.begin_legacy_live(uuid,uuid,text),nahtive_deletion_private.bind_legacy_live(uuid,uuid,text),nahtive_deletion_private.finish_legacy_live(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function nahtive_deletion_private.begin_legacy_live(uuid,uuid,text),nahtive_deletion_private.bind_legacy_live(uuid,uuid,text),nahtive_deletion_private.finish_legacy_live(uuid,uuid,text) to service_role;
create function public.begin_deletion_legacy_live_v1(p_owner uuid,p_operation uuid,p_mode text)
returns boolean language sql security invoker set search_path='' as $$select nahtive_deletion_private.begin_legacy_live(p_owner,p_operation,p_mode)$$;
create function public.bind_deletion_legacy_live_v1(p_owner uuid,p_operation uuid,p_provider text)
returns boolean language sql security invoker set search_path='' as $$select nahtive_deletion_private.bind_legacy_live(p_owner,p_operation,p_provider)$$;
create function public.finish_deletion_legacy_live_v1(p_owner uuid,p_operation uuid,p_provider text)
returns boolean language sql security invoker set search_path='' as $$select nahtive_deletion_private.finish_legacy_live(p_owner,p_operation,p_provider)$$;
revoke all on function public.begin_deletion_legacy_live_v1(uuid,uuid,text),public.bind_deletion_legacy_live_v1(uuid,uuid,text),public.finish_deletion_legacy_live_v1(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.begin_deletion_legacy_live_v1(uuid,uuid,text),public.bind_deletion_legacy_live_v1(uuid,uuid,text),public.finish_deletion_legacy_live_v1(uuid,uuid,text) to service_role;
commit;
