-- Candidate only: durable, service-only deletion worker queue.
-- Apply after phase-7-5-account-deletion-candidate.sql. Disabled by default.
-- The authenticated request remains the only source of new work.
begin;

create table public.account_deletion_worker_policy_v1 (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false
);
insert into public.account_deletion_worker_policy_v1(singleton,enabled) values (true,false);
alter table public.account_deletion_worker_policy_v1 enable row level security;
revoke all on public.account_deletion_worker_policy_v1 from public,anon,authenticated,service_role;
grant select on public.account_deletion_worker_policy_v1 to service_role;

-- Intentionally no FK to auth.users: completion notification must survive
-- Auth deletion. Remove this private job after verified notification.
create table public.account_deletion_jobs_v1 (
  job_id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique,
  requested_at timestamptz not null,
  phase text not null default 'preflight'
    check (phase in ('preflight','ready_to_delete','identity_removed','verified')),
  completion_email text check (char_length(completion_email) between 3 and 320),
  notification_started_at timestamptz,
  notification_provider_id uuid unique,
  notification_delivered_at timestamptz,
  claim_token uuid,
  lease_until timestamptz,
  next_attempt_at timestamptz not null default statement_timestamp(),
  attempts integer not null default 0 check (attempts between 0 and 1000000),
  needs_review boolean not null default false,
  last_error_code text check (last_error_code in ('preflight_unverified','identity_unverified','erasure_unverified','notification_unverified','worker_error')),
  check ((phase='preflight' and completion_email is null) or
         (phase<>'preflight' and completion_email is not null)),
  check ((claim_token is null)=(lease_until is null)),
  check (notification_provider_id is null or notification_started_at is not null),
  check (notification_delivered_at is null or notification_provider_id is not null),
  check (phase='verified' or notification_started_at is null)
);
create index account_deletion_jobs_ready_v1 on public.account_deletion_jobs_v1(next_attempt_at,requested_at)
 where not needs_review;
alter table public.account_deletion_jobs_v1 enable row level security;
revoke all on public.account_deletion_jobs_v1 from public,anon,authenticated,service_role;
grant select,insert,update,delete on public.account_deletion_jobs_v1 to service_role;

create function public.claim_account_deletion_job_v1()
returns jsonb language plpgsql security invoker set search_path = ''
as $$
declare v_job public.account_deletion_jobs_v1%rowtype;
begin
  if not exists(select 1 from public.account_deletion_worker_policy_v1 where singleton and enabled) then return null; end if;
  insert into public.account_deletion_jobs_v1(user_id,requested_at)
  select r.user_id,r.requested_at from public.account_deletion_requests_v1 r
  where not exists(select 1 from public.account_deletion_jobs_v1 j where j.user_id=r.user_id)
  order by r.requested_at,r.user_id limit 1
  on conflict(user_id) do nothing;
  with candidate as (
    select j.job_id from public.account_deletion_jobs_v1 j
    where not j.needs_review and j.next_attempt_at <= statement_timestamp()
      and (j.lease_until is null or j.lease_until <= statement_timestamp())
      and (j.phase <> 'preflight' or exists (
        select 1 from public.account_deletion_requests_v1 r where r.user_id=j.user_id
      ))
    order by j.next_attempt_at,j.requested_at,j.job_id
    limit 1 for update skip locked
  )
  update public.account_deletion_jobs_v1 j
  set claim_token=gen_random_uuid(),lease_until=statement_timestamp()+interval '5 minutes',
      attempts=least(j.attempts+1,1000000)
  from candidate c where c.job_id=j.job_id returning j.* into v_job;
  if not found then return null; end if;
  return to_jsonb(v_job);
end; $$;
revoke all on function public.claim_account_deletion_job_v1() from public,anon,authenticated,service_role;
grant execute on function public.claim_account_deletion_job_v1() to service_role;

-- One-step CAS checkpoint owned by the currently valid claim. Each worker
-- handles one step; every provider adapter must also be idempotent.
create function public.advance_account_deletion_job_v1(
  p_job_id uuid,p_claim uuid,p_from text,p_to text,p_email text default null
) returns boolean language plpgsql security invoker set search_path = ''
as $$
begin
  if not exists(select 1 from public.account_deletion_worker_policy_v1 where singleton and enabled) then return false; end if;
  if not ((p_from='preflight' and p_to='ready_to_delete' and p_email is not null) or
          (p_from='ready_to_delete' and p_to='identity_removed' and p_email is null) or
          (p_from='identity_removed' and p_to='verified' and p_email is null)) then
    return false;
  end if;
  update public.account_deletion_jobs_v1
   set phase=p_to, completion_email=coalesce(p_email,completion_email),
       claim_token=null,lease_until=null,next_attempt_at=statement_timestamp(),last_error_code=null
   where job_id=p_job_id and claim_token=p_claim and phase=p_from
     and lease_until>statement_timestamp() and not needs_review
     and ((p_to='ready_to_delete' and exists(select 1 from public.account_deletion_requests_v1 r where r.user_id=public.account_deletion_jobs_v1.user_id))
       or (p_to in ('identity_removed','verified') and not exists(select 1 from public.account_deletion_requests_v1 r where r.user_id=public.account_deletion_jobs_v1.user_id)));
  return found;
