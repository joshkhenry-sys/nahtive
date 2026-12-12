# Ñahtive Academic & Instructional Blueprint
## Version 1.0 — Product and engineering governing specification

**Status:** Foundational specification  
**Product:** Ñahtive — Spanish-only language training  
**Primary curriculum framework:** CEFR (A1–C2)  
**Instructional influences:** DLIFLC-style structured proficiency training; ACTFL-style communication-task assessment; evidence-informed retrieval, spacing, feedback and deliberate practice.

---

## 1. Product thesis

Ñahtive is a structured Spanish-language training system delivered through software. It is not a collection of AI-generated lessons and it is not a points-first language game.

Its purpose is to help learners develop demonstrable ability to understand and communicate in Spanish in meaningful real-world contexts.

The learner should finish a session knowing what they can do now that they could not reliably do before.

### Governing principle

**The curriculum controls what is taught. The instructional system controls how it is taught. AI delivers, personalizes and evaluates instruction within those boundaries.**

AI must not independently invent curriculum scope, CEFR level expectations, prerequisites or advancement criteria.

## 2. Non-negotiable academic principles

1. **CEFR alignment is substantive, not decorative.** A level label must correspond to the language tasks, text complexity, interaction demands and learner independence expected at that level.
2. **Teach before testing.** A learner must be taught or appropriately prepared for the language an assessment expects.
3. **Progress from supported to independent performance.** Recognition alone is not mastery.
4. **Meaning comes first, with explicit form instruction.** Learners understand the communicative purpose and receive clear explanations of useful vocabulary and grammar.
5. **All four skills matter.** Listening, speaking, reading and writing are developed and assessed, with integrated tasks wherever useful.
6. **Authenticity is level-controlled.** Realistic language and cultural context are introduced without overwhelming learners with unexplained regional variation or advanced structures.
7. **Errors are instructional data.** Feedback identifies the issue, explains it briefly and gives the learner a meaningful chance to correct it.
8. **Retention is planned.** Previously learned language returns through cumulative practice and spaced retrieval.
9. **Advancement is earned through evidence.** Lesson completion, time spent, streaks or points cannot establish proficiency.
10. **Engagement comes from growing capability.** No dependence on cartoon rewards, artificial currencies, pressure streaks or meaningless badges.

## 3. CEFR curriculum governance

Ñahtive uses CEFR levels A1, A2, B1, B2, C1 and C2. CEFR descriptors define the target outcomes. The ILR framework used in some defense language programs is not interchangeable with CEFR; DLIFLC practices are instructional inspiration, not a conversion table.

Each curriculum unit must be represented as structured data with, at minimum:

- level and unit identifiers;
- communicative domain and real-world context;
- measurable can-do objective;
- prerequisite objectives;
- target functions and language forms;
- vocabulary scope and approved lexical items;
- grammar scope and prerequisite knowledge;
- expected text/conversation type and complexity;
- receptive and productive skill targets;
- allowed scaffolds and support;
- assessment evidence and mastery criteria;
- cumulative-review links;
- regional Spanish notes, where relevant.

### Level intent

These are broad guardrails, not substitutes for the official CEFR descriptors.

| Level | Instructional target | Expected independence |
|---|---|---|
| A1 | Familiar words and basic expressions; personal information; simple needs; highly predictable exchanges. | Can communicate with very simple language, repetition and support. Suitable for a learner starting with no Spanish. |
| A2 | Frequent everyday situations; routine exchanges; simple descriptions of immediate surroundings, needs and past experiences. | Can manage short, familiar exchanges with clear language and some support. |
| B1 | Main points on familiar matters; connected descriptions; experiences, plans, reasons and opinions. | Can handle many common situations and sustain straightforward conversation. |
| B2 | More complex concrete and abstract topics; detailed explanations; viewpoints and spontaneous interaction. | Can interact with a degree of fluency and flexibility without excessive strain. |
| C1 | Complex texts and topics; implicit meaning; flexible, effective communication for social, academic and professional purposes. | Can communicate fluently and organize nuanced expression. |
| C2 | Very high comprehension and precision across demanding contexts; subtle distinctions and flexible reformulation. | Can express fine shades of meaning with very high control. |

