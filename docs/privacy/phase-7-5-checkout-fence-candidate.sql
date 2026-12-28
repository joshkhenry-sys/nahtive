-- Candidate ONLY. Apply after the updated deletion intake candidate and before
-- enabling intake. These service APIs are not used by the existing live checkout
-- endpoint yet. Legacy history must be independently inventoried before rollout.
begin;
grant usage on schema nahtive_deletion_private to service_role;
create table nahtive_deletion_private.checkout_admissions (
 operation_id uuid primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 kind text not null check(kind in ('checkout','portal')),
 started_at timestamptz not null default statement_timestamp(),
 provider_id text unique,
 recorded_at timestamptz,
 closed_at timestamptz,
 check ((provider_id is null)=(recorded_at is null)),
 check (closed_at is null or provider_id is not null),
 check (provider_id is null or
   (kind='checkout' and provider_id ~ '^cs_[A-Za-z0-9_]{8,240}$') or
   (kind='portal' and provider_id ~ '^bps_[A-Za-z0-9_]{8,240}$'))
);
create index checkout_admissions_owner on nahtive_deletion_private.checkout_admissions(user_id);
alter table nahtive_deletion_private.checkout_admissions enable row level security;
revoke all on nahtive_deletion_private.checkout_admissions from public,anon,authenticated,service_role;

-- Only the trusted service verifies the JWT and supplies the derived UUID.
-- Admission is committed BEFORE the external Stripe request. Never expire an
-- uncertain start simply because time passed. Reconcile by stable operation ID.
create function nahtive_deletion_private.begin_checkout(p_owner uuid,p_operation uuid,p_kind text)
returns boolean language plpgsql security definer set search_path=''
as $$
begin
 if p_owner is null or p_operation is null or p_kind is null or p_kind not in ('checkout','portal') then return false; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,7505));
 if not exists(select 1 from auth.users u where u.id=p_owner) or
    exists(select 1 from public.account_deletion_requests_v1 r where r.user_id=p_owner) then return false; end if;
 -- Never authorize a second concurrent operation for the same owner until its
 -- predecessor is closed. Replaying the ID is not a fresh admission.
 if exists(select 1 from nahtive_deletion_private.checkout_admissions a where a.user_id=p_owner and a.closed_at is null) then return false; end if;
 insert into nahtive_deletion_private.checkout_admissions(operation_id,user_id,kind)
 values(p_operation,p_owner,p_kind) on conflict(operation_id) do nothing;
 return found;
end;
$$;
revoke all on function nahtive_deletion_private.begin_checkout(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function nahtive_deletion_private.begin_checkout(uuid,uuid,text) to service_role;

-- Record an already admitted provider response even if deletion was requested
-- while Stripe was processing it. Failure never clears the durable start.
create function nahtive_deletion_private.record_checkout(p_owner uuid,p_operation uuid,p_provider text)
returns boolean language plpgsql security definer set search_path=''
as $$
begin
 if p_owner is null or p_operation is null or p_provider is null then return false; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,7505));
 update nahtive_deletion_private.checkout_admissions
 set provider_id=coalesce(provider_id,p_provider),recorded_at=coalesce(recorded_at,statement_timestamp())
 where user_id=p_owner and operation_id=p_operation and closed_at is null
   and (provider_id is null or provider_id=p_provider)
   and ((kind='checkout' and p_provider ~ '^cs_[A-Za-z0-9_]{8,240}$') or
        (kind='portal' and p_provider ~ '^bps_[A-Za-z0-9_]{8,240}$'));
 return found;
end;
$$;
revoke all on function nahtive_deletion_private.record_checkout(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function nahtive_deletion_private.record_checkout(uuid,uuid,text) to service_role;

-- Only verified external settlement logic may call this. A known portal
-- receipt has no equivalent explicit terminal status in this candidate,
-- so it remains unresolved until a separately reviewed portal policy exists.
create function nahtive_deletion_private.close_checkout(p_owner uuid,p_operation uuid,p_provider text)
returns boolean language plpgsql security definer set search_path=''
as $$
begin
 if p_owner is null or p_operation is null or p_provider is null then return false; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,7505));
 update nahtive_deletion_private.checkout_admissions set closed_at=coalesce(closed_at,statement_timestamp())
 where user_id=p_owner and operation_id=p_operation and provider_id=p_provider and kind='checkout';
 return found;
end;
$$;
revoke all on function nahtive_deletion_private.close_checkout(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function nahtive_deletion_private.close_checkout(uuid,uuid,text) to service_role;

-- A frozen snapshot only proves the admission ledger; historical/imported
-- checkout, Stripe financial risks, and other provider sessions remain separate.
create function nahtive_deletion_private.checkout_state(p_owner uuid)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare n bigint;
begin
 if p_owner is null then return null; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,7505));
 select count(*) into n from nahtive_deletion_private.checkout_admissions where user_id=p_owner and closed_at is null;
 return jsonb_build_object('pending_deletion',exists(select 1 from public.account_deletion_requests_v1 r where r.user_id=p_owner),'unresolved_admissions',n);
end;
$$;
revoke all on function nahtive_deletion_private.checkout_state(uuid) from public,anon,authenticated,service_role;
grant execute on function nahtive_deletion_private.checkout_state(uuid) to service_role;

create function public.begin_deletion_checkout_admission_v1(p_owner uuid,p_operation uuid,p_kind text)
returns boolean language sql security invoker set search_path='' as $$select nahtive_deletion_private.begin_checkout(p_owner,p_operation,p_kind)$$;
create function public.record_deletion_checkout_admission_v1(p_owner uuid,p_operation uuid,p_provider text)
returns boolean language sql security invoker set search_path='' as $$select nahtive_deletion_private.record_checkout(p_owner,p_operation,p_provider)$$;
create function public.close_deletion_checkout_admission_v1(p_owner uuid,p_operation uuid,p_provider text)
returns boolean language sql security invoker set search_path='' as $$select nahtive_deletion_private.close_checkout(p_owner,p_operation,p_provider)$$;
create function public.deletion_checkout_admission_state_v1(p_owner uuid)
returns jsonb language sql security invoker set search_path='' as $$select nahtive_deletion_private.checkout_state(p_owner)$$;
revoke all on function public.begin_deletion_checkout_admission_v1(uuid,uuid,text),public.record_deletion_checkout_admission_v1(uuid,uuid,text),public.close_deletion_checkout_admission_v1(uuid,uuid,text),public.deletion_checkout_admission_state_v1(uuid) from public,anon,authenticated,service_role;
grant execute on function public.begin_deletion_checkout_admission_v1(uuid,uuid,text),public.record_deletion_checkout_admission_v1(uuid,uuid,text),public.close_deletion_checkout_admission_v1(uuid,uuid,text),public.deletion_checkout_admission_state_v1(uuid) to service_role;
commit;
