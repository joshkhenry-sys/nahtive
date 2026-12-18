create index if not exists learner_curriculum_checks_v7_objective_idx on public.learner_curriculum_checks_v7(objective_id);
create index if not exists learner_retention_cards_objective_idx on public.learner_retention_cards(objective_id);
create index if not exists learner_retention_cards_lesson_owner_idx on public.learner_retention_cards(user_id,lesson_id);
create index if not exists learner_competency_progress_competency_idx on public.learner_competency_progress(competency_id);

