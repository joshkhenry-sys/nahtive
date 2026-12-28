-- Candidate: user-scoped write fence and non-cascading learning-data cleanup.
-- No account, Stripe, Auth or shared storage deletion takes place here.
begin;
create function nahtive_deletion_private.guard_learning_write()
returns trigger language plpgsql security definer set search_path='' as $$
declare k text; v uuid; keys uuid[]:=array[]::uuid[];
begin
 -- A generation reservation may finish or fail after a request; do not block
 -- settlement. Only new/reopened pending reservations are denied.
 if tg_argv[1]='pending' then
  if new.status is distinct from 'pending' then return new; end if;
 end if;
 if tg_argv[0]='actor' then k:=new.actor; else k:=new.user_id::text; end if;
 if k ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then keys:=array_append(keys,k::uuid); end if;
 if tg_op='UPDATE' then
  if tg_argv[0]='actor' then k:=old.actor; else k:=old.user_id::text; end if;
  if k ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then keys:=array_append(keys,k::uuid); end if;
 end if;
 for v in select distinct unnest(keys) order by 1 loop
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v::text,7505));
  if not exists(select 1 from auth.users where id=v) or
     exists(select 1 from public.account_deletion_requests_v1 where user_id=v) then
   raise exception 'account_deletion_pending_or_absent' using errcode='55000';
  end if;
 end loop;
 return new;
end;
$$;
revoke all on function nahtive_deletion_private.guard_learning_write() from public,anon,authenticated,service_role;

-- Fixed reviewed public tables; no triggers on managed auth/storage schemas or
-- settlement updates for already-bound live leases.
do $$
declare t text;
begin
 foreach t in array array['ai_collective_contributions','ai_learning_events','generated_lessons',
  'learner_adaptive_evidence','learner_ai_memory','learner_assessment_evidence','learner_attempts',
  'learner_competency_progress','learner_curriculum_checks_v7','learner_generated_attempts',
  'learner_profiles','learner_retention_cards','curriculum_bank_issues_v8',
  'lesson_speaking_daily_claims','lesson_voice_sessions_v1','converse_sessions_v1'] loop
  execute pg_catalog.format('create trigger deletion_learning_write_fence_v1 before insert or update on public.%I for each row execute function nahtive_deletion_private.guard_learning_write(%L,%L)',t,'user_id','all');
 end loop;
end $$;
create trigger deletion_usage_write_fence_v1 before insert or update on public.ai_service_daily_usage
 for each row execute function nahtive_deletion_private.guard_learning_write('actor','all');
create trigger deletion_generation_admission_fence_v1 before insert or update on public.lesson_generation_requests
 for each row execute function nahtive_deletion_private.guard_learning_write('user_id','pending');
create trigger deletion_converse_admission_fence_v1 before insert on public.converse_live_leases_v1
 for each row execute function nahtive_deletion_private.guard_learning_write('user_id','all');

-- Atomic recomputation replaces the old read-then-write REST sequence. An
-- aggregate with fewer than five contributors cannot be materialized.
create function nahtive_deletion_private.recompute_collective(p_level text,p_skill text,p_pattern text)
returns boolean language plpgsql security definer set search_path='' as $$
declare contributors integer; samples integer; rate numeric;
begin
 if p_level not in ('A1','A2','B1','B2','C1','C2') or p_skill is null or p_pattern is null then return false; end if;
 lock table public.ai_collective_contributions in share row exclusive mode;
 select count(distinct user_id),count(*),round(avg(outcome)) into contributors,samples,rate
 from public.ai_collective_contributions where level_code=p_level and skill_code=p_skill and pattern_code=p_pattern;
 if contributors<5 then
  delete from public.ai_collective_insights where level_code=p_level and skill_code=p_skill and pattern_code=p_pattern;
 else
  insert into public.ai_collective_insights(level_code,skill_code,pattern_code,contributor_count,sample_count,success_rate,updated_at)
  values(p_level,p_skill,p_pattern,contributors,samples,rate,statement_timestamp())
  on conflict(level_code,skill_code,pattern_code) do update set contributor_count=excluded.contributor_count,
  sample_count=excluded.sample_count,success_rate=excluded.success_rate,updated_at=excluded.updated_at;
 end if;
 return true;
