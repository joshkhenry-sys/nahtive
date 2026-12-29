-- QA-04: staging migration. Apply only after review and tested rollout.
-- Preserve legacy practice history. V9 is a separate authoritative task-evidence
-- store; nothing in legacy browser-writable progress can become V9 evidence.
BEGIN;
CREATE TABLE public.curriculum_stage_attempts_v9 (
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 lesson_id text NOT NULL REFERENCES public.curriculum_bank_issues_v8(lesson_id) ON DELETE CASCADE,
 bank_id text NOT NULL REFERENCES public.curriculum_lesson_bank_v8(id) ON DELETE RESTRICT,
 objective_id text NOT NULL REFERENCES public.learning_objectives(id) ON DELETE RESTRICT,
 stage text NOT NULL CHECK(stage IN ('listening','grammar','lexis','communication')),
 task_index smallint NOT NULL CHECK(task_index BETWEEN 0 AND 1),
 fingerprint text NOT NULL CHECK(fingerprint ~ '^[0-9a-f]{64}$'),
 assisted boolean NOT NULL,
 lease uuid,
 leased_until timestamptz,
 score smallint CHECK(score BETWEEN 0 AND 100),
 criterion_met boolean,
 result jsonb,
 recorded_at timestamptz,
 PRIMARY KEY(user_id,lesson_id,stage,task_index),
 CHECK ((score IS NULL AND criterion_met IS NULL AND result IS NULL AND recorded_at IS NULL) OR
        (score IS NOT NULL AND criterion_met IS NOT NULL AND result IS NOT NULL AND recorded_at IS NOT NULL AND lease IS NULL AND leased_until IS NULL))
);
CREATE TABLE public.curriculum_verified_evidence_v9 (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 lesson_id text NOT NULL REFERENCES public.curriculum_bank_issues_v8(lesson_id) ON DELETE CASCADE,
 bank_id text NOT NULL REFERENCES public.curriculum_lesson_bank_v8(id) ON DELETE RESTRICT,
 objective_id text NOT NULL REFERENCES public.learning_objectives(id) ON DELETE RESTRICT,
 basis text NOT NULL CHECK(basis IN ('canonical_listening_answer','server_grammar_assessment','server_lexical_assessment','server_communication_assessment')),
 score smallint NOT NULL CHECK(score BETWEEN 0 AND 100),
 eligible boolean NOT NULL,
 criterion_met boolean NOT NULL CHECK(NOT criterion_met OR eligible),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(user_id,lesson_id,objective_id)
);
CREATE INDEX curriculum_verified_evidence_v9_review_idx ON public.curriculum_verified_evidence_v9(user_id,objective_id,recorded_at);
CREATE TABLE public.learner_verified_progress_v9 (
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 competency_id text NOT NULL REFERENCES public.learning_objectives(id) ON DELETE RESTRICT,
 current_score numeric CHECK(current_score BETWEEN 0 AND 100),
 confidence text NOT NULL CHECK(confidence IN ('emerging','developing','secure')),
 attempts integer NOT NULL CHECK(attempts>0),
 evidence jsonb NOT NULL,
 last_assessed_at timestamptz NOT NULL,
 next_review_at timestamptz NOT NULL,
 updated_at timestamptz NOT NULL,
 PRIMARY KEY(user_id,competency_id)
);
ALTER TABLE public.curriculum_stage_attempts_v9 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.curriculum_verified_evidence_v9 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learner_verified_progress_v9 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.curriculum_stage_attempts_v9,public.curriculum_verified_evidence_v9,public.learner_verified_progress_v9 FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.curriculum_stage_attempts_v9 TO service_role;
GRANT SELECT,INSERT ON public.curriculum_verified_evidence_v9 TO service_role;
GRANT SELECT,INSERT,UPDATE ON public.learner_verified_progress_v9 TO service_role;
GRANT SELECT ON public.learner_verified_progress_v9 TO authenticated;
CREATE POLICY own_verified_progress_v9 ON public.learner_verified_progress_v9 FOR SELECT TO authenticated USING ((SELECT auth.uid())=user_id);

