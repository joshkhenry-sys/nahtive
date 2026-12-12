# CEFR calibration implementation checkpoint — 2026-12-12

**Branch:** `academic/blueprint-v1`  
**Production:** unchanged  
**Database:** read-only inspection; no rows or schema changed  
**Deployment:** none

## Verified curriculum inventory

The connected curriculum currently contains:
- 6 CEFR levels (A1, A2, B1, B2, C1, C2)
- 4 units per level (24 total)
- 4 objectives per unit (96 total)

All 24 unit codes resolve to a server-side instructional scope. The client already sends the selected unit code and objective ID to `generate-lesson`, so the generator can apply these constraints without changing the frontend request contract.

## Implemented

1. `cefr-curriculum-scope.ts` defines six distinct level profiles and all 24 unit-level instructional boundaries.
2. The generator injects the selected CEFR profile, unit outcome, unit boundary and exact objective/evidence into both generation and repair prompts.
3. Deterministic checks reject severe listening/response length overruns, a generated lesson whose level differs from the selected level, and mismatched level/unit/objective identifiers.
4. The existing A1.01 micro-scope remains in force and narrows the first four objectives into a beginner-safe sequence.
5. The lesson prompt now makes the five-stage method level-sensitive rather than applying one identical interaction demand to all learners.
6. A curriculum calibration standard documents the level matrix, all 24 unit outcomes and boundaries, five-stage architecture, assessment fairness, remediation and release gates.

## Regression and type-check status

GitHub Actions run **48910921893** completed successfully for the generator type-check and initial scope suite. The expanded all-objective regression run **48911064675** also completed successfully:
- Deno type-check of `supabase/functions/generate-lesson/index.ts`
- A1 micro-scope regression tests
- CEFR-wide tests covering all 24 units and all 96 objective IDs, progressive level bands, severe-overrun detection, level mismatch, unit/objective mismatch and unknown units

## Files

- `docs/CEFR_CURRICULUM_CALIBRATION_STANDARD_v1.md`
- `supabase/functions/generate-lesson/cefr-curriculum-scope.ts`
- `supabase/functions/generate-lesson/cefr-curriculum-scope.test.ts`
- `supabase/functions/generate-lesson/a1-curriculum-scope.ts`
- `supabase/functions/generate-lesson/a1-curriculum-scope.test.ts`
- `.github/workflows/a1-scope-tests.yml`

## What is not yet complete

This is a curriculum-bound generator foundation, not proof that 96 generated lessons are already authored or quality-approved. The model still needs to generate lessons against each objective, and those outputs need content review. Deterministic checks cannot prove naturalness, CEFR appropriateness, teaching quality or assessment fairness.

Remaining validation:
1. Generate controlled representative lessons for each unit, beginning with the four A1 units.
2. Review listening, phrase teaching, pattern practice, assembly and independent performance separately.
3. Have true beginners test A1.01 and A1.02 without coaching.
4. Pilot representative lessons at A2, B1, B2, C1 and C2 with learners whose abilities match those levels.
5. Refine the objective sequencing and prerequisite links based on evidence.
6. Only after review, prepare a production migration/deployment plan and request explicit release approval.

No production deployment or database mutation has occurred.
