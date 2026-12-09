update public.learner_competency_progress
set next_review_at = coalesce(last_assessed_at, now()) + interval '1 day'
where next_review_at is null;