end; $$;
revoke all on function public.advance_account_deletion_job_v1(uuid,uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.advance_account_deletion_job_v1(uuid,uuid,text,text,text) to service_role;

create function public.defer_account_deletion_job_v1(p_job_id uuid,p_claim uuid,p_code text,p_review boolean)
returns boolean language plpgsql security invoker set search_path = ''
as $$
begin
  update public.account_deletion_jobs_v1
  set claim_token=null,lease_until=null,
      next_attempt_at=statement_timestamp()+interval '15 minutes',
      needs_review=p_review or attempts>=12,last_error_code=p_code
  where job_id=p_job_id and claim_token=p_claim and lease_until>statement_timestamp();
  return found;
end; $$;
revoke all on function public.defer_account_deletion_job_v1(uuid,uuid,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.defer_account_deletion_job_v1(uuid,uuid,text,boolean) to service_role;

create function public.finish_account_deletion_job_v1(p_job_id uuid,p_claim uuid)
returns boolean language plpgsql security invoker set search_path = ''
as $$
begin
  -- Auth deletion cascades the request. Require a durable delivery receipt.
  if not exists(select 1 from public.account_deletion_worker_policy_v1 where singleton and enabled) then return false; end if;
  delete from public.account_deletion_jobs_v1 j
  where j.job_id=p_job_id and j.claim_token=p_claim and j.phase='verified'
    and j.lease_until>statement_timestamp() and j.notification_delivered_at is not null
    and not exists(select 1 from public.account_deletion_requests_v1 r where r.user_id=j.user_id);
  return found;
end; $$;
revoke all on function public.finish_account_deletion_job_v1(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.finish_account_deletion_job_v1(uuid,uuid) to service_role;

-- Persist the first attempt BEFORE sending; never retry an ambiguous send
-- after the provider's 24-hour idempotency window. Keep the provider receipt
-- until a verified delivery arrives, then erase the private job.
create function public.begin_account_deletion_email_v1(p_job_id uuid,p_claim uuid)
returns timestamptz language plpgsql security invoker set search_path='' as $$
declare v_started timestamptz;
begin
 if not exists(select 1 from public.account_deletion_worker_policy_v1 where singleton and enabled) then return null; end if;
 update public.account_deletion_jobs_v1 set notification_started_at=coalesce(notification_started_at,statement_timestamp())
 where job_id=p_job_id and claim_token=p_claim and phase='verified' and lease_until>statement_timestamp() and not needs_review
 returning notification_started_at into v_started;
 return v_started;
end $$;
revoke all on function public.begin_account_deletion_email_v1(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.begin_account_deletion_email_v1(uuid,uuid) to service_role;

create function public.record_account_deletion_email_v1(p_job_id uuid,p_claim uuid,p_provider_id uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if p_provider_id is null or not exists(select 1 from public.account_deletion_worker_policy_v1 where singleton and enabled) then return false; end if;
 update public.account_deletion_jobs_v1 set notification_provider_id=p_provider_id
 where job_id=p_job_id and claim_token=p_claim and phase='verified' and lease_until>statement_timestamp()
   and notification_started_at is not null and not needs_review
   and (notification_provider_id is null or notification_provider_id=p_provider_id);
 return found;
end $$;
revoke all on function public.record_account_deletion_email_v1(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.record_account_deletion_email_v1(uuid,uuid,uuid) to service_role;

-- Only the server's signature-verified Resend handler calls this. Exact
-- provider receipt and recipient match; a sent/accepted event is not delivery.
create function public.record_account_deletion_delivery_v1(p_provider_id uuid,p_recipient text)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 update public.account_deletion_jobs_v1 set notification_delivered_at=coalesce(notification_delivered_at,statement_timestamp())
 where notification_provider_id=p_provider_id and lower(completion_email)=lower(p_recipient) and phase='verified';
 return found;
end $$;
revoke all on function public.record_account_deletion_delivery_v1(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.record_account_deletion_delivery_v1(uuid,text) to service_role;

-- Service-only aggregate monitoring, no email, user, job or provider IDs.
create function public.account_deletion_operations_v1()
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object(
   'enabled',coalesce((select enabled from public.account_deletion_worker_policy_v1 where singleton),false),
   'pending_requests',(select count(*) from public.account_deletion_requests_v1),
   'active_jobs',count(*),
   'needs_review',count(*) filter(where needs_review),
   'awaiting_delivery',count(*) filter(where phase='verified' and notification_delivered_at is null),
   'overdue',count(*) filter(where requested_at<statement_timestamp()-interval '30 days')
 ) from public.account_deletion_jobs_v1
$$;
revoke all on function public.account_deletion_operations_v1() from public,anon,authenticated,service_role;
grant execute on function public.account_deletion_operations_v1() to service_role;

comment on table public.account_deletion_jobs_v1 is
 'Server-only deletion jobs. Temporarily retains verified notification address after Auth deletion; deleted after delivery.';
commit;
