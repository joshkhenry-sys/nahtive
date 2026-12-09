-- Schedule spaced retrieval for each learner competency.
alter table public.learner_competency_progress
  add column if not exists next_review_at timestamptz;

create index if not exists learner_competency_progress_due_idx
  on public.learner_competency_progress (user_id, next_review_at)
  where next_review_at is not null;
