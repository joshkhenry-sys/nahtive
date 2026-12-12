# A1 generator integration — pilot checkpoint

Date: 2026-12-12  
Branch: `academic/blueprint-v1`  
Production status: **unchanged**

## What changed

The active `generate-lesson` source was synced into this isolated branch and now imports a dedicated `a1-curriculum-scope.ts` module.

The module maps the four existing A1.01 learning-objective IDs to deliberately narrower lesson scopes:

| Database objective | Generator scope | Focus |
|---|---|---|
| `A1-U01-OBJ1` | `A1.01.01` | First greeting and names |
| `A1-U01-OBJ2` | `A1.01.02` | Ask and answer where someone is from |
| `A1-U01-OBJ3` | `A1.01.03` | Give age with taught numbers |
| `A1-U01-OBJ4` | `A1.01.PRG` | Choose a suitable greeting or closing |

The generator now:
- Adds the selected scope to the generation prompt.
- Repeats that scope in the one permitted repair attempt.
- Rejects several out-of-sequence structures in Spanish learner-facing fields.
- Leaves A2–C2 and unknown objective IDs untouched; no guessed A1 scope is applied.
- Removes the blanket three-learner-turn demand from first-time A1 performance. A1.01 pilot tasks use a short response and at most one predictable follow-up.

## Regression coverage added

`a1-curriculum-scope.test.ts` covers:
- A first-name lesson accepting taught name phrases.
- A first-name lesson rejecting origin and age language.
- An origin lesson allowing `soy de…` while rejecting age language.
- An age lesson allowing `tengo … años` while rejecting `gustar`.
- No accidental A1 constraints on A2 or unknown objective IDs.

## Known limits — not ready for production

This is a first deterministic guardrail, not a complete CEFR classifier. It does not yet prove that every vocabulary item is taught, that the listening script obeys the exact speaker/turn count, or that all grammar explanations are pedagogically correct. The model can still create a weak or unnatural lesson that passes these narrow checks.

The Deno regression tests **passed in GitHub Actions** on 2026-12-12 (run `48909308770`, workflow `A1 curriculum scope tests`). They were not executed locally because the Deno runtime is unavailable in this environment. Keep the CI gate enabled for subsequent changes.

## Next validation sequence

1. Run `deno test supabase/functions/generate-lesson/a1-curriculum-scope.test.ts`.
2. Run the generator type/lint checks in the Supabase project.
3. Generate the four A1.01 pilot lessons in a non-production test environment.
4. Review every stage for naturalness, taught-language alignment, and assessment fairness.
5. Have at least one true beginner complete the first lesson without coaching.
6. Only then expand deterministic scope checks to A1.02–A1.04 and consider a production release.

No Supabase database rows, Edge Function deployments, Vercel deployments, or production settings were changed during this checkpoint.

## Additional frontend verification

The active Stage 5 screen was traced after the backend scope work. It uses the live microphone conversation path, filters assessed learner turns to `source === "microphone"`, and explicitly states that typed replies do not count. A legacy typed-grading helper remains in the file but has no active UI call. No speaking-assessment frontend change was made.