end;
$$;
revoke all on function nahtive_deletion_private.recompute_collective(text,text,text) from public,anon,authenticated,service_role;
grant execute on function nahtive_deletion_private.recompute_collective(text,text,text) to service_role;
create function public.recompute_deletion_safe_collective_v1(p_level text,p_skill text,p_pattern text)
returns boolean language sql security invoker set search_path='' as
$$select nahtive_deletion_private.recompute_collective(p_level,p_skill,p_pattern)$$;
revoke all on function public.recompute_deletion_safe_collective_v1(text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.recompute_deletion_safe_collective_v1(text,text,text) to service_role;

-- Explicit claimed request only. Retain aggregate cost totals by day/service,
-- never the UUID actor. Remove only the owner's contributions and repair the
-- affected aggregate groups in the same transaction. Converse usage leases,
-- active Auth/session and provider data remain separate gates, not erased here.
create function nahtive_deletion_private.clean_learning_data(p_job uuid,p_claim uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.account_deletion_jobs_v1%rowtype; k record; usage_count bigint; contribution_count bigint:=0;
begin
 if not exists(select 1 from public.account_deletion_worker_policy_v1 where singleton and enabled) then return null; end if;
 select * into j from public.account_deletion_jobs_v1 where job_id=p_job and claim_token=p_claim and phase='preflight'
 and lease_until>statement_timestamp() and not needs_review for update;
 if not found then return null; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(j.user_id::text,7505));
 if not exists(select 1 from public.account_deletion_requests_v1 r where r.user_id=j.user_id and r.requested_at=j.requested_at and r.billing_consent_version='delete-web-cancel-now-v1')
 or exists(select 1 from public.billing_entitlements where user_id=j.user_id and founder)
 or exists(select 1 from public.lesson_generation_requests where user_id=j.user_id and status='pending')
 or exists(select 1 from public.lesson_voice_sessions_v1 where user_id=j.user_id and expires_at>statement_timestamp())
 or exists(select 1 from public.converse_sessions_v1 where user_id=j.user_id and expires_at>statement_timestamp())
 or exists(select 1 from public.converse_live_leases_v1 where user_id=j.user_id and (state<>'closed' or uncertain_at is not null))
 or j.requested_at>statement_timestamp()-interval '10 minutes' then return null; end if;
 -- Try the group lock rather than waiting while holding the user lock.
 -- PostgreSQL retries at the worker boundary if a concurrent writer is busy.
 lock table public.ai_collective_contributions in share row exclusive mode nowait;
 with removed as (delete from public.ai_service_daily_usage where actor=j.user_id::text returning day,service,used)
 insert into public.ai_service_daily_usage(actor,day,service,used)
 select 'deleted-aggregate',day,service,sum(used)::integer from removed group by day,service
 on conflict(actor,day,service) do update set used=public.ai_service_daily_usage.used+excluded.used;
 get diagnostics usage_count=row_count;
 for k in select distinct level_code,skill_code,pattern_code from public.ai_collective_contributions where user_id=j.user_id loop
  delete from public.ai_collective_contributions where user_id=j.user_id and level_code=k.level_code and skill_code=k.skill_code and pattern_code=k.pattern_code;
  contribution_count:=contribution_count+1;
  perform nahtive_deletion_private.recompute_collective(k.level_code,k.skill_code,k.pattern_code);
 end loop;
 return jsonb_build_object('owner',j.user_id,'jobId',j.job_id,'usageGroups',usage_count,'collectiveGroups',contribution_count,
 'learningResidualCleared',not exists(select 1 from public.ai_service_daily_usage where actor=j.user_id::text) and
 not exists(select 1 from public.ai_collective_contributions where user_id=j.user_id));
end;
$$;
revoke all on function nahtive_deletion_private.clean_learning_data(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function nahtive_deletion_private.clean_learning_data(uuid,uuid) to service_role;
create function public.clean_account_deletion_learning_v1(p_job uuid,p_claim uuid)
returns jsonb language sql security invoker set search_path='' as
$$select nahtive_deletion_private.clean_learning_data(p_job,p_claim)$$;
revoke all on function public.clean_account_deletion_learning_v1(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.clean_account_deletion_learning_v1(uuid,uuid) to service_role;
commit;
