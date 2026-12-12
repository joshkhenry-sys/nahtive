# Ñahtive Academic Engine Audit
## Baseline review — 2026-12-11

**Scope:** Read-only inspection of the active Supabase project, deployed lesson-generation function, curriculum tables, and repository frontend.  
**Production changes made:** None.  
**Purpose:** Identify the highest-impact gaps between the Academic & Instructional Blueprint v1.0 and the current implementation.

## 1. Verified system baseline

- Supabase project: `vhjnjajxfvpxvvdfxzmo` (`nahtive`), status `ACTIVE_HEALTHY`.
- Deployed Edge Function: `generate-lesson`, version 36, active, JWT verification enabled.
- Deployed generator uses `OPENAI_API_KEY` and the OpenAI Responses API. This confirms the deployed function is on the OpenAI path.
- Curriculum currently contains 6 CEFR levels, 24 instructional units, 96 learning objectives, and 52 competencies.
- All 24 instructional units currently have status `beta`.
- Existing five-stage generated lesson contract remains in use: listening, phrase/vocabulary, pattern/grammar, sentence assembly, and independent scenario.

## 2. Highest-priority findings

### Finding 1 — CEFR validation is mostly prompt-based

The deployed generator prompt contains broad CEFR descriptions and sensible rules such as limiting new grammar and keeping A1/A2 accessible. However, deterministic `validateLesson()` currently enforces structural requirements and a word-count band for `opiScenario.targetEs`; it does not validate the actual CEFR difficulty of the vocabulary, grammar, listening input, syntax, discourse, or task demands.

**Risk:** A lesson can satisfy the schema and target-response word count while still being too difficult for the selected level. The model's level label is not proof of level alignment.

**Required direction:** Add curriculum-governed language scope and level-specific pedagogical validation. Word count may remain a sanity check, but must never be treated as CEFR validation.

### Finding 2 — The quality-review function is not on the active generation path

The deployed source contains a separate `reviewLessonQuality()` function, but the active request path generates, runs deterministic validation, optionally repairs once, and returns the lesson. The current code comments explain that a synchronous second model review was removed because it increased latency and risked Edge Function timeouts.

**Risk:** The intended independent quality review is not currently a hard publication gate.

**Required direction:** Do not simply re-add a second synchronous model call. Build a layered validation system: fast deterministic curriculum checks in the request path, a maintained human-reviewed benchmark suite, and optional asynchronous quality sampling where operationally reliable.

### Finding 3 — Active speaking assessment is microphone-only; a legacy typed grader remains

The current Stage 5 interface uses `startLiveConversation()` and explicitly states that microphone responses only are included in the speaking assessment. Its attempt check filters learner turns to `source === "microphone"`; the screen also tells learners that typed replies do not count.

A legacy `submitTypedRecall()` helper still calls the older token-similarity grader, but repository inspection found no active UI call to that helper. It is not the current Stage 5 pass path.

**Risk:** The unused legacy helper is confusing dead code and could be accidentally reconnected later. The active microphone-only assessment should be preserved.

**Required direction:** Do not treat the legacy helper as a live bypass. Remove or clearly quarantine it in a separate cleanup after confirming no historical UI dependency. Keep microphone provenance as a hard condition for speaking credit and continue testing the live conversation assessment with A1 learners.

### Finding 4 — Curriculum objectives do not yet encode enough language scope

The current curriculum schema stores level, unit, domain, communicative outcome, variety, prerequisites between units, objective text, evidence of learning, and mastery threshold. It does not yet provide structured per-objective fields for target grammar, approved vocabulary, prerequisites at the language-item level, allowed new structures, input complexity, scaffolding, or task-specific assessment rubrics beyond the separate rubric table.

**Risk:** The generator receives a broad objective but lacks a sufficiently precise, machine-checkable definition of what language may be taught and what prior knowledge may be assumed.

**Required direction:** Extend the curriculum specification before rewriting prompts. Define objective-level language scope, prerequisites, allowed stretch, input/output demands, scaffolds, and observable evidence. Do not use a flat list of grammar topics as the only level boundary.

### Finding 5 — The current lesson schema cannot fully represent a multi-turn interaction

The current generated `opiScenario` contains an English situation, one Spanish target response, a hint, and up to three accepted responses. The prompt asks for a multi-turn live exchange, but the structured output does not encode a conversation partner's turn sequence or a task-state model.

**Risk:** The generated lesson contract and the desired interaction experience are not fully aligned. A single model sentence can become the de facto answer key.

**Required direction:** Design a versioned interaction-task schema with partner opening turn, learner communicative goal, allowed response functions, adaptive follow-up rules, and an interaction rubric. Keep the existing schema backward-compatible until the frontend is ready.

### Finding 6 — Curriculum publication status needs governance

The database contains 24 units and 96 objectives, with all units currently marked `beta`.

**Risk:** The product can present level pathways without a clear distinction between curriculum content that is still under review and content that has passed academic validation.

**Required direction:** Establish explicit review and publication criteria. Do not promote a unit to published solely because its generated lessons pass structural checks.

## 3. Recommended implementation order

1. **Lock the speaking assessment integrity issue.** Ensure typed recall cannot produce a speaking pass; preserve typed practice as its own modality.
2. **Create objective-level curriculum contracts.** Define what is taught, what is assumed, what may be previewed, and how success is demonstrated.
3. **Build a level-validation test harness.** Include true zero-Spanish A1 learners and expert-reviewed examples at every level.
4. **Implement deterministic pedagogical gates.** Validate objective alignment, target grammar scope, vocabulary scope, scaffolding, task complexity, and assessment alignment.
5. **Version the interaction-task schema.** Support meaningful multi-turn transfer without forcing every lesson into the same conversation format.
6. **Pilot A1 and A2 first.** Review generated lessons with beginner learners and qualified Spanish reviewers before expanding the standards across B1–C2.
7. **Introduce mastery reporting and adaptive review only after assessment evidence is trustworthy.**

## 4. Change-control rules

- This audit is read-only; no production Edge Function, database schema, learner data, or deployed frontend was modified.
- Do not deploy changes directly from this academic branch.
- Make changes in small, reviewable commits and verify them against benchmark lessons.
- Preserve the existing five-stage experience during the first calibration pass unless a versioned schema migration is explicitly planned.
- Keep infrastructure/provider names out of learner-facing errors and UI.
- A learner's selected CEFR level must never be silently changed by adaptive logic.

## 5. Immediate engineering objective

**Make A1 and A2 instruction genuinely accessible and independently verifiable before attempting a broad redesign of every level.**

The first release candidate should prove:
- a learner with no Spanish can begin A1 without hidden prerequisites;
- every new grammar or vocabulary item is taught or appropriately scaffolded;
- listening input and exercises stay within the objective's level demands;
- the final assessment tests the stated objective, not memorization of a model sentence;
- typed recall cannot be mistaken for speaking proficiency;
- a delayed review checks retention rather than merely repeating the original exercise.
