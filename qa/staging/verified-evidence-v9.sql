-- QA-04 STAGING ONLY. Additive schema: no existing learner attempt, progress
-- row, or privilege is changed. Do not switch mastery UI until server graders,
-- receipt issuance, and authenticated integration tests have passed.
BEGIN;
CREATE TABLE public.curriculum_verified_evidence_v9 (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  lesson_id text NOT NULL REFERENCES public.curriculum_bank_issues_v8(lesson_id) ON DELETE CASCADE,
  bank_id text NOT NULL REFERENCES public.curriculum_lesson_bank_v8(id) ON DELETE RESTRICT,
  objective_id text NOT NULL REFERENCES public.learning_objectives(id) ON DELETE RESTRICT,
  basis text NOT NULL CHECK (basis IN ('canonical_listening_answer','server_grammar_assessment','server_lexical_assessment','server_communication_assessment')),
  score smallint NOT NULL CHECK (score BETWEEN 0 AND 100),
  criterion_met boolean NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (user_id,lesson_id,objective_id)
);
ALTER TABLE public.curriculum_verified_evidence_v9 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.curriculum_verified_evidence_v9 FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.curriculum_verified_evidence_v9 TO service_role;
-- Service callers must have evaluated the first response on the canonical
-- issued task and verified the applicable eligibility conditions; NEVER forward
-- browser score/criterion flags. The receipt is not proof of acoustic playback,
-- authenticity of a client transcript, or unaided memory by itself.
CREATE OR REPLACE FUNCTION public.record_verified_curriculum_evidence_v9(
 p_user uuid,p_lesson text,p_basis text,p_score integer,p_criterion boolean
) RETURNS jsonb LANGUAGE plpgsql SET search_path TO ''
AS $fn$
DECLARE
 issue public.curriculum_bank_issues_v8%rowtype;
 bank public.curriculum_lesson_bank_v8%rowtype;
 obj public.learning_objectives%rowtype;
 receipt public.curriculum_verified_evidence_v9%rowtype;
 expected text;
BEGIN
 IF p_score IS NULL OR p_score NOT BETWEEN 0 AND 100 OR p_criterion IS NULL THEN
  RAISE EXCEPTION 'Invalid server assessment';
 END IF;
 SELECT * INTO issue FROM public.curriculum_bank_issues_v8
  WHERE user_id=p_user AND lesson_id=p_lesson;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unknown owned bank issuance' USING ERRCODE='42501'; END IF;
 SELECT * INTO bank FROM public.curriculum_lesson_bank_v8 WHERE id=issue.bank_id;
 IF NOT FOUND OR bank.objective_id<>issue.objective_id THEN
  RAISE EXCEPTION 'Canonical issuance mismatch';
 END IF;
 SELECT * INTO obj FROM public.learning_objectives WHERE id=issue.objective_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unknown objective'; END IF;
 expected:=CASE obj.objective_type WHEN 'listening' THEN 'canonical_listening_answer'
  WHEN 'grammar' THEN 'server_grammar_assessment'
  WHEN 'lexis' THEN 'server_lexical_assessment'
  ELSE 'server_communication_assessment' END;
 IF p_basis IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Assessment basis mismatch'; END IF;
 -- A retry may retrieve the existing immutable receipt even if the version was retired.
 SELECT * INTO receipt FROM public.curriculum_verified_evidence_v9
 WHERE user_id=p_user AND lesson_id=p_lesson AND objective_id=obj.id;
 IF FOUND THEN RETURN to_jsonb(receipt); END IF;
 IF NOT bank.published THEN RAISE EXCEPTION 'Retired version; review current lesson'; END IF;
 INSERT INTO public.curriculum_verified_evidence_v9(user_id,lesson_id,bank_id,objective_id,basis,score,criterion_met)
 VALUES(p_user,p_lesson,bank.id,obj.id,p_basis,p_score,p_criterion AND p_score>=obj.mastery_threshold)
 ON CONFLICT(user_id,lesson_id,objective_id) DO NOTHING;
 SELECT * INTO receipt FROM public.curriculum_verified_evidence_v9
 WHERE user_id=p_user AND lesson_id=p_lesson AND objective_id=obj.id;
 RETURN to_jsonb(receipt);
END;
$fn$;
REVOKE ALL ON FUNCTION public.record_verified_curriculum_evidence_v9(uuid,text,text,integer,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_verified_curriculum_evidence_v9(uuid,text,text,integer,boolean) TO service_role;

-- Owner-only read reports are exposed through a service endpoint after JWT
-- verification, not through a client-writable mastery table.
-- No migration of legacy v7 scores into this new evidence store.
COMMIT;
-- Test: service-only grants, cross-account rejection, canonical issue/version,
-- ineligible/unobservable request rejected before receipt, failed first response
-- persisted, second response cannot rewrite first, concurrent idempotency,
-- technical outage no receipt, retirement keeps existing records.
-- Remaining integration before activation:
-- 1. Gateway owns attempt identity and validates first response for each stage.
-- 2. Canonical questions/cues are resolved against immutable bank ID.
-- 3. Server grades actual response; semantics/ASR uncertain => no receipt.
-- 4. Retire legacy mastery writes after supported clients migrate; practice
--    history remains writable, but authoritative evidence/progress is service-owned.
-- 5. Separate observed answer correctness from audible-playback/unaided claims.
