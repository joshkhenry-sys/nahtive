-- Candidate inventory update: apply only after legacy-live-admission.
-- Unresolved live provider admissions count as residual data.
begin;
create or replace function nahtive_deletion_private.data_inventory(p_job_id uuid,p_claim uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 j public.account_deletion_jobs_v1%rowtype;
 t record; n bigint; cascades bigint:=0; residual bigint:=0;
 storage_rows bigint:=0; unknown_schema boolean:=false;
 cascade_tables constant text[]:=array[
 'auth.identities','auth.mfa_factors','auth.mfa_recovery_code_sets','auth.oauth_authorizations',
 'auth.oauth_consents','auth.one_time_tokens','auth.sessions','auth.webauthn_challenges','auth.webauthn_credentials',
 'public.ai_collective_contributions','public.ai_learning_events','public.billing_daily_usage','public.billing_entitlements',
 'public.converse_live_pilot_users_v1','public.converse_live_subscriber_users_v3','public.converse_sessions_v1',
 'public.curriculum_bank_issues_v8','public.generated_lessons','public.learner_adaptive_evidence','public.learner_ai_memory',
 'public.learner_assessment_evidence','public.learner_attempts','public.learner_competency_progress','public.learner_curriculum_checks_v7',
 'public.learner_daily_usage','public.learner_generated_attempts','public.learner_memberships','public.learner_profiles',
 'public.learner_retention_cards','public.lesson_generation_requests','public.lesson_speaking_daily_claims','public.lesson_voice_sessions_v1',
 'public.account_deletion_requests_v1','nahtive_deletion_private.checkout_admissions','nahtive_deletion_private.legacy_live_admissions'];
 residual_tables constant text[]:=array['auth.scim_users','public.converse_live_leases_v1','auth.flow_state','auth.refresh_tokens','public.ai_service_daily_usage'];
begin
 if not exists(select 1 from public.account_deletion_worker_policy_v1 where singleton and enabled) then return null; end if;
 select * into j from public.account_deletion_jobs_v1 where job_id=p_job_id and claim_token=p_claim
 and lease_until>statement_timestamp() and not needs_review;
 if not found then return null; end if;
 -- Unknown FK or changed delete policy blocks rather than guessing.
 if exists(
 select 1 from pg_catalog.pg_constraint k join pg_catalog.pg_class c on c.oid=k.conrelid
 join pg_catalog.pg_namespace s on s.oid=c.relnamespace
 where k.contype='f' and k.confrelid='auth.users'::regclass and not (
 ((s.nspname||'.'||c.relname)=any(cascade_tables) and k.confdeltype='c'
   and pg_catalog.pg_get_constraintdef(k.oid)='FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE')
 or ((s.nspname||'.'||c.relname)=any(array['auth.scim_users','public.converse_live_leases_v1']) and k.confdeltype='n'
   and pg_catalog.pg_get_constraintdef(k.oid)='FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL'))
 ) then unknown_schema:=true; end if;
 -- Account-like columns in newly introduced public tables require review.
 if exists(select 1 from information_schema.columns c where c.table_schema in ('public','auth','nahtive_deletion_private')
 and c.column_name in ('user_id','actor','owner_id','owner')
 and not ((c.table_schema||'.'||c.table_name)=any(cascade_tables||residual_tables||array['public.account_deletion_jobs_v1'])))
 then unknown_schema:=true; end if;
 -- Every reviewed relationship must exist and retain the reviewed FK action.
 for t in select pg_catalog.unnest(cascade_tables) as relation loop
  if pg_catalog.to_regclass(t.relation) is null or not exists(
   select 1 from pg_catalog.pg_constraint k where k.conrelid=pg_catalog.to_regclass(t.relation)
   and k.confrelid='auth.users'::regclass and k.contype='f' and k.confdeltype='c'
   and pg_catalog.pg_get_constraintdef(k.oid)='FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE'
  ) then unknown_schema:=true; continue; end if;
  execute pg_catalog.format('select count(*) from %s where user_id=$1',pg_catalog.to_regclass(t.relation)) into n using j.user_id;
  cascades:=cascades+n;
  -- Contributions require aggregate reconciliation BEFORE cascade.
  if t.relation in ('public.ai_collective_contributions','nahtive_deletion_private.legacy_live_admissions') then residual:=residual+n; end if;
 end loop;
 for t in select pg_catalog.unnest(residual_tables) as relation loop
  if pg_catalog.to_regclass(t.relation) is null then unknown_schema:=true; continue; end if;
  execute pg_catalog.format('select count(*) from %s where %I::text=$1',pg_catalog.to_regclass(t.relation),
     case when t.relation='public.ai_service_daily_usage' then 'actor' else 'user_id' end)
     into n using j.user_id::text;
  residual:=residual+n;
 end loop;
 -- Count only; no storage deletion or object names returned. Both legacy and
 -- current ownership fields plus UUID path components are checked.
 select count(*) into storage_rows from storage.objects o
 where o.owner=j.user_id or o.owner_id=j.user_id::text
 or j.user_id::text=any(pg_catalog.string_to_array(pg_catalog.lower(o.name),'/'));
 select count(*) into n from storage.buckets b where b.owner=j.user_id or b.owner_id=j.user_id::text;
 storage_rows:=storage_rows+n;
 select count(*) into n from storage.s3_multipart_uploads u where u.owner_id=j.user_id::text;
 storage_rows:=storage_rows+n;
 select count(*) into n from storage.s3_multipart_uploads_parts u where u.owner_id=j.user_id::text;
 storage_rows:=storage_rows+n;
 return pg_catalog.jsonb_build_object('owner',j.user_id,'jobId',j.job_id,'schemaKnown',not unknown_schema,
 'identityAbsent',not exists(select 1 from auth.users u where u.id=j.user_id),
 'cascadeRows',cascades,'residualRows',residual,'storageRows',storage_rows,
 'requestExists',exists(select 1 from public.account_deletion_requests_v1 r where r.user_id=j.user_id));
end;
$$;
revoke all on function nahtive_deletion_private.data_inventory(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function nahtive_deletion_private.data_inventory(uuid,uuid) to service_role;
create or replace function public.account_deletion_data_inventory_v1(p_job_id uuid,p_claim uuid)
returns jsonb language sql security invoker set search_path='' as
$$select nahtive_deletion_private.data_inventory(p_job_id,p_claim)$$;
revoke all on function public.account_deletion_data_inventory_v1(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.account_deletion_data_inventory_v1(uuid,uuid) to service_role;
commit;
