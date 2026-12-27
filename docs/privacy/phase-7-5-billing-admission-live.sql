-- Live checkout admission: preserve existing customers' billing access when
-- there is no deletion request, including retries after an abandoned checkout.
-- Unrecorded or open historical attempts still block DELETION, not billing.
begin;
create or replace function nahtive_deletion_private.begin_checkout(p_owner uuid,p_operation uuid,p_kind text)
returns boolean language plpgsql security definer set search_path=''
as $$
begin
 if p_owner is null or p_operation is null or p_kind is null or p_kind not in ('checkout','portal') then return false; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,7505));
 if not exists(select 1 from auth.users u where u.id=p_owner) or
    exists(select 1 from public.account_deletion_requests_v1 r where r.user_id=p_owner) then return false; end if;
 insert into nahtive_deletion_private.checkout_admissions(operation_id,user_id,kind)
 values(p_operation,p_owner,p_kind) on conflict(operation_id) do nothing;
 return found;
end;
$$;
revoke all on function nahtive_deletion_private.begin_checkout(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function nahtive_deletion_private.begin_checkout(uuid,uuid,text) to service_role;
-- No synthetic settlement based on time. Reconciliation must inspect Stripe.
create function nahtive_deletion_private.billing_admission_inventory(p_owner uuid,p_job uuid,p_claim uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb;
begin
 if not exists(select 1 from public.account_deletion_worker_policy_v1 where singleton and enabled) or
 not exists(select 1 from public.account_deletion_jobs_v1 j where j.job_id=p_job and j.user_id=p_owner and j.claim_token=p_claim and j.lease_until>statement_timestamp() and not j.needs_review) then return null; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,7505));
 select coalesce(jsonb_agg(jsonb_build_object('operationId',operation_id,'kind',kind,'providerId',provider_id,'startedAt',started_at,'recordedAt',recorded_at) order by started_at),'[]'::jsonb)
 into a from nahtive_deletion_private.checkout_admissions where user_id=p_owner and closed_at is null;
 return jsonb_build_object('owner',p_owner,'jobId',p_job,'requestExists',exists(select 1 from public.account_deletion_requests_v1 where user_id=p_owner),'admissions',a);
end;
$$;
revoke all on function nahtive_deletion_private.billing_admission_inventory(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function nahtive_deletion_private.billing_admission_inventory(uuid,uuid,uuid) to service_role;
create function public.account_deletion_billing_admissions_v1(p_owner uuid,p_job uuid,p_claim uuid)
returns jsonb language sql security invoker set search_path='' as
$$select nahtive_deletion_private.billing_admission_inventory(p_owner,p_job,p_claim)$$;
revoke all on function public.account_deletion_billing_admissions_v1(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.account_deletion_billing_admissions_v1(uuid,uuid,uuid) to service_role;
commit;