### Level-boundary rules

- A1 must assume no prior Spanish unless the learner's diagnostic evidence establishes otherwise. User-selected A1 is never treated as permission to skip foundational instruction.
- A lesson may preview a later-level expression only when it is clearly marked, explained, optional and not required for success.
- Advanced vocabulary or grammar must not be used as hidden prerequisites.
- Difficulty is multidimensional: vocabulary familiarity, grammar, syntax, discourse length, speech rate, accent familiarity, inference, task complexity, time pressure and required independence all matter.
- Sentence length alone is not a valid CEFR classifier.
- Regional language is introduced intentionally. The default foundation is broadly understandable Latin American Spanish; regional forms are labeled and contextualized rather than mixed randomly.

## 4. Curriculum before generation

The curriculum is the source of truth. Each lesson is generated from an approved objective and its constraints.

The generator receives a bounded lesson specification; it does not choose the level, invent the objective or expand the grammar syllabus.

### Required generation inputs

- learner's selected CEFR level;
- approved unit and lesson objective;
- prerequisite and previously taught language;
- target vocabulary and grammar scope;
- allowed new language, if any;
- scenario and communicative function;
- skill targets;
- scaffolding policy;
- assessment rubric;
- learner's known strengths and error history, when available.

### Generation prohibitions

- Do not introduce unexplained grammar beyond the lesson scope.
- Do not require vocabulary that is neither taught nor safely inferable at the target level.
- Do not make the listening passage materially harder than the stated objective.
- Do not use ambiguous prompts with multiple unacknowledged correct answers.
- Do not test an untaught construction as a pass/fail requirement.
- Do not fabricate cultural or regional claims.
- Do not label a lesson A1 merely because its topic is familiar.

## 5. Instructional lesson architecture

Retain Ñahtive's five-stage structure, but make each stage pedagogically purposeful. The stages are a connected learning sequence, not five repeated quiz templates.

### Stage 1 — Brief & Listen
Establish the real-world context, the learner's objective and an understandable first encounter with the target language. Listening should be accessible at the target level. Text support is revealed according to the instructional design, not used to conceal poor audio comprehension.

### Stage 2 — Useful Language
Teach a small, purposeful set of vocabulary, phrases and grammar patterns needed for the objective. Explain meaning, form and use clearly in English when that best supports learning. Distinguish essential target language from optional enrichment.

### Stage 3 — Pattern Transformation
Move beyond rote repetition. Learners manipulate the taught pattern across people, objects, time, polarity or communicative intent, within the approved grammar scope. Feedback explains why an answer works.

### Stage 4 — Sentence Construction
Move from guided construction toward learner-generated language. Scaffolding decreases deliberately. Word tiles may be one exercise type, but cannot be the sole evidence of productive ability.

### Stage 5 — Independent Performance
The learner completes a meaningful task using the lesson's objective without answer choices, copyable target text or excessive prompts. Speaking must require actual spoken production when speaking is the assessed skill. A transcript or copied phrase cannot count as proof of independent speech.

Each lesson ends with concise performance feedback: demonstrated capability, one or two priority corrections, and a specific next practice recommendation.

## 6. Four-skill development and integrated tasks

- **Listening:** identify key information, understand familiar exchanges, follow instructions and progressively handle connected natural speech.
- **Speaking:** pronounce intelligibly, retrieve language, formulate responses, ask questions, clarify and sustain interaction.
- **Reading:** understand practical messages, notices, short texts and increasingly complex authentic material.
- **Writing:** produce meaningful words, sentences, messages, descriptions and extended texts appropriate to level.

Integrated task example — making plans:
1. Listen to two people arrange a meeting.
2. Read a short confirmation message.
3. Respond orally when the time changes.
4. Write a concise message proposing an alternative.

Skill scores remain distinct. A strong vocabulary result must not conceal weak listening or speaking.

## 7. Assessment and mastery

