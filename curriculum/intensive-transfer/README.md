# Phase 9.1 — Intensive Transfer Training (draft)
Date: 2026-12-28

## Purpose
The 512-lesson bank teaches focused skills, but lesson completion is not evidence of broad spontaneous proficiency. Add a separate, fixed-content transfer layer which makes learners accomplish unfamiliar practical outcomes by interpreting new sources, interacting and communicating a written result. No affiliation with or endorsement from DLI, FSI, CEFR or ACTFL is claimed.

### Design references
- [DLIFLC Immersion Language Office](https://www.dliflc.edu/academics/immersion-language-office/): target-language simulations, decisions and negotiation of meaning. Apply this to ordinary civilian settings.
- [FSI language training](https://2021-2025.state.gov/foreign-language-training/): sustained, intensive training and realistic investment in learning time. Do not promise equivalent hours, outcomes, or ILR ratings.
- [Council of Europe CEFR](https://www.coe.int/en/web/portfolio/the-common-european-framework-of-reference-for-languages-learning-teaching-assessment-cefr-): action-oriented reception, production, interaction and mediation.
- [ACTFL proficiency overview](https://www.actfl.org/proficiency-guidelines-overview): distinguish rehearsed performance from spontaneous use; consider function, accuracy, context and discourse.

## Live baseline audit
Read-only aggregate of published curriculum_lesson_bank_v8 joined to instructional_units/learning_objectives. Word counts split on whitespace; this is a descriptive size proxy, not a CEFR measurement. Publication of the bank was verified in the previous phase; these draft checkpoints are separate.

| Level | Lessons | Mean listening words | Mean reading words | Mean speaking model words |
|---|---:|---:|---:|---:|
| A1 | 128 | 8.7 | 12.6 | 4.6 |
| A2 | 128 | 25.2 | 26.4 | 10.4 |
| B1 | 64 | 31.1 | 49.7 | 13.3 |
| B2 | 64 | 48.2 | 69.5 | 19.5 |
| C1 | 64 | 76.6 | 76.9 | 23.0 |
| C2 | 64 | 99.8 | 90.9 | 25.1 |

All 72 units and 384 defined objectives have coverage. Objective taxonomy has six types: grammar, lexis, listening, pragmatics, spoken interaction, spoken production. It has no separate reading, extended writing or mediation objective type. The 512 bank lessons have reading tasks, but no dedicated writing field; this finding is about the permanent bank, not every screen or writing exercise in the application. Focused speaking models are intentionally short. They should stay short for practice and not substitute for extended performance. C1/C2 reading sizes overlap considerably, and length alone cannot distinguish rhetorical sophistication. The sharper A2-to-B1 reading increase and B2-to-C1 listening increase warrant learner testing. No evidence here establishes actual CEFR mastery, retention, audio quality, or authenticity. Native review is the gate before public release.

## Pilot bank
12 draft checkpoints, two per level, in two cross-level tracks: planning and service resolution. All 33 unit references were checked against the 72 live unit IDs. A predecessor links each task to the previous level's related task; it is a pedagogical link, not an enforced placement gate. Practice language is a suggested review target; it is not asserted to be an already taught prerequisite. Future work must map each item to the actual lessons where it appears, and schedule delayed retrieval from learner evidence. Do not grade exact-phrase usage as a requirement unless the specific learning objective demands the construction.

### Delivery contract
1. Practice: teach/refresh the language separately, including a short natural example and transfer drills. Never expose checkpoint answer keys in learner briefing.
2. Listening: play the source in a natural single-speaker voice, then ask meaning-based questions. Keep transcript reveal as a practice action, not a failure. Record first unaided evidence separately; allow accessibility accommodations and distinguish assessment mode. Do not manufacture audio scores from transcripts.
3. Reading: give the different written source and ask a grounded comprehension question; the source may remain available for the real-world task.
4. Interactive transfer: present the communicative goal only. Partner uses the supplied follow-up when relevant, adapting to meaning and avoiding asking a question already answered. For A1/A2 keep follow-ups short and support repetition, clarification and natural closings. For B1+ introduce the stated material constraint. If the partner skips an objective opportunity or invents a different requirement, mark it unobservable, not failed. No verbatim-match requirement.
5. Writing: ask for an independent confirmation, explanation or synthesis using source details and conversation outcomes. Length guidance is a scaffold, not a grading threshold. Score fulfillment, organization and comprehensibility; separate form feedback.
6. Debrief: show the goal-by-goal evidence, successful language and one or two highest-impact corrections. Practice retries do not retrospectively change independent evidence.
7. Delayed transfer: offer a new scenario after 1, 3, 7 and 21 days as initial schedule hypotheses, adjusted to learner performance. Do not show the checkpoint itself as a memorization drill. Duration estimates and thresholds require pilot calibration.

### Proficiency progression
- A1: basic exchange, predictable data, clarification permitted, brief message.
- A2: everyday change, reasons in simple clauses, brief linked message.
- B1: connected narrative, practical constraints and response to a follow-up, paragraph.
- B2: supported position, concessions, reasoned response to objections, structured message.
- C1: integrate source viewpoints, qualify conclusions and adapt register, coherent extended writing.
- C2: manage nuanced ambiguity and competing interpretations, revise conclusions based on new evidence, produce an accurate documented synthesis.

### Assessment contract
Track four distinct pieces of evidence (listening, reading, spoken interaction, independent writing); do not collapse them into a single CEFR percentage. One question per receptive mode in this pilot is insufficient for reliable receptive mastery. For each observable task criterion: met / partly met / not met / unobservable, supported by a learner evidence span or human observation. For production independently record communicative fulfillment, comprehensibility, linguistic control, discourse/register and interaction (where relevant). Rate according to level-appropriate performance rather than native-like grammar. An appropriate equivalent answer, reasonable alternative solution or natural conversational repair is legitimate. ASR uncertainty, audio failure, partner behavior and insufficient opportunity make a criterion unobservable, never zero. Do not penalize fillers or mistranscribed tokens as language errors without evidence. No score or advancement when evidence is missing; offer a new opportunity instead. A read-aloud acoustic score is separate from interactive communication. Mastery requires multiple independent successes in varied contexts including delayed retrieval, not completion or one pass.

### Release gates
- Structural checks and negative regression tests; review each source and answer for entailment.
- Native-speaker review across relevant Latin American varieties; beginner learners test comprehensibility and instructions.
- Qualified Spanish instructor reviews level fit, criteria, register and progression.
- Validate interaction policy against A2 museum regression: greeting, positive response, ask what they liked, react to unexpected follow-up, close naturally. Do not penalize a missed opportunity caused by the partner.
- Run a small blinded pilot comparing grader decisions with independently rated human samples, including ambiguous but valid responses and audio failures. Report disagreements by criterion; do not claim a calibrated cutoff prematurely.
- Integrate checkpoint runtime behind a feature flag, no production schema changes or billing changes in this PR. Render learner-only information separately from answer keys and evaluator instructions. Avoid requiring extra paid generation to load fixed content; audio and conversation costs are measured separately.

## Files
- `checkpoints.json`: original pilot scenarios, marked draft.
- `validate.mjs`: content validator and conservative evidence-eligibility helper, not a scoring implementation.
- `validate.test.mjs`: structural and evidence-eligibility regression tests.
- Run `node curriculum/intensive-transfer/validate.mjs` and `node --test curriculum/intensive-transfer/validate.test.mjs`.

## Next phase
Implement the reviewable runtime and separate evidence storage after agreeing the data contract. Add two parallel unseen variants per checkpoint, source-rich listening/reading tasks and item-level vocabulary/grammar dependency maps. Measure retention and task transfer with real learners before claiming mastery or a competitive benchmark.