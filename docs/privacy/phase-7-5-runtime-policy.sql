-- Owner-controlled verified release gates. Never set these based on a caller
-- header, user_metadata, or merely on the existence of this migration.
begin;
create table nahtive_deletion_private.runtime_policy (
 singleton boolean primary key default true check(singleton),
 billing_admission_verified boolean not null default false,
 native_store_disabled boolean not null default false,
 provider_admissions_verified boolean not null default false,
 retention_reviewed boolean not null default false,
 retention_disclosed boolean not null default false
);
insert into nahtive_deletion_private.runtime_policy(singleton) values(true);
alter table nahtive_deletion_private.runtime_policy enable row level security;
revoke all on nahtive_deletion_private.runtime_policy from public,anon,authenticated,service_role;
alter table public.account_deletion_jobs_v1 add column billing_verified_at timestamptz;

create function nahtive_deletion_private.runtime_state(p_job uuid,p_claim uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.account_deletion_jobs_v1%rowtype; p nahtive_deletion_private.runtime_policy%rowtype; absent boolean;
begin
 if not exists(select 1 from public.account_deletion_worker_policy_v1 where singleton and enabled) then return null; end if;
 select * into j from public.account_deletion_jobs_v1 where job_id=p_job and claim_token=p_claim and lease_until>statement_timestamp() and not needs_review;
 if not found then return null; end if;
 select * into p from nahtive_deletion_private.runtime_policy where singleton;
 absent:=not exists(select 1 from auth.users where id=j.user_id);
 return jsonb_build_object('owner',j.user_id,'jobId',j.job_id,'identityAbsent',absent,
  'requestExists',exists(select 1 from public.account_deletion_requests_v1 r where r.user_id=j.user_id and r.requested_at=j.requested_at),
  'billingAdmissionVerified',p.billing_admission_verified,'nativeStoreDisabled',p.native_store_disabled,
  'providerAdmissionsVerified',p.provider_admissions_verified,'retentionReviewed',p.retention_reviewed,'retentionDisclosed',p.retention_disclosed,
  'billingCheckpointVerified',j.billing_verified_at is not null,
  'drained',j.requested_at<=statement_timestamp()-interval '10 minutes',
  'sessionsRevoked',not exists(select 1 from auth.sessions where user_id=j.user_id) and not exists(select 1 from auth.refresh_tokens where user_id=j.user_id::text),
  'banned',absent or exists(select 1 from auth.users where id=j.user_id and banned_until>statement_timestamp()+interval '1 hour'));
end $$;
revoke all on function nahtive_deletion_private.runtime_state(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function nahtive_deletion_private.runtime_state(uuid,uuid) to service_role;
create function public.account_deletion_runtime_state_v1(p_job uuid,p_claim uuid)
returns jsonb language sql security invoker set search_path='' as $$select nahtive_deletion_private.runtime_state(p_job,p_claim)$$;
revoke all on function public.account_deletion_runtime_state_v1(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.account_deletion_runtime_state_v1(uuid,uuid) to service_role;

create function public.record_account_deletion_billing_verified_v1(p_job uuid,p_claim uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.account_deletion_worker_policy_v1 where singleton and enabled) then return false; end if;
 update public.account_deletion_jobs_v1 j set billing_verified_at=statement_timestamp()
 where j.job_id=p_job and j.claim_token=p_claim and j.phase in ('preflight','ready_to_delete')
 and j.lease_until>statement_timestamp() and not j.needs_review
 and exists(select 1 from public.account_deletion_requests_v1 r where r.user_id=j.user_id and r.requested_at=j.requested_at and r.billing_consent_version='delete-web-cancel-now-v1');
 return found;
end $$;
revoke all on function public.record_account_deletion_billing_verified_v1(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.record_account_deletion_billing_verified_v1(uuid,uuid) to service_role;
commit;
