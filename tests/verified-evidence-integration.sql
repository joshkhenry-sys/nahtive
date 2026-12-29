\set ON_ERROR_STOP on
SET ROLE service_role;
DO $$
DECLARE u uuid:='00000000-0000-4000-8000-000000000001'; v uuid:='00000000-0000-4000-8000-000000000002'; h text:=repeat('a',64); j text:=repeat('b',64); c jsonb; t uuid; k uuid;
BEGIN
 IF (SELECT count(*) FROM public.learner_verified_progress_v9)<>0 THEN RAISE EXCEPTION 'Legacy evidence imported'; END IF;
 IF public.claim_curriculum_stage_v9(v,'l1','listening',0,h,false)->>'status'<>'not_owned' THEN RAISE EXCEPTION 'Cross-owner claim'; END IF;
 IF public.claim_curriculum_stage_v9(u,'l1','lexis',0,h,false)->>'status'<>'invalid_task' THEN RAISE EXCEPTION 'Wrong task accepted'; END IF;
 IF public.claim_curriculum_stage_v9(u,'r1','listening',0,h,false)->>'status'<>'retired' THEN RAISE EXCEPTION 'Retired accepted'; END IF;
 c:=public.claim_curriculum_stage_v9(u,'l1','listening',0,h,false); t:=(c->>'lease')::uuid;
 IF c->>'status'<>'claimed' OR t IS NULL THEN RAISE EXCEPTION 'Claim failed'; END IF;
 IF public.claim_curriculum_stage_v9(u,'l1','listening',0,h,false)->>'status'<>'processing' THEN RAISE EXCEPTION 'Concurrent claim'; END IF;
 IF public.finish_curriculum_stage_v9(u,'l1','listening',0,gen_random_uuid(),100,true,'{}')->>'status'<>'stale_lease' THEN RAISE EXCEPTION 'Wrong lease accepted'; END IF;
 IF public.finish_curriculum_stage_v9(u,'l1','listening',0,t,0,false,'{"correct":false}')->>'status'<>'recorded' THEN RAISE EXCEPTION 'Wrong first response not recorded'; END IF;
 IF public.claim_curriculum_stage_v9(u,'l1','listening',0,j,false)->>'status'<>'first_response_recorded' THEN RAISE EXCEPTION 'Overwriting recorded response'; END IF;
 IF (public.claim_curriculum_stage_v9(u,'l1','listening',0,h,false)->>'score')::int<>0 THEN RAISE EXCEPTION 'Cached result changed'; END IF;
 IF public.release_curriculum_stage_v9(u,'l1','listening',0,t,true) THEN RAISE EXCEPTION 'Erased grade'; END IF;
 IF (SELECT count(*) FROM public.curriculum_verified_evidence_v9 WHERE lesson_id='l1')<>1 THEN RAISE EXCEPTION 'Missing receipt or duplicate'; END IF;
 c:=public.claim_curriculum_stage_v9(u,'l2','listening',0,h,false); t:=(c->>'lease')::uuid;
 IF NOT public.release_curriculum_stage_v9(u,'l2','listening',0,t,false) THEN RAISE EXCEPTION 'Technical release failed'; END IF;
 IF public.claim_curriculum_stage_v9(u,'l2','listening',0,j,false)->>'status'<>'first_response_pending' THEN RAISE EXCEPTION 'Technical failure allowed replacement'; END IF;
 c:=public.claim_curriculum_stage_v9(u,'l2','listening',0,h,false); k:=(c->>'lease')::uuid;
 IF k IS NULL OR k=t THEN RAISE EXCEPTION 'Lease not renewed'; END IF;
 PERFORM public.finish_curriculum_stage_v9(u,'l2','listening',0,k,100,true,'{}');
 c:=public.claim_curriculum_stage_v9(u,'l3','listening',0,h,false); PERFORM public.finish_curriculum_stage_v9(u,'l3','listening',0,(c->>'lease')::uuid,100,true,'{}');
 IF (SELECT confidence FROM public.learner_verified_progress_v9 WHERE competency_id='L' AND user_id=u)<>'developing' THEN RAISE EXCEPTION 'Same-day secure mastery'; END IF;
 -- Simulate elapsed time without real waits. The first successful response is 25h old and prior failure 26h old.
 RESET ROLE;
 UPDATE public.curriculum_verified_evidence_v9 SET recorded_at=clock_timestamp()-interval '26 hours' WHERE lesson_id='l1';
 UPDATE public.curriculum_verified_evidence_v9 SET recorded_at=clock_timestamp()-interval '25 hours' WHERE lesson_id='l2';
 SET ROLE service_role;
 c:=public.claim_curriculum_stage_v9(u,'l4','listening',0,h,false); PERFORM public.finish_curriculum_stage_v9(u,'l4','listening',0,(c->>'lease')::uuid,100,true,'{}');
 IF (SELECT confidence FROM public.learner_verified_progress_v9 WHERE competency_id='L' AND user_id=u)<>'secure' THEN RAISE EXCEPTION 'Delayed retrieval missing'; END IF;
 c:=public.claim_curriculum_stage_v9(u,'g1','grammar',0,h,false); PERFORM public.finish_curriculum_stage_v9(u,'g1','grammar',0,(c->>'lease')::uuid,100,true,'{}');
 IF EXISTS(SELECT 1 FROM public.curriculum_verified_evidence_v9 WHERE lesson_id='g1') THEN RAISE EXCEPTION 'Partial grammar promoted'; END IF;
 c:=public.claim_curriculum_stage_v9(u,'g1','grammar',1,h,false); PERFORM public.finish_curriculum_stage_v9(u,'g1','grammar',1,(c->>'lease')::uuid,40,false,'{}');
 IF NOT EXISTS(SELECT 1 FROM public.curriculum_verified_evidence_v9 WHERE lesson_id='g1' AND score=70 AND NOT criterion_met) THEN RAISE EXCEPTION 'Grammar aggregation failed'; END IF;
 c:=public.claim_curriculum_stage_v9(u,'x1','lexis',0,h,true); PERFORM public.finish_curriculum_stage_v9(u,'x1','lexis',0,(c->>'lease')::uuid,100,true,'{}');
 IF NOT EXISTS(SELECT 1 FROM public.curriculum_verified_evidence_v9 WHERE lesson_id='x1' AND NOT eligible AND NOT criterion_met) OR (SELECT current_score FROM public.learner_verified_progress_v9 WHERE competency_id='X' AND user_id=u) IS NOT NULL THEN RAISE EXCEPTION 'Assisted evidence promoted'; END IF;
 c:=public.claim_curriculum_stage_v9(u,'c1','communication',0,h,false); IF NOT public.release_curriculum_stage_v9(u,'c1','communication',0,(c->>'lease')::uuid,true) THEN RAISE EXCEPTION 'Unobservable release failed'; END IF;
 IF EXISTS(SELECT 1 FROM public.curriculum_verified_evidence_v9 WHERE lesson_id='c1') THEN RAISE EXCEPTION 'No observation scored'; END IF;
 c:=public.claim_curriculum_stage_v9(u,'c1','communication',0,j,false); IF c->>'status'<>'claimed' THEN RAISE EXCEPTION 'Unobservable retry blocked'; END IF;
 PERFORM public.finish_curriculum_stage_v9(u,'c1','communication',0,(c->>'lease')::uuid,88,true,'{}');
 c:=public.claim_curriculum_stage_v9(v,'other','listening',0,h,false); PERFORM public.finish_curriculum_stage_v9(v,'other','listening',0,(c->>'lease')::uuid,100,true,'{}');
