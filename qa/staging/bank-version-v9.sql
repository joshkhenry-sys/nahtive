-- QA-05: STAGING ONLY. Verify against a copy of the database before promotion.
-- Revisions are new immutable bank rows; previous issue and attempt rows are retained.
BEGIN;
ALTER TABLE public.curriculum_bank_issues_v8
 DROP CONSTRAINT curriculum_bank_issues_v8_user_id_objective_id_variant_key,
 ADD CONSTRAINT curriculum_bank_issues_v9_user_id_bank_id_key UNIQUE (user_id,bank_id);

CREATE OR REPLACE FUNCTION public.issue_curriculum_bank_lesson_v8(p_user uuid, p_request uuid, p_objective text, p_level text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
 r public.lesson_generation_requests%rowtype;
 b public.curriculum_lesson_bank_v8%rowtype;
 o public.learning_objectives%rowtype;
 l jsonb;
 done jsonb;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user::text,0));
 perform public.lesson_generation_quota(p_user);
 select * into r from public.lesson_generation_requests where user_id=p_user and request_id=p_request;
 if not found or r.status not in ('pending','completed') then
  return jsonb_build_object('status','invalid_reservation');
 end if;
 if r.status='completed' then
  return jsonb_build_object('status','completed','lesson',r.result,'quota',public.lesson_generation_quota(p_user));
 end if;
 select * into o from public.learning_objectives where id=p_objective;
 if not found or left(o.id,2)<>p_level then return jsonb_build_object('status','invalid_objective'); end if;
 select * into b from public.curriculum_lesson_bank_v8 candidate
 where candidate.objective_id=o.id and candidate.level_code=p_level and candidate.published
 and not exists (select 1 from public.curriculum_bank_issues_v8 issued where issued.user_id=p_user and issued.bank_id=candidate.id)
 order by candidate.variant,candidate.content_version desc limit 1;
 if not found then return jsonb_build_object('status','miss'); end if;
 l := b.lesson || jsonb_build_object('id','GEN-'||pg_catalog.gen_random_uuid()::text,'code',p_level||'.GEN','generated',true,
  'curriculumVersion','progression-v1','adaptiveVersion',6,'qualityVersion',7,
  'qualityObjective',jsonb_build_object('id',o.id,'type',o.objective_type,'objective',o.objective,'evidence',o.evidence_of_learning),
  'contentSource','curriculum_bank','bankLessonId',b.id,'bankVersion',b.content_version);
 insert into public.curriculum_bank_issues_v8(user_id,request_id,bank_id,objective_id,variant,lesson_id)
 values(p_user,p_request,b.id,b.objective_id,b.variant,l->>'id');
 done := public.finish_lesson_generation_v2(p_user,p_request,true,l);
 if done->>'status'<>'completed' then raise exception 'Bank reservation could not be finalized'; end if;
 return jsonb_build_object('status','completed','lesson',l,'quota',done->'quota');
end;
$function$


;

-- Explicit service-only replacement for an unfinished retired issue. No
-- generation reservation is made or charged. Repeated calls return the same
-- replacement ID. A completed historical issue is never overwritten.
CREATE OR REPLACE FUNCTION public.refresh_curriculum_bank_lesson_v9(p_user uuid,p_lesson text)
 RETURNS jsonb LANGUAGE plpgsql SET search_path TO ''
AS $fn$
DECLARE
 old_issue public.curriculum_bank_issues_v8%rowtype;
 next_issue public.curriculum_bank_issues_v8%rowtype;
 old_bank public.curriculum_lesson_bank_v8%rowtype;
 new_bank public.curriculum_lesson_bank_v8%rowtype;
 obj public.learning_objectives%rowtype;
 new_id text;
 payload jsonb;
BEGIN
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user::text,0));
 SELECT * INTO old_issue FROM public.curriculum_bank_issues_v8 WHERE user_id=p_user AND lesson_id=p_lesson;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','not_owned'); END IF;
 SELECT * INTO old_bank FROM public.curriculum_lesson_bank_v8 WHERE id=old_issue.bank_id;
 IF old_bank.published THEN RETURN jsonb_build_object('status','current','bankId',old_bank.id); END IF;
 IF EXISTS(SELECT 1 FROM public.learner_generated_attempts WHERE user_id=p_user AND lesson_id=p_lesson) THEN
  RETURN jsonb_build_object('status','historical_complete','bankId',old_bank.id);
 END IF;
 SELECT * INTO new_bank FROM public.curriculum_lesson_bank_v8
 WHERE objective_id=old_bank.objective_id AND variant=old_bank.variant AND published
 AND content_version>old_bank.content_version ORDER BY content_version DESC LIMIT 1;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','retired_no_replacement'); END IF;
 SELECT * INTO obj FROM public.learning_objectives WHERE id=new_bank.objective_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Missing canonical objective'; END IF;
 SELECT * INTO next_issue FROM public.curriculum_bank_issues_v8 WHERE user_id=p_user AND bank_id=new_bank.id;
 IF FOUND THEN new_id:=next_issue.lesson_id;
 ELSE
  new_id:='GEN-'||pg_catalog.gen_random_uuid()::text;
  INSERT INTO public.curriculum_bank_issues_v8(user_id,request_id,bank_id,objective_id,variant,lesson_id)
  VALUES(p_user,pg_catalog.gen_random_uuid(),new_bank.id,new_bank.objective_id,new_bank.variant,new_id);
 END IF;
 payload:=new_bank.lesson||jsonb_build_object('id',new_id,'code',new_bank.level_code||'.GEN','generated',true,
 'curriculumVersion','progression-v1','adaptiveVersion',6,'qualityVersion',7,
 'qualityObjective',jsonb_build_object('id',obj.id,'type',obj.objective_type,'objective',obj.objective,'evidence',obj.evidence_of_learning),
 'contentSource','curriculum_bank','bankLessonId',new_bank.id,'bankVersion',new_bank.content_version);
 -- Existing generated_lessons storage remains compatible with older clients.
 -- Client wrapper must attach metadata from the already loaded curriculum catalog.
 RETURN jsonb_build_object('status','replacement','lesson',payload,'replaces',p_lesson);
END;
$fn$;
REVOKE ALL ON FUNCTION public.refresh_curriculum_bank_lesson_v9(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_curriculum_bank_lesson_v9(uuid,text) TO service_role;
COMMIT;

-- Release tests (in a disposable database):
-- 1. Two concurrent calls for same owned retired unfinished issue return same replacement.
-- 2. Old issue and history remain unchanged; reservation/daily count unchanged.
-- 3. Unknown/cross-user IDs return not_owned; anon/authenticated cannot execute.
-- 4. Historical completed lesson returns historical_complete and its old ID.
-- 5. Normal issuance selects only published current version; old issue does not block it.
-- 6. No replacement available -> clear retired_no_replacement, no inserted issue.
-- 7. Verify rollback before schema adoption. Do not re-add old uniqueness constraint
-- once multiple versions exist: rollback must preserve all historical issue rows.
