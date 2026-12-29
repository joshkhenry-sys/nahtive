-- Only after verified gateway, web/native deployments and QA are approved.
-- This intentionally blocks obsolete clients from writing legacy mastery;
-- historical rows and practice tables remain untouched/readable.
BEGIN;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.learner_competency_progress, public.learner_curriculum_checks_v7 FROM PUBLIC,anon,authenticated;
REVOKE EXECUTE ON FUNCTION public.record_curriculum_evidence_v7(text,text,integer,boolean,boolean,text) FROM PUBLIC,anon,authenticated;
COMMIT;
