-- Register the phase 2 objectives with the existing learner progress foreign key.
insert into public.competencies(id,level_code,domain_code,title,can_do_statement,observable_indicators)
select o.id,u.level_code,o.objective_type,o.objective,o.objective,jsonb_build_array(o.evidence_of_learning)
from public.learning_objectives o join public.instructional_units u on u.id=o.unit_id
where u.editorial_notes->>'curriculum_phase'='2' on conflict(id) do nothing;
do $$ begin
if exists(select 1 from public.learning_objectives o left join public.competencies c on c.id=o.id where c.id is null) then raise exception 'Unregistered curriculum objective'; end if;
end $$;
