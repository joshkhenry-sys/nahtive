-- Phase 6: first-response coaching evidence, deliberately separate from scored proficiency.
-- Store only categorical topics and numeric outcomes, never responses, audio, raw transcript, or personal text.
alter table public.learner_profiles add column adaptive_epoch integer not null default 0 check(adaptive_epoch>=0);

create table public.learner_adaptive_evidence (
  user_id uuid not null references auth.users(id) on delete cascade,
  level_code text not null check(level_code in ('A1','A2','B1','B2','C1','C2')),
  topic text not null check(topic in ('agreement','question','ser_estar','time_tense','infinitive','command','hypothetical','subjunctive','past_perfect','counterfactual','contrast','regency','concessive','listening','reading','vocabulary','grammar','construction','speaking','pronunciation','writing')),
  source_key text not null check(source_key ~ '^(lesson|assessment|practice|pronunciation):[A-Za-z0-9:_-]{1,180}$'),
  score smallint not null check(score between 0 and 100),
  preference_epoch integer not null check(preference_epoch>=0),
  recorded_at timestamptz not null default statement_timestamp(),
  primary key(user_id,level_code,topic,source_key)
);
create index learner_adaptive_recent_idx on public.learner_adaptive_evidence(user_id,level_code,recorded_at desc);
alter table public.learner_adaptive_evidence enable row level security;
revoke all on public.learner_adaptive_evidence from public,anon,authenticated;
grant select,delete on public.learner_adaptive_evidence to authenticated;
grant insert(user_id,level_code,topic,source_key,score,preference_epoch) on public.learner_adaptive_evidence to authenticated;
grant select,insert,delete on public.learner_adaptive_evidence to service_role;
create policy "Own adaptive evidence read" on public.learner_adaptive_evidence for select to authenticated using ((select auth.uid())=user_id);
create policy "Own adaptive evidence insert when enabled" on public.learner_adaptive_evidence for insert to authenticated with check (
  (select auth.uid())=user_id and not exists(select 1 from public.learner_profiles p where p.user_id=(select auth.uid()) and (p.personalization_enabled=false or p.adaptive_epoch<>preference_epoch))
);
create policy "Own adaptive evidence delete" on public.learner_adaptive_evidence for delete to authenticated using ((select auth.uid())=user_id);

-- Serialize evidence creation against preference changes on the same existing profile.
-- A profile may not yet exist for a newly signed-in account; no profile means the existing default-on behavior.
create schema if not exists nahtive_adaptive_private;
revoke all on schema nahtive_adaptive_private from public,anon;
create function nahtive_adaptive_private.check_preference() returns trigger
language plpgsql security invoker set search_path='' as $$
declare enabled boolean; epoch integer;
begin
  select p.personalization_enabled,p.adaptive_epoch into enabled,epoch from public.learner_profiles p where p.user_id=new.user_id for share;
  if enabled is false or coalesce(epoch,0)<>new.preference_epoch then raise exception 'Personalization preference changed' using errcode='42501'; end if;
  return new;
end $$;
revoke all on function nahtive_adaptive_private.check_preference() from public,anon,authenticated;
create trigger phase6_adaptive_preference_guard before insert on public.learner_adaptive_evidence
for each row execute function nahtive_adaptive_private.check_preference();

-- A new consent generation invalidates queued offline evidence from any device.
create function nahtive_adaptive_private.preference_epoch() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='INSERT' then new.adaptive_epoch=0;
 elsif old.personalization_enabled is distinct from new.personalization_enabled then new.adaptive_epoch=old.adaptive_epoch+1;
 else new.adaptive_epoch=old.adaptive_epoch;
 end if;
 return new;
end $$;
revoke all on function nahtive_adaptive_private.preference_epoch() from public,anon,authenticated;
create trigger phase6_preference_epoch before insert or update on public.learner_profiles
for each row execute function nahtive_adaptive_private.preference_epoch();

-- Also covers old app builds that still use the existing preferences UI.
create function nahtive_adaptive_private.clear_on_preference() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.personalization_enabled is false then
    delete from public.learner_adaptive_evidence where user_id=new.user_id;
  elsif tg_op='UPDATE' then
    if old.personalization_enabled is false then
      delete from public.learner_adaptive_evidence where user_id=new.user_id;
    end if;
  end if;
  return new;
end $$;
revoke all on function nahtive_adaptive_private.clear_on_preference() from public,anon,authenticated;
create trigger phase6_clear_on_preference after insert or update of personalization_enabled on public.learner_profiles
for each row execute function nahtive_adaptive_private.clear_on_preference();
do $$ begin
 if has_table_privilege('anon','public.learner_adaptive_evidence','SELECT')
 or has_table_privilege('authenticated','public.learner_adaptive_evidence','UPDATE')
 or has_column_privilege('authenticated','public.learner_adaptive_evidence','recorded_at','INSERT') then
  raise exception 'Unexpected adaptive evidence privilege';
 end if;
end $$;
