-- Adds account-owned persistence for AI-generated lessons and learner results.
create table if not exists public.learner_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  selected_level text not null default 'A1' check (selected_level in ('A1','A2','B1','B2','C1','C2')),
  skill_score integer not null default 50 check (skill_score between 0 and 100),
  streak integer not null default 0 check (streak >= 0),
  completed_ids jsonb not null default '[]'::jsonb,
  last_practice_date date,
  updated_at timestamptz not null default now()
);
alter table public.learner_profiles enable row level security;
drop policy if exists learner_profiles_select_own on public.learner_profiles;
create policy learner_profiles_select_own on public.learner_profiles for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists learner_profiles_insert_own on public.learner_profiles;
create policy learner_profiles_insert_own on public.learner_profiles for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists learner_profiles_update_own on public.learner_profiles;
create policy learner_profiles_update_own on public.learner_profiles for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
grant select, insert, update on public.learner_profiles to authenticated;

create table if not exists public.generated_lessons (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  level_code text not null check (level_code in ('A1','A2','B1','B2','C1','C2')),
  title text not null,
  lesson_data jsonb not null,
  created_at timestamptz not null default now(),
  unique (user_id, id)
);
create index if not exists generated_lessons_user_created_idx on public.generated_lessons(user_id, created_at desc);
alter table public.generated_lessons enable row level security;
drop policy if exists generated_lessons_select_own on public.generated_lessons;
create policy generated_lessons_select_own on public.generated_lessons for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists generated_lessons_insert_own on public.generated_lessons;
create policy generated_lessons_insert_own on public.generated_lessons for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists generated_lessons_update_own on public.generated_lessons;
create policy generated_lessons_update_own on public.generated_lessons for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
grant select, insert, update on public.generated_lessons to authenticated;

create table if not exists public.learner_generated_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  lesson_id text not null,
  stage_scores jsonb not null default '{}'::jsonb,
  overall_score numeric(5,2) check (overall_score between 0 and 100),
  listening_correct boolean,
  pattern_correct boolean,
  assembly_correct boolean,
  speaking_score numeric(5,2) check (speaking_score between 0 and 100),
  transcript text,
  completed_at timestamptz not null default now(),
  unique (user_id, lesson_id),
  constraint learner_generated_attempts_lesson_owner_fkey
    foreign key (user_id, lesson_id) references public.generated_lessons(user_id, id) on delete cascade
);
create index if not exists learner_generated_attempts_user_completed_idx on public.learner_generated_attempts(user_id, completed_at desc);
alter table public.learner_generated_attempts enable row level security;
drop policy if exists learner_generated_attempts_select_own on public.learner_generated_attempts;
create policy learner_generated_attempts_select_own on public.learner_generated_attempts for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists learner_generated_attempts_insert_own on public.learner_generated_attempts;
create policy learner_generated_attempts_insert_own on public.learner_generated_attempts for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists learner_generated_attempts_update_own on public.learner_generated_attempts;
create policy learner_generated_attempts_update_own on public.learner_generated_attempts for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
grant select, insert, update on public.learner_generated_attempts to authenticated;