END $$;
RESET ROLE;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
DO $$
BEGIN
 IF (SELECT count(*) FROM public.learner_verified_progress_v9)<>4 THEN RAISE EXCEPTION 'RLS owner isolation failed'; END IF;
 IF EXISTS(SELECT 1 FROM public.learner_verified_progress_v9 WHERE user_id='00000000-0000-4000-8000-000000000002') THEN RAISE EXCEPTION 'Other user visible'; END IF;
 IF has_table_privilege(current_user,'public.learner_verified_progress_v9','INSERT,UPDATE,DELETE') OR has_table_privilege(current_user,'public.curriculum_verified_evidence_v9','SELECT,INSERT,UPDATE,DELETE') OR has_table_privilege(current_user,'public.curriculum_stage_attempts_v9','SELECT,INSERT,UPDATE,DELETE') THEN RAISE EXCEPTION 'Client privileges too broad'; END IF;
 IF has_function_privilege(current_user,'public.finish_curriculum_stage_v9(uuid,text,text,integer,uuid,integer,boolean,jsonb)','EXECUTE') OR has_function_privilege('anon','public.claim_curriculum_stage_v9(uuid,text,text,integer,text,boolean)','EXECUTE') OR has_function_privilege(current_user,'public.release_curriculum_stage_v9(uuid,text,text,integer,uuid,boolean)','EXECUTE') THEN RAISE EXCEPTION 'Client RPC exposed'; END IF;
END $$;
RESET ROLE;
