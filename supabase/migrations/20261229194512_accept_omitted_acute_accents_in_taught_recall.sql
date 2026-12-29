-- Taught-phrase recall: omitted acute vowel accents are spelling feedback,
-- not a failed memory check. Preserve ñ, ü, added/wrong accents, and word identity.
CREATE OR REPLACE FUNCTION nahtive_retention_private.recall_matches(p_answer text,p_model text)
RETURNS boolean LANGUAGE sql IMMUTABLE STRICT SET search_path TO '' AS $fn$
 WITH normalized AS (SELECT nahtive_retention_private.answer_key(p_answer) a,nahtive_retention_private.answer_key(p_model) b)
 SELECT length(a)=length(b) and not exists (select 1 from pg_catalog.generate_series(1,length(b)) as pos(i) where substr(a,i,1) <> substr(b,i,1) and substr(a,i,1) <> translate(substr(b,i,1),'áéíóú','aeiou')) FROM normalized;
$fn$;
REVOKE ALL ON FUNCTION nahtive_retention_private.recall_matches(text,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION nahtive_retention_private.record_recall(p_objective text, p_request uuid, p_answer text, p_reveal boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_user uuid:=auth.uid(); v_now timestamptz:=clock_timestamp(); c public.learner_retention_cards%rowtype; outcome text; next_stage integer; review_days integer;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_request is null or p_objective is null or length(p_objective)>100 or p_reveal is null or (not p_reveal and (p_answer is null or length(btrim(p_answer))=0 or length(p_answer)>500)) then raise exception 'Invalid recall submission'; end if;
 select * into c from public.learner_retention_cards where user_id=v_user and objective_id=p_objective for update;
 if not found then raise exception 'Review card not available' using errcode='42501'; end if;
 if c.last_request=p_request then
   return jsonb_build_object('outcome',c.last_result,'model',c.model,'stage',c.stage,'nextDue',c.due_at,'duplicate',true);
 end if;
 if c.due_at>v_now then return jsonb_build_object('outcome','not_due','nextDue',c.due_at); end if;
 outcome:=case when p_reveal then 'revealed' when nahtive_retention_private.recall_matches(p_answer,c.model) then 'matched' else 'unmatched' end;
 next_stage:=case when outcome='matched' then least(c.stage+1,6) else 0 end;
 review_days:=case when next_stage=0 then 1 else (array[3,7,14,30,60,60])[next_stage] end;
 update public.learner_retention_cards
 set stage=next_stage,attempts=attempts+1,last_result=outcome,last_attempt_at=v_now,last_request=p_request,due_at=v_now+review_days*interval '24 hours'
 where user_id=v_user and objective_id=p_objective returning * into c;
 return jsonb_build_object('outcome',outcome,'model',c.model,'stage',c.stage,'nextDue',c.due_at,'duplicate',false);
end $function$;
-- Regression cases: abort the migration if any result differs.
DO $test$
BEGIN
 IF EXISTS (SELECT 1 FROM (VALUES ('reported','Buenos dias. Un café con leche, por favor. Gracias. Hasta luego.','Buenos días. Un café con leche, por favor. Gracias. Hasta luego.',true),
('exact','Buenos días.','Buenos días.',true),
('all missing','Buenos dias, un cafe.','Buenos días, un café.',true),
('punctuation case','BUENOS DÍAS!','Buenos días.',true),
('decomposed','Buenos días.','Buenos días.',true),
('wrong word','Buenos días. Un té con leche.','Buenos días. Un café con leche.',false),
('missing word','Buenos días. café.','Buenos días. Un café.',false),
('ñ distinct','ano','año',false),
('ü distinct','pinguino','pingüino',false),
('extra accent','té quiero','te quiero',false),
('shifted accent','bóletos','boletós',false),
('negative','No quiero café','Quiero café',false)) AS cases(label,submitted,model,expected)
 WHERE nahtive_retention_private.recall_matches(submitted,model) IS DISTINCT FROM expected) THEN
 RAISE EXCEPTION 'Recall accent regression test failed';
 END IF;
END $test$;