-- Immutable issued task; gateway has authenticated the user via Auth /user.
-- The canonical content returned here is service-only, never returned to client.
CREATE FUNCTION public.claim_curriculum_stage_v9(p_user uuid,p_lesson text,p_stage text,p_task integer,p_fingerprint text,p_assisted boolean)
RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $fn$
DECLARE
 b public.curriculum_lesson_bank_v8%rowtype; o public.learning_objectives%rowtype;
 i public.curriculum_bank_issues_v8%rowtype; a public.curriculum_stage_attempts_v9%rowtype;
 expected text; token uuid:=pg_catalog.gen_random_uuid(); task_count integer;
BEGIN
 IF p_user IS NULL OR p_lesson IS NULL OR p_fingerprint IS NULL OR p_fingerprint !~ '^[0-9a-f]{64}$' OR p_assisted IS NULL OR p_task IS NULL THEN
  RAISE EXCEPTION 'Invalid submission' USING ERRCODE='22023';
 END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user::text||':'||p_lesson,0));
 SELECT * INTO i FROM public.curriculum_bank_issues_v8 WHERE user_id=p_user AND lesson_id=p_lesson;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','not_owned'); END IF;
 SELECT * INTO b FROM public.curriculum_lesson_bank_v8 WHERE id=i.bank_id AND objective_id=i.objective_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Canonical content is missing'; END IF;
 SELECT * INTO o FROM public.learning_objectives WHERE id=i.objective_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Canonical objective is missing'; END IF;
 expected:=CASE o.objective_type WHEN 'listening' THEN 'listening' WHEN 'grammar' THEN 'grammar' WHEN 'lexis' THEN 'lexis' ELSE 'communication' END;
 task_count:=CASE WHEN expected='grammar' THEN 2 ELSE 1 END;
 IF p_stage IS DISTINCT FROM expected OR p_task<0 OR p_task>=task_count THEN RETURN jsonb_build_object('status','invalid_task'); END IF;
 SELECT * INTO a FROM public.curriculum_stage_attempts_v9 WHERE user_id=p_user AND lesson_id=p_lesson AND stage=p_stage AND task_index=p_task;
 IF FOUND THEN
  IF a.fingerprint<>p_fingerprint OR a.assisted<>p_assisted THEN
   RETURN jsonb_build_object('status',CASE WHEN a.score IS NULL THEN 'first_response_pending' ELSE 'first_response_recorded' END);
  END IF;
  IF a.score IS NOT NULL THEN RETURN jsonb_build_object('status','recorded','result',a.result,'score',a.score,'criterionMet',a.criterion_met,'eligible',NOT a.assisted); END IF;
  IF a.leased_until>clock_timestamp() THEN RETURN jsonb_build_object('status','processing'); END IF;
 END IF;
 IF NOT b.published THEN RETURN jsonb_build_object('status','retired'); END IF;
 INSERT INTO public.curriculum_stage_attempts_v9(user_id,lesson_id,bank_id,objective_id,stage,task_index,fingerprint,assisted,lease,leased_until)
 VALUES(p_user,p_lesson,b.id,o.id,p_stage,p_task,p_fingerprint,p_assisted,token,clock_timestamp()+interval '3 minutes')
 ON CONFLICT(user_id,lesson_id,stage,task_index) DO UPDATE SET lease=excluded.lease,leased_until=excluded.leased_until;
 RETURN jsonb_build_object('status','claimed','lease',token,'bankId',b.id,'level',b.level_code,'lesson',b.lesson,'objective',jsonb_build_object('id',o.id,'type',o.objective_type,'description',o.objective,'evidence',o.evidence_of_learning),'threshold',o.mastery_threshold);
END;
$fn$;

