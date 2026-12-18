-- Phase 3: delayed written retrieval of a saved lesson's explicitly taught expression.
-- Separate from lesson completion and speaking/listening mastery.
create schema if not exists nahtive_retention_private;
revoke all on schema nahtive_retention_private from public,anon;
grant usage on schema nahtive_retention_private to authenticated;

create table public.learner_retention_cards(
 user_id uuid not null references auth.users(id) on delete cascade,
 objective_id text not null references public.learning_objectives(id) on delete cascade,
 lesson_id text not null,
 level_code text not null check(level_code in ('A1','A2','B1','B2','C1','C2')),
 cue text not null check(length(cue) between 1 and 500),
 model text not null check(length(model) between 1 and 500),
 introduced_at timestamptz not null,
 due_at timestamptz not null,
 stage smallint not null default 0 check(stage between 0 and 6),
 attempts integer not null default 0 check(attempts>=0),
 last_result text check(last_result in ('matched','unmatched','revealed')),
 last_attempt_at timestamptz,
 last_request uuid,
 primary key(user_id,objective_id),
 foreign key(user_id,lesson_id) references public.generated_lessons(user_id,id) on delete cascade
);
create index learner_retention_due_idx on public.learner_retention_cards(user_id,level_code,due_at);
alter table public.learner_retention_cards enable row level security;
revoke all on public.learner_retention_cards from public,anon,authenticated;
grant select on public.learner_retention_cards to authenticated,service_role;
create policy "Own recall records" on public.learner_retention_cards for select to authenticated using ((select auth.uid())=user_id);

-- Preserve meaningful Spanish accents and ñ; ignore presentation punctuation and spacing.
create function nahtive_retention_private.answer_key(p_text text) returns text
language sql immutable strict set search_path='' as $$
 select btrim(regexp_replace(regexp_replace(lower(normalize(p_text,NFC)),'[¿?¡!.,;:()«»"“”]','','g'),'[[:space:]]+',' ','g'));
$$;
revoke all on function nahtive_retention_private.answer_key(text) from public,anon,authenticated;

create function nahtive_retention_private.review_queue(p_level text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid(); v_now timestamptz:=clock_timestamp(); result jsonb;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_level is null or p_level not in ('A1','A2','B1','B2','C1','C2') then raise exception 'Invalid level'; end if;
 -- One stable card per objective, created only from a completed owned lesson.
 -- Earliest available completion seeds the first 24-hour delay. Old records are not overwritten.
 insert into public.learner_retention_cards(user_id,objective_id,lesson_id,level_code,cue,model,introduced_at,due_at)
 select distinct on (o.id) v_user,o.id,l.id,p_level,
   btrim(l.lesson_data#>>'{chunkDrill,meaningEn}'),btrim(l.lesson_data#>>'{chunkDrill,chunkEs}'),
   a.completed_at,a.completed_at+interval '24 hours'
 from public.generated_lessons l
 join public.learner_generated_attempts a on a.user_id=l.user_id and a.lesson_id=l.id
 join public.learning_objectives o on o.id=l.lesson_data#>>'{curriculum,objectiveId}'
 join public.instructional_units u on u.id=o.unit_id and u.level_code=p_level
 where l.user_id=v_user and l.level_code=p_level and a.completed_at<=v_now
 and length(btrim(l.lesson_data#>>'{chunkDrill,meaningEn}')) between 1 and 500
 and length(btrim(l.lesson_data#>>'{chunkDrill,chunkEs}')) between 1 and 500
 and (l.lesson_data#>>'{chunkDrill,meaningEn}') <> (l.lesson_data#>>'{chunkDrill,chunkEs}')
 and (l.lesson_data#>>'{chunkDrill,chunkEs}') !~ '(^|[[:space:]])[—]'
 order by o.id,a.completed_at,l.id
 on conflict(user_id,objective_id) do nothing;

 select jsonb_build_object(
  'dueCount',count(*) filter (where due_at<=v_now),
  'total',count(*),
  'checked',count(*) filter(where attempts>0),
  'retained',count(*) filter(where stage>=3),
  'matched',count(*) filter(where last_result='matched'),
  'nextDue',min(due_at),
  'cards',coalesce((select jsonb_agg(to_jsonb(q) order by q.due_at,q.objective_id) from
     (select objective_id,lesson_id,cue,due_at,stage from public.learner_retention_cards
      where user_id=v_user and level_code=p_level and due_at<=v_now
      order by due_at,objective_id limit 5) q),'[]'::jsonb)
 ) into result from public.learner_retention_cards where user_id=v_user and level_code=p_level;
 return result;
end $$;
revoke all on function nahtive_retention_private.review_queue(text) from public,anon;
grant execute on function nahtive_retention_private.review_queue(text) to authenticated;

create function nahtive_retention_private.record_recall(p_objective text,p_request uuid,p_answer text,p_reveal boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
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
 outcome:=case when p_reveal then 'revealed' when nahtive_retention_private.answer_key(p_answer)=nahtive_retention_private.answer_key(c.model) then 'matched' else 'unmatched' end;
 next_stage:=case when outcome='matched' then least(c.stage+1,6) else 0 end;
 review_days:=case when next_stage=0 then 1 else (array[3,7,14,30,60,60])[next_stage] end;
 update public.learner_retention_cards
 set stage=next_stage,attempts=attempts+1,last_result=outcome,last_attempt_at=v_now,last_request=p_request,due_at=v_now+review_days*interval '24 hours'
 where user_id=v_user and objective_id=p_objective returning * into c;
 return jsonb_build_object('outcome',outcome,'model',c.model,'stage',c.stage,'nextDue',c.due_at,'duplicate',false);
end $$;
revoke all on function nahtive_retention_private.record_recall(text,uuid,text,boolean) from public,anon;
grant execute on function nahtive_retention_private.record_recall(text,uuid,text,boolean) to authenticated;

-- The exposed wrappers are invoker functions. The privileged implementations live outside public.
create function public.phase3_review_queue(p_level text) returns jsonb
language sql security invoker set search_path='' as $$select nahtive_retention_private.review_queue(p_level);$$;
create function public.phase3_record_recall(p_objective text,p_request uuid,p_answer text,p_reveal boolean) returns jsonb
language sql security invoker set search_path='' as $$select nahtive_retention_private.record_recall(p_objective,p_request,p_answer,p_reveal);$$;
revoke all on function public.phase3_review_queue(text) from public,anon;
revoke all on function public.phase3_record_recall(text,uuid,text,boolean) from public,anon;
grant execute on function public.phase3_review_queue(text) to authenticated;
grant execute on function public.phase3_record_recall(text,uuid,text,boolean) to authenticated;

do $$ begin
 if nahtive_retention_private.answer_key(' ¡SÍ! ') <> 'sí' or
 nahtive_retention_private.answer_key('año')=nahtive_retention_private.answer_key('ano') or
 nahtive_retention_private.answer_key('sí')=nahtive_retention_private.answer_key('si') then
 raise exception 'Spanish recall normalization incorrect'; end if;
 if has_table_privilege('authenticated','public.learner_retention_cards','INSERT') or has_table_privilege('anon','public.learner_retention_cards','SELECT') or has_function_privilege('anon','public.phase3_review_queue(text)','EXECUTE') then
 raise exception 'Unexpected retention privilege'; end if;
end $$;
