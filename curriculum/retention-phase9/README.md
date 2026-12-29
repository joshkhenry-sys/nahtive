# Phase 9.2 — Cumulative retrieval (draft)
2026-12-28

## What was audited
Read-only snapshot of all 512 published permanent lessons from curriculum_lesson_bank_v8, joined to the live objective and unit IDs. Inventory includes the lesson ID, variant, content version, curriculum sequence, vocabulary label and English gloss, and grammar-objective source notes. It contains no learner records. The counts normalize case, NFC and whitespace; they intentionally do not merge accents, inflection, synonyms or different meanings. Labels are not unique lemmas or proof of exposure. The inventory is a dated snapshot, not the serving database.

| Level | Lessons | Listed vocabulary entries | Distinct labels within level | Labels in only one objective | Grammar objectives |
|---|---:|---:|---:|---:|---:|
| A1 |128|638|148|83|12|
| A2 |128|512|202|164|11|
| B1 |64|199|167|139|12|
| B2 |64|204|180|157|12|
| C1 |64|226|200|179|12|
| C2 |64|256|237|221|10|

2,035 explicit vocabulary listings across 512 published lessons. 1,003 distinct normalized labels across levels; 114 labels appear in more than one level. This does not establish how often a learner hears these forms in running speech or how much they retain. A1/A2 have two variants per objective, so count by objective rather than counting those as independent recurrence. 69 grammar objectives are explicitly identified; grammar practiced under non-grammar objectives is not fully classified by this snapshot.

## Pilot design
36 draft retrieval cards (24 vocabulary / 12 grammar), six per CEFR level, three distinct context variants each (108), linked to 149 verified lesson/version references. Lexical cards require an explicit source expression and an editorially selected set of documented glosses, not mere string coincidence. Grammar cards require the matching grammar objective and lesson version. Source links are alternatives: exposure to the same item in any linked lesson can enroll the learner when that item was actually presented. Sources are not prerequisites for CEFR placement, and the selected cards are not the full curriculum. Examples are reviewer aids, not verbatim answers or learner-facing hints before a retrieval attempt. For vocabulary, a natural inflection or expression satisfying the intended communicative meaning should be reviewed against the target; synonymous alternatives may achieve the communicative goal but do not automatically prove retrieval of the specific target item. Grammar scoring requires the intended relationship/structure where relevant without requiring identical wording. Keep accent and spelling feedback proportionate to level.

## Scheduler and evidence design
This draft augments existing objective-level review (learner_competency_progress, next_review_at and record_curriculum_evidence_v7). It does not replace, migrate or overwrite that system. It tracks distinct item evidence, separate from course completion, proficiency and entitlement. New learning remains available; a queue can suggest up to six due practice items by default, prioritize fragile items and show additional due items. No new monetization or billing rule.

- Enroll only after a trusted server-recorded item exposure tied to the verified source version; do not infer exposure from level selection or lesson completion. Store one canonical state per learner/item; enforce authentication, idempotency, and atomic writes on the server when integrated.
- Initial due date: one day after exposure. Successful due, unseen, independent retrieval increases the interval to 3, 7, 21 and 45 days (pilot hypotheses, not validated optimal intervals). A partly met or not met judgement returns the item to a one-day interval. A technical failure or unavailable evidence never reduces streak or defers the due date. A seen prompt with failed capture is retired from unseen evidence and a fresh prompt is offered.
- Early rehearsal and assisted/repeated attempts can provide useful practice but cannot advance the interval or claim independent evidence; a seen prompt is consumed for independent evidence. Replaying a submission never advances the state. Do not accept status, timestamps, evidence or scores from untrusted clients; this pure helper assumes already authenticated, server-validated events and canonical item state. It is not a security or persistence layer.
- Three variants in the initial pilot mean the next scheduled review may need a new authored variant. Do not generate or recycle unseen evidence by relabeling the same task. If exhausted, indicate fresh content needed; continue ordinary practice without inventing mastery. No new paid generation API is used by the draft.
- A trusted reviewer decides met / partly met / not met / unobservable from meaning and target use, without imposing exact string match. The helper does not call AI or calculate proficiency. Record the actual presentation of the prompt, help use, whether the attempt was independent, and technical observability. A seen prompt must be marked seen even if the learner abandons the attempt; runtime should persist presentation/consumption on the server to avoid replay after app restart. No claims of CEFR mastery based on item retention.

## Verification and release gates
- `node curriculum/retention-phase9/retention.mjs` validates the content and inventory links and prints the audit.
- `node --test curriculum/retention-phase9/retention.test.mjs` runs 21 regression tests.
- Inventory is dated; check current published version before any runtime integration and remap changed sources without assuming old learners saw newer content.
- Native Spanish review and proficiency-level review of tasks/models, particularly A1 and A2. Expand with parallel unfamiliar scenarios, including usage of previously taught material at higher levels, and verify target introduction and prerequisite coverage before deployment.
- Run a learner pilot comparing independent retrieval across distinct prompts and delayed recall; calibrate schedule and evaluator against instructor review. Track practice abandonment, technical errors and recurrence. Do not conflate streak with fluency.
- Integrate feature flag and authenticated persistent item exposure/attempt storage, using separate records and existing quota policy. Keep answer models and evidence policies server-side and not in the learner payload. Existing PR #15 provides independent transfer checkpoints; this pilot supplies item-level retrieval so they complement rather than duplicate each other.

## Files
`inventory.json`: versioned source snapshot. `cards.json`: draft Spanish tasks and model review references. `retention.mjs`: deterministic content checks, conservative scheduling and prompt-only queue. `retention.test.mjs`: tests. No production application, DB schema, scoring, billing, or deployment changes in this PR.

## Quality remediation refresh — 2026-12-28
The original audit numbers above are historical. The refreshed inventory covers all 512 current published lessons, 2,037 explicit vocabulary listings and 69 grammar objectives. 86 source links were remapped to revised lesson IDs and versions; two sources no longer explicitly teach the approved expression and were removed. All 36 cards retain verified sources (147 links total). The pilot remains draft-only and is not integrated with or activated in production.