-- Technical errors release only the lease, preserving the first submitted
-- answer hash. A server-confirmed unobservable conversation has no assessed
-- speech, so it can start again. A graded wrong answer cannot be erased.
CREATE FUNCTION public.release_curriculum_stage_v9(p_user uuid,p_lesson text,p_stage text,p_task integer,p_lease uuid,p_no_observation boolean)
RETURNS boolean LANGUAGE plpgsql SET search_path='' AS $fn$
BEGIN
 IF p_no_observation AND p_stage IN ('communication','listening') THEN
  DELETE FROM public.curriculum_stage_attempts_v9 WHERE user_id=p_user AND lesson_id=p_lesson AND stage=p_stage AND task_index=p_task AND lease=p_lease AND score IS NULL;
 ELSE
  UPDATE public.curriculum_stage_attempts_v9 SET lease=NULL,leased_until=NULL WHERE user_id=p_user AND lesson_id=p_lesson AND stage=p_stage AND task_index=p_task AND lease=p_lease AND score IS NULL;
 END IF;
 RETURN FOUND;
END;
$fn$;

-- Only the server grader can finalize. Stage results and receipt creation are
-- atomic. Scores cannot be changed by retrying, and partial grammar evidence
-- is not promoted to objective mastery.
CREATE FUNCTION public.finish_curriculum_stage_v9(p_user uuid,p_lesson text,p_stage text,p_task integer,p_lease uuid,p_score integer,p_criterion boolean,p_result jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $fn$
DECLARE
 a public.curriculum_stage_attempts_v9%rowtype; b public.curriculum_lesson_bank_v8%rowtype; o public.learning_objectives%rowtype;
 prev public.learner_verified_progress_v9%rowtype; receipt public.curriculum_verified_evidence_v9%rowtype;
 n integer; needed integer; mean_score integer; all_met boolean; independent boolean; qualified boolean; basis text;
 miss timestamptz; first_pass timestamptz; last_pass timestamptz; days_count integer; conf text; due timestamptz; current_value numeric; hist jsonb;
 stamp timestamptz:=clock_timestamp();
BEGIN
 IF p_score IS NULL OR p_score NOT BETWEEN 0 AND 100 OR p_criterion IS NULL OR p_result IS NULL OR jsonb_typeof(p_result)<>'object' OR length(p_result::text)>40000 OR p_lease IS NULL THEN RAISE EXCEPTION 'Invalid server assessment'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user::text||':'||p_lesson,0));
 SELECT * INTO a FROM public.curriculum_stage_attempts_v9 WHERE user_id=p_user AND lesson_id=p_lesson AND stage=p_stage AND task_index=p_task FOR UPDATE;
 IF NOT FOUND OR a.lease IS DISTINCT FROM p_lease OR a.score IS NOT NULL OR a.leased_until IS NULL OR a.leased_until<stamp THEN RETURN jsonb_build_object('status','stale_lease'); END IF;
 SELECT * INTO b FROM public.curriculum_lesson_bank_v8 WHERE id=a.bank_id AND objective_id=a.objective_id FOR SHARE;
 IF NOT FOUND OR NOT b.published THEN RETURN jsonb_build_object('status','retired'); END IF;
 SELECT * INTO o FROM public.learning_objectives WHERE id=a.objective_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Canonical objective is missing'; END IF;
 -- Lock by objective as well so different issued versions cannot race the review schedule.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user::text||':objective:'||o.id,0));
 stamp:=clock_timestamp();
 UPDATE public.curriculum_stage_attempts_v9 SET score=p_score,criterion_met=p_criterion,recorded_at=stamp,result=p_result,lease=NULL,leased_until=NULL
 WHERE user_id=p_user AND lesson_id=p_lesson AND stage=p_stage AND task_index=p_task;
 needed:=CASE WHEN p_stage='grammar' THEN 2 ELSE 1 END;
 SELECT count(*),round(avg(score))::integer,bool_and(criterion_met),bool_and(NOT assisted)
 INTO n,mean_score,all_met,independent FROM public.curriculum_stage_attempts_v9 WHERE user_id=p_user AND lesson_id=p_lesson AND stage=p_stage AND score IS NOT NULL;
 IF n<needed THEN RETURN jsonb_build_object('status','recorded','result',p_result,'score',p_score,'criterionMet',p_criterion,'eligible',NOT a.assisted); END IF;
 basis:=CASE p_stage WHEN 'listening' THEN 'canonical_listening_answer' WHEN 'grammar' THEN 'server_grammar_assessment' WHEN 'lexis' THEN 'server_lexical_assessment' ELSE 'server_communication_assessment' END;
 qualified:=independent AND all_met AND mean_score>=o.mastery_threshold;
 INSERT INTO public.curriculum_verified_evidence_v9(user_id,lesson_id,bank_id,objective_id,basis,score,eligible,criterion_met,recorded_at)
 VALUES(p_user,p_lesson,b.id,o.id,basis,mean_score,independent,qualified,stamp)
 ON CONFLICT(user_id,lesson_id,objective_id) DO NOTHING RETURNING * INTO receipt;
 IF FOUND THEN
  SELECT * INTO prev FROM public.learner_verified_progress_v9 WHERE user_id=p_user AND competency_id=o.id FOR UPDATE;
  SELECT max(recorded_at) INTO miss FROM public.curriculum_verified_evidence_v9 WHERE user_id=p_user AND objective_id=o.id AND eligible AND NOT criterion_met;
  SELECT min(recorded_at),max(recorded_at),count(DISTINCT (recorded_at AT TIME ZONE 'UTC')::date) INTO first_pass,last_pass,days_count
  FROM public.curriculum_verified_evidence_v9 WHERE user_id=p_user AND objective_id=o.id AND eligible AND criterion_met AND (miss IS NULL OR recorded_at>miss);
  IF NOT independent THEN
   current_value:=prev.current_score; conf:=coalesce(prev.confidence,'emerging'); due:=least(coalesce(prev.next_review_at,stamp+interval '1 day'),stamp+interval '1 day');
  ELSIF NOT qualified THEN
   current_value:=mean_score; conf:=CASE WHEN mean_score>=50 THEN 'developing' ELSE 'emerging' END; due:=stamp+interval '1 day';
  ELSE
   current_value:=mean_score;
   conf:=CASE WHEN last_pass-first_pass>=interval '24 hours' THEN 'secure' ELSE 'developing' END;
   due:=stamp+make_interval(days=>CASE WHEN conf='secure' THEN (ARRAY[1,3,7,14,30])[least(greatest(days_count,1),5)] ELSE 1 END);
  END IF;
  SELECT coalesce(jsonb_agg(x ORDER BY ord),'[]'::jsonb) INTO hist FROM jsonb_array_elements(coalesce(prev.evidence,'[]'::jsonb)) WITH ORDINALITY e(x,ord) WHERE ord>jsonb_array_length(coalesce(prev.evidence,'[]'::jsonb))-9;
  hist:=hist||jsonb_build_array(jsonb_build_object('lessonId',p_lesson,'bankId',b.id,'score',mean_score,'criterionMet',qualified,'masteryEligible',independent,'assessmentBasis',basis,'recordedAt',stamp,'version',9,'observation','client-reported participation; server-scored response'));
  INSERT INTO public.learner_verified_progress_v9(user_id,competency_id,current_score,confidence,attempts,evidence,last_assessed_at,next_review_at,updated_at)
  VALUES(p_user,o.id,current_value,conf,coalesce(prev.attempts,0)+1,hist,stamp,due,stamp)
  ON CONFLICT(user_id,competency_id) DO UPDATE SET current_score=excluded.current_score,confidence=excluded.confidence,attempts=excluded.attempts,evidence=excluded.evidence,last_assessed_at=excluded.last_assessed_at,next_review_at=excluded.next_review_at,updated_at=excluded.updated_at;
 END IF;
 RETURN jsonb_build_object('status','recorded','result',p_result,'score',p_score,'criterionMet',p_criterion,'eligible',NOT a.assisted);
END;
$fn$;
REVOKE ALL ON FUNCTION public.claim_curriculum_stage_v9(uuid,text,text,integer,text,boolean),public.release_curriculum_stage_v9(uuid,text,text,integer,uuid,boolean),public.finish_curriculum_stage_v9(uuid,text,text,integer,uuid,integer,boolean,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_curriculum_stage_v9(uuid,text,text,integer,text,boolean),public.release_curriculum_stage_v9(uuid,text,text,integer,uuid,boolean),public.finish_curriculum_stage_v9(uuid,text,text,integer,uuid,integer,boolean,jsonb) TO service_role;
COMMIT;
