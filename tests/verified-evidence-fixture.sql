-- Synthetic, disposable PostgreSQL only. Never execute against production.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
GRANT USAGE ON SCHEMA auth TO authenticated,service_role;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated,service_role;
CREATE TABLE public.learning_objectives(id text PRIMARY KEY,objective_type text NOT NULL,objective text NOT NULL,evidence_of_learning text NOT NULL,mastery_threshold integer NOT NULL);
CREATE TABLE public.curriculum_lesson_bank_v8(id text PRIMARY KEY,objective_id text REFERENCES public.learning_objectives(id),level_code text NOT NULL,published boolean NOT NULL,lesson jsonb NOT NULL);
CREATE TABLE public.curriculum_bank_issues_v8(lesson_id text PRIMARY KEY,user_id uuid REFERENCES auth.users(id),bank_id text REFERENCES public.curriculum_lesson_bank_v8(id),objective_id text REFERENCES public.learning_objectives(id));
CREATE TABLE public.learner_competency_progress(user_id uuid,score integer);
CREATE TABLE public.learner_curriculum_checks_v7(user_id uuid,score integer);
CREATE FUNCTION public.record_curriculum_evidence_v7(text,text,integer,boolean,boolean,text) RETURNS jsonb LANGUAGE sql AS $$SELECT '{}'::jsonb$$;
GRANT ALL ON public.learning_objectives,public.curriculum_lesson_bank_v8,public.curriculum_bank_issues_v8 TO service_role;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.learner_competency_progress,public.learner_curriculum_checks_v7 TO authenticated;
INSERT INTO auth.users VALUES ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
INSERT INTO public.learning_objectives VALUES ('L','listening','listen','correct choice',80),('G','grammar','grammar','two patterns',80),('X','lexis','use lexical item','retrieve',80),('C','spoken_interaction','react','react and ask',70);
INSERT INTO public.curriculum_lesson_bank_v8 VALUES ('L1','L','A2',true,'{}'),('L2','L','A2',true,'{}'),('L3','L','A2',true,'{}'),('L4','L','A2',true,'{}'),('L5','L','A2',true,'{}'),('G1','G','A2',true,'{}'),('X1','X','A2',true,'{}'),('C1','C','A2',true,'{}'),('retired','L','A2',false,'{}');
INSERT INTO public.curriculum_bank_issues_v8 VALUES
 ('l1','00000000-0000-4000-8000-000000000001','L1','L'),
 ('l2','00000000-0000-4000-8000-000000000001','L2','L'),
 ('l3','00000000-0000-4000-8000-000000000001','L3','L'),
 ('l4','00000000-0000-4000-8000-000000000001','L4','L'),
 ('l5','00000000-0000-4000-8000-000000000001','L5','L'),
 ('g1','00000000-0000-4000-8000-000000000001','G1','G'),
 ('x1','00000000-0000-4000-8000-000000000001','X1','X'),
 ('c1','00000000-0000-4000-8000-000000000001','C1','C'),
 ('r1','00000000-0000-4000-8000-000000000001','retired','L'),
 ('other','00000000-0000-4000-8000-000000000002','L1','L');
INSERT INTO public.learner_competency_progress VALUES ('00000000-0000-4000-8000-000000000001',100);
