-- Permanent, versioned, curated content. No learner data is copied into this library.
create table public.curriculum_lesson_bank_v8 (
 id text primary key,
 objective_id text not null references public.learning_objectives(id) on delete restrict,
 level_code text not null check (level_code in ('A1','A2','B1','B2','C1','C2')),
 variant smallint not null check (variant>0),
 content_version integer not null default 1 check (content_version>0),
 lesson jsonb not null check (jsonb_typeof(lesson)='object'),
 published boolean not null default false,
 created_at timestamptz not null default now(),
 unique(objective_id, variant, content_version),
 check (lesson->>'level' is not null and lesson->>'level'=level_code),
 check (lesson ?& array['title','summary','blindListening','chunkDrill','patternDrill','patternPractice','assemble','reading','opiScenario']),
 check (not (lesson ?| array['id','generated','curriculum','qualityObjective','bankLessonId','bankVersion','contentSource']))
);
alter table public.curriculum_lesson_bank_v8 enable row level security;
revoke all on public.curriculum_lesson_bank_v8 from public, anon, authenticated;
grant select, insert, update, delete on public.curriculum_lesson_bank_v8 to service_role;
create index curriculum_lesson_bank_v8_lookup on public.curriculum_lesson_bank_v8(objective_id,level_code,variant,content_version desc) where published;

create table public.curriculum_bank_issues_v8(
 user_id uuid not null references auth.users(id) on delete cascade,
 request_id uuid not null,
 bank_id text not null references public.curriculum_lesson_bank_v8(id) on delete restrict,
 objective_id text not null references public.learning_objectives(id) on delete restrict,
 variant smallint not null,
 lesson_id text not null unique,
 issued_at timestamptz not null default now(),
 primary key(user_id,request_id),
 unique(user_id,objective_id,variant)
);
alter table public.curriculum_bank_issues_v8 enable row level security;
revoke all on public.curriculum_bank_issues_v8 from public, anon, authenticated;
grant select, insert, update, delete on public.curriculum_bank_issues_v8 to service_role;
create index curriculum_bank_issues_v8_bank_idx on public.curriculum_bank_issues_v8(bank_id);
create index curriculum_bank_issues_v8_objective_idx on public.curriculum_bank_issues_v8(objective_id);

-- The caller already reserved a normal lesson entitlement. Issue and finalize it
-- in one transaction with the SAME per-user lock as the existing quota routines.
-- A bank miss never charges separately. Only unseen variants are eligible,
-- including across subsequent revisions of a previously studied variant.
create function public.issue_curriculum_bank_lesson_v8(p_user uuid,p_request uuid,p_objective text,p_level text)
returns jsonb language plpgsql security invoker set search_path='' as $$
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
 and not exists (select 1 from public.curriculum_bank_issues_v8 issued where issued.user_id=p_user and issued.objective_id=candidate.objective_id and issued.variant=candidate.variant)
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
$$;
revoke all on function public.issue_curriculum_bank_lesson_v8(uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.issue_curriculum_bank_lesson_v8(uuid,uuid,text,text) to service_role;

-- The private pilot seed is stored separately; never commit lesson answer keys to this public repository.
