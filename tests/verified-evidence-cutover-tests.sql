DO $$
BEGIN
 IF has_table_privilege('authenticated','public.learner_competency_progress','INSERT,UPDATE,DELETE') OR has_function_privilege('authenticated','public.record_curriculum_evidence_v7(text,text,integer,boolean,boolean,text)','EXECUTE') THEN RAISE EXCEPTION 'Legacy direct writes still allowed'; END IF;
 IF (SELECT score FROM public.learner_competency_progress LIMIT 1)<>100 OR NOT has_table_privilege('authenticated','public.learner_competency_progress','SELECT') THEN RAISE EXCEPTION 'Legacy history not preserved'; END IF;
END $$;
