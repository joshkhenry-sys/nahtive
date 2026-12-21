-- Read-only catalog check. No user rows, writes, grants, or provider calls.
-- Run against the intended staging project; compare results before promotion.
WITH expected(signature) AS (
  VALUES ('public.converse_start_v1(uuid,text)'),
         ('public.converse_reserve_turn_v1(uuid,uuid)'),
         ('public.lesson_voice_start_v1(uuid,text,text,text,text,text)'),
         ('public.lesson_voice_reserve_turn_v1(uuid,uuid)'),
         ('public.consume_live_conversation_usage(uuid,text,text,text)')
), routines AS (
  SELECT e.signature, p.oid, p.prosecdef
    FROM expected e LEFT JOIN pg_proc p ON p.oid=to_regprocedure(e.signature)
)
SELECT
  (SELECT relrowsecurity FROM pg_class WHERE oid=to_regclass('public.generated_lessons')) AS lessons_rls,
  (SELECT relrowsecurity FROM pg_class WHERE oid=to_regclass('public.learner_generated_attempts')) AS attempts_rls,
  (SELECT relrowsecurity FROM pg_class WHERE oid=to_regclass('public.converse_sessions_v1')) AS converse_rls,
  (SELECT relrowsecurity FROM pg_class WHERE oid=to_regclass('public.lesson_voice_sessions_v1')) AS lesson_voice_rls,
  (SELECT bool_and(has_column_privilege('service_role','public.generated_lessons',c,'SELECT')) FROM unnest(ARRAY['id','user_id','lesson_data','created_at']) AS c) AS lesson_required_read,
  (SELECT bool_and(has_column_privilege('service_role','public.learner_generated_attempts',c,'SELECT')) FROM unnest(ARRAY['user_id','lesson_id']) AS c) AS attempt_required_read,
  has_table_privilege('service_role','public.generated_lessons','SELECT') AS lesson_broad_read,
  has_table_privilege('service_role','public.learner_generated_attempts','SELECT') AS attempt_broad_read,
  has_column_privilege('service_role','public.learner_generated_attempts','transcript','SELECT') AS attempt_transcript_read,
  has_column_privilege('service_role','public.generated_lessons','lesson_data','UPDATE') AS lesson_write_access,
  jsonb_object_agg(signature,jsonb_build_object(
    'exists',oid IS NOT NULL,
    'anon_execute',has_function_privilege('anon',oid,'EXECUTE'),
    'authenticated_execute',has_function_privilege('authenticated',oid,'EXECUTE'),
    'service_execute',has_function_privilege('service_role',oid,'EXECUTE'),
    'definer',prosecdef
  )) AS voice_rpc_privileges
FROM routines;