Assessment is criterion-referenced: performance is judged against the lesson objective and level-appropriate rubric, not against other learners.

### Evidence dimensions

- task completion and communicative effectiveness;
- comprehensibility;
- vocabulary range and appropriateness;
- grammatical control appropriate to level;
- listening or reading comprehension;
- fluency and interaction, where relevant;
- independence and use of scaffolds.

Accuracy expectations must be level-sensitive. A1 learners are not judged by C1 standards; errors that do not prevent the target communication should not automatically invalidate a response.

### Assessment integrity

- The assessment must match what was taught.
- Rubrics and pass thresholds must be defined before generation.
- A speaking assessment must verify speech input and evaluate the spoken response, not merely compare typed or copied text.
- Automated speech recognition confidence is not itself a proficiency score.
- Ambiguous or technically failed attempts are not learner failures.
- Provide actionable feedback and a chance to retry or remediate.
- Report skill-specific evidence; avoid presenting a single composite score as a complete measure of proficiency.

### Mastery states

Use explicit states such as **introduced**, **practicing**, **developing**, **demonstrated** and **due for review**. Do not claim durable mastery from one successful attempt. Repeated evidence across time and contexts is required.

## 8. Adaptive learning and remediation

Adapt practice, not the learner's selected CEFR level.

The system may adjust:
- amount of scaffolding;
- number and spacing of retrieval attempts;
- scenario familiarity;
- pace and chunk size;
- review frequency;
- choice of remedial explanation;
- practice focus based on recurring errors.

The system must not silently promote or demote a learner's curriculum level. A proposed level change requires transparent evidence and learner choice.

### Error taxonomy

Track errors in useful categories, such as:
- vocabulary retrieval or meaning;
- gender and agreement;
- verb form or tense;
- word order and sentence structure;
- prepositions;
- listening discrimination;
- pronunciation and intelligibility;
- interaction strategy or failure to clarify.

Remediation should address the likely cause, not merely repeat the same question.

## 9. Retention and cumulative review

Use retrieval practice and spaced review to revisit language after initial instruction.

Review scheduling should consider:
- accuracy;
- response latency where reliable;
- amount of assistance;
- confidence where collected;
- time since last successful retrieval;
- performance across different contexts.

Previously taught language should recur in later units and integrated scenarios. Review must not become random repetition or introduce a new grammar burden.

## 10. Engagement without gimmicks

The engagement loop is:

**Understand → Practice → Succeed independently → See evidence of progress → Want to take on the next meaningful challenge.**

Product features:
- visible capabilities gained, phrased as "You can now…";
- clear lesson objectives and a compelling end-of-lesson challenge;
- concise, specific performance reports;
- meaningful milestones tied to demonstrated ability;
- an adaptive next-step recommendation;
- real-world challenges that combine previously learned skills;
- calm, immediate feedback and satisfying interaction design.

Avoid:
- cartoon mascots and childish reward language;
- artificial coins or currencies;
- pressure-based streaks and heart systems;
- leaderboards as a primary motivator;
- badges for mere attendance or lesson count;
- excessive celebration animations and interruptions.

## 11. Real-World Challenge system

A Real-World Challenge is a scenario-based assessment that combines previously taught language in a coherent situation.

Examples include ordering at a café, navigating a city, arranging plans, shopping, checking into accommodation and handling an everyday problem.

Each challenge must:
- have a clear communicative objective;
- be level-calibrated;
- use language taught previously or provide appropriate scaffolding;
- include realistic turns and follow-up questions;
- permit clarification and repair strategies;
- evaluate communication, not memorized scripts alone;
- provide feedback and a repeat opportunity.

Challenges are not all-or-nothing games. They are meaningful demonstrations of capability.

## 12. Regional and cultural authenticity

- Establish broadly understandable Latin American Spanish as the initial foundation.
- Teach regional variation progressively and label it accurately.
- Explain when an expression is regional, informal, formal or context-specific.
- Avoid treating one country's usage as universal.
- Prioritize natural, contemporary language over textbook sentences that sound unnatural.
- Cultural notes should explain context and interaction norms without stereotypes.

