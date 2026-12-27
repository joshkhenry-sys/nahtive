-- Explicit deletion only: detach settled voice leases while preserving the
-- original monthly usage, reservation and overrun accounting. Never treat
-- deadline expiry or an uncertain provider close as settlement.
begin;
set local lock_timeout='3s';
alter table public.converse_live_leases_v1 add column deletion_anonymized boolean not null default false;
-- Existing normal-row invariant remains unchanged. A deletion tombstone has
-- no account or provider ID and only a month-resolution accounting timestamp.
alter table public.converse_live_leases_v1 drop constraint converse_live_leases_v1_check2,
 add constraint converse_live_leases_v1_check2 check (
   (not deletion_anonymized and (
     (state='reserved' and provider_session_id is null and closed_at is null and charged_seconds=reserved_seconds)
     or (state='bound' and provider_session_id is not null and closed_at is null and charged_seconds=reserved_seconds)
     or (state='closed' and provider_session_id is not null and closed_at is not null)
   ))
   or (deletion_anonymized and state='closed' and user_id is null and provider_session_id is null and uncertain_at is null
       and created_at=(budget_month::timestamp at time zone 'UTC') and closed_at=stop_at)
 );
create function nahtive_deletion_private.clean_converse_leases(p_job uuid,p_claim uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.account_deletion_jobs_v1%rowtype; n bigint;
begin
 if not nahtive_deletion_private.runtime_ready() then return null; end if;
 select * into j from public.account_deletion_jobs_v1 where job_id=p_job and claim_token=p_claim
 and phase='preflight' and billing_verified_at is not null and lease_until>statement_timestamp() and not needs_review for update;
 if not found then return null; end if;
 -- Same lock as reserve/finalize, then account lock (reserve's lock order).
 if not pg_catalog.pg_try_advisory_xact_lock(4367398801::bigint) then return null; end if;
 if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(j.user_id::text,7505)) then return null; end if;
 if not exists(select 1 from public.account_deletion_requests_v1 r where r.user_id=j.user_id and r.requested_at=j.requested_at and r.billing_consent_version='delete-web-cancel-now-v1')
 or exists(select 1 from public.billing_entitlements where user_id=j.user_id and founder)
 or j.requested_at>statement_timestamp()-interval '10 minutes'
 or not nahtive_deletion_private.runtime_ready()
 or exists(select 1 from public.converse_live_leases_v1 where user_id=j.user_id and
   (state<>'closed' or uncertain_at is not null or provider_session_id is null or closed_at is null
    or closed_at>statement_timestamp()-interval '10 minutes')) then return null; end if;
 update public.converse_live_leases_v1
 set id=pg_catalog.gen_random_uuid(),user_id=null,provider_session_id=null,deletion_anonymized=true,
     created_at=(budget_month::timestamp at time zone 'UTC'),
     stop_at=(budget_month::timestamp at time zone 'UTC')+session_seconds*interval '1 second',
     closed_at=(budget_month::timestamp at time zone 'UTC')+session_seconds*interval '1 second'
 where user_id=j.user_id;
 get diagnostics n=row_count;
 return jsonb_build_object('owner',j.user_id,'jobId',j.job_id,'settledLeasesAnonymized',n,
   'converseResidualCleared',not exists(select 1 from public.converse_live_leases_v1 where user_id=j.user_id));
end $$;
revoke all on function nahtive_deletion_private.clean_converse_leases(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function nahtive_deletion_private.clean_converse_leases(uuid,uuid) to service_role;
create function public.clean_account_deletion_converse_v1(p_job uuid,p_claim uuid)
returns jsonb language sql security invoker set search_path='' as $$select nahtive_deletion_private.clean_converse_leases(p_job,p_claim)$$;
revoke all on function public.clean_account_deletion_converse_v1(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.clean_account_deletion_converse_v1(uuid,uuid) to service_role;
commit;
