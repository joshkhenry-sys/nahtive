-- Phase 7: one first curriculum check per owned lesson. Learning evidence, not certified proficiency.
create table public.learner_curriculum_checks_v7 (
 user_id uuid not null references auth.users(id) on delete cascade,
 objective_id text not null references public.learning_objectives(id) on delete cascade,
 lesson_id text not null,
 score smallint not null check(score between 0 and 100),
 criterion_met boolean not null,
 eligible boolean not null,
 basis text not null check(basis in ('unaided_listening_first_response','grammar_first_response','independent_lexical_retrieval','first_unassisted_communication')),
 recorded_at timestamptz not null default statement_timestamp(),
 primary key(user_id,objective_id,lesson_id),
 foreign key(user_id,lesson_id) references public.generated_lessons(user_id,id) on delete cascade,
 check(not criterion_met or eligible)
);
create index learner_curriculum_checks_v7_lesson_idx on public.learner_curriculum_checks_v7(user_id,lesson_id);
alter table public.learner_curriculum_checks_v7 enable row level security;
revoke all on public.learner_curriculum_checks_v7 from public,anon,authenticated;
grant select on public.learner_curriculum_checks_v7 to authenticated;
grant insert(user_id,objective_id,lesson_id,score,criterion_met,eligible,basis) on public.learner_curriculum_checks_v7 to authenticated;
grant select,insert,delete on public.learner_curriculum_checks_v7 to service_role;
create policy "Own curriculum check read" on public.learner_curriculum_checks_v7 for select to authenticated using ((select auth.uid())=user_id);
create policy "Own curriculum check insert" on public.learner_curriculum_checks_v7 for insert to authenticated with check (
 (select auth.uid())=user_id and exists(select 1 from public.generated_lessons l where l.user_id=(select auth.uid()) and l.id=lesson_id and l.lesson_data#>>'{curriculum,objectiveId}'=objective_id)
);
-- Invoker uses the caller's existing row policies; no RLS bypass. Server timestamps and atomic lock.
create function public.record_curriculum_evidence_v7(p_objective text,p_lesson text,p_score integer,p_criterion boolean,p_eligible boolean,p_basis text) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare
 v_user uuid:=auth.uid(); v_now timestamptz:=clock_timestamp();
 v_prev public.learner_competency_progress%rowtype;
 v_type text; v_threshold numeric; v_basis text; v_pass boolean; v_added integer;
 v_miss timestamptz; v_first timestamptz; v_last timestamptz; v_passes integer;
 v_days integer; v_confidence text; v_score numeric; v_due timestamptz; v_evidence jsonb;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_score is null or p_score not between 0 and 100 or p_criterion is null or p_eligible is null then raise exception 'Invalid check'; end if;
 select o.objective_type,o.mastery_threshold into v_type,v_threshold from public.learning_objectives o
 join public.generated_lessons l on l.user_id=v_user and l.id=p_lesson and l.lesson_data#>>'{curriculum,objectiveId}'=o.id
 where o.id=p_objective;
 if not found then raise exception 'Unknown owned curriculum lesson' using errcode='42501'; end if;
 v_basis:=case v_type when 'listening' then 'unaided_listening_first_response' when 'grammar' then 'grammar_first_response' when 'lexis' then 'independent_lexical_retrieval' else 'first_unassisted_communication' end;
 if p_basis is distinct from v_basis then raise exception 'Evidence basis mismatch'; end if;
 v_pass:=p_eligible and p_criterion and p_score>=v_threshold;
 perform pg_advisory_xact_lock(hashtextextended(v_user::text||':'||p_objective,0));
 select * into v_prev from public.learner_competency_progress where user_id=v_user and competency_id=p_objective for update;
 -- Do not rewrite any existing historical lesson result.
 if exists(select 1 from jsonb_array_elements(coalesce(v_prev.evidence,'[]'::jsonb)) x where x->>'lessonId'=p_lesson) then return to_jsonb(v_prev); end if;
 insert into public.learner_curriculum_checks_v7(user_id,objective_id,lesson_id,score,criterion_met,eligible,basis)
 values(v_user,p_objective,p_lesson,p_score,v_pass,p_eligible,p_basis) on conflict do nothing;
 get diagnostics v_added=row_count;
 if v_added=0 then return to_jsonb(v_prev); end if;
 -- Only independent first-response success can move a review outward. Failures reset the qualifying streak.
 select max(recorded_at) into v_miss from public.learner_curriculum_checks_v7 where user_id=v_user and objective_id=p_objective and eligible and not criterion_met;
 select count(*),min(recorded_at),max(recorded_at) into v_passes,v_first,v_last from public.learner_curriculum_checks_v7
 where user_id=v_user and objective_id=p_objective and eligible and criterion_met and (v_miss is null or recorded_at>v_miss);
 if not p_eligible then
   v_score:=v_prev.current_score; v_confidence:=coalesce(v_prev.confidence,'emerging');
   v_due:=least(coalesce(v_prev.next_review_at,v_now+interval '1 day'),v_now+interval '1 day');
 elsif not v_pass then
   v_score:=p_score; v_confidence:=case when p_score>=50 then 'developing' else 'emerging' end; v_due:=v_now+interval '1 day';
 else
   v_score:=p_score;
   v_confidence:=case when (v_passes>=2 and v_last-v_first>=interval '24 hours') or (v_miss is null and v_prev.confidence in ('secure','mastered')) then 'secure' else 'developing' end;
   -- Successful checks in a single day cannot accelerate review intervals.
   select count(distinct (recorded_at at time zone 'UTC')::date) into v_passes from public.learner_curriculum_checks_v7 where user_id=v_user and objective_id=p_objective and eligible and criterion_met and (v_miss is null or recorded_at>v_miss);
   v_days:=case when v_confidence<>'secure' then 1 else (array[1,3,7,14,30])[least(greatest(v_passes,1),5)] end;
   v_due:=v_now+make_interval(days=>v_days);
 end if;
 v_evidence:=coalesce((select jsonb_agg(x order by ord) from jsonb_array_elements(coalesce(v_prev.evidence,'[]'::jsonb)) with ordinality as e(x,ord) where ord>jsonb_array_length(coalesce(v_prev.evidence,'[]'::jsonb))-9),'[]'::jsonb)
 ||jsonb_build_array(jsonb_build_object('lessonId',p_lesson,'score',p_score,'criterionMet',v_pass,'masteryEligible',p_eligible,'assessmentBasis',p_basis,'recordedAt',v_now,'version',7));
 insert into public.learner_competency_progress(user_id,competency_id,current_score,confidence,attempts,evidence,last_assessed_at,next_review_at,updated_at)
 values(v_user,p_objective,v_score,v_confidence,coalesce(v_prev.attempts,0)+1,v_evidence,v_now,v_due,v_now)
 on conflict(user_id,competency_id) do update set current_score=excluded.current_score,confidence=excluded.confidence,attempts=excluded.attempts,evidence=excluded.evidence,last_assessed_at=excluded.last_assessed_at,next_review_at=excluded.next_review_at,updated_at=excluded.updated_at
 returning * into v_prev;
 return to_jsonb(v_prev);
end $$;
revoke all on function public.record_curriculum_evidence_v7(text,text,integer,boolean,boolean,text) from public,anon;
grant execute on function public.record_curriculum_evidence_v7(text,text,integer,boolean,boolean,text) to authenticated;