## 13. Technical quality gates

Every generated lesson must pass independent gates. Structural validity does not imply pedagogical validity.

### Gate A — Schema and structural validation
Required fields, types, counts, exercise structures, valid answer keys, tile integrity, audio metadata and rendering compatibility.

### Gate B — Curriculum alignment
Objective matches the approved curriculum record; prerequisites are satisfied; target language stays within approved scope.

### Gate C — CEFR and difficulty validation
Evaluate vocabulary, grammar, syntax, discourse, input speed, inference, task demands and independence against the level-specific specification.

### Gate D — Instructional coherence
The lesson teaches the language needed for its exercises; instructions are clear; examples and answer keys are correct; stages build toward the objective.

### Gate E — Authenticity and language quality
Spanish is grammatical, idiomatic for the stated context and region, and appropriate to the communicative purpose.

### Gate F — Assessment integrity
The final task measures the stated objective and cannot be passed through copying, guessing or unrelated interaction.

A lesson that fails a mandatory gate must not be published to the learner. A repair attempt must be revalidated. If it still fails, return a safe generation failure rather than silently relaxing standards.

## 14. Evaluation and test strategy

Build a permanent benchmark suite with representative lessons and learner profiles across A1–C2.

A1 test cases must include true beginners with zero prior Spanish. Each level must include:
- simple and more demanding objectives within that level;
- listening, speaking, reading and writing tasks;
- common learner errors;
- regional language checks;
- edge cases for ambiguous prompts and multiple valid answers;
- examples just below, within and above the intended level boundary.

Use qualified human review to calibrate automated evaluators. Automated scores are decision support, not ground truth. Periodically compare evaluator judgments with expert ratings and learner performance.

Track:
- level misclassification rate;
- percentage of lessons passing all quality gates;
- learner task success and retry patterns;
- skill-specific improvement over time;
- retention on delayed review;
- frequency of learner reports that content is too difficult or too easy;
- false pass and false fail rates in speaking assessment.

## 15. Implementation sequence

Do not redesign the whole product or rewrite production code in one pass.

**Phase 1 — Audit and baseline**
- Map the current generator, prompts, schemas, evaluators, lesson stages, audio and speaking assessment.
- Identify where level, grammar and vocabulary decisions are currently made.
- Preserve current production behavior while documenting failure points.

**Phase 2 — Curriculum specification**
- Define the unit and objective schema.
- Create level descriptors and progression maps.
- Build prerequisite relationships and approved vocabulary/grammar scope.
- Create exemplar lessons and expert-reviewed boundary tests.

**Phase 3 — Validation layer**
- Add curriculum and pedagogical validation alongside existing structural validation.
- Ensure failures are visible in internal diagnostics and safe for learners.
- Add regression tests for known generation and assessment failures.

**Phase 4 — Pilot**
- Pilot a small set of objectives at A1 and A2, including genuine beginners.
- Review lesson quality with human evaluators and learner feedback.
- Expand only when the level boundaries are reliable.

**Phase 5 — Expand and personalize**
- Extend validated standards through B1–C2.
- Add adaptive remediation, cumulative review and Real-World Challenges.
- Add mastery reporting and competency-based progression.

## 16. Definition of done

Ñahtive is not ready to claim a level-aligned learning experience until:

- every lesson is linked to an approved objective;
- every objective has prerequisites and observable success criteria;
- generated content passes structural, curriculum, pedagogical, language and assessment checks;
- A1 is accessible to genuine beginners;
- learners are not assessed on untaught material;
- productive speaking cannot be passed by copying text;
- four skills have meaningful development pathways;
- review and progression are based on evidence;
- human-reviewed benchmark tests pass across the advertised levels;
- learner feedback and error data can drive controlled improvement.

---

## 17. Product north star

**Ñahtive measures progress by what a learner can understand, say, read and write independently — not by how many lessons they have completed.**

The learner should leave every session more capable, more confident and clear about what they can do next.
