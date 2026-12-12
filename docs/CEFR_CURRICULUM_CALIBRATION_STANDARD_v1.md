# Ñahtive CEFR Curriculum Calibration Standard
## A1–C2 generator and lesson-design standard — version 1.0

**Status:** Development standard; requires academic and learner validation before production  
**Coverage:** All six CEFR levels and all 24 current curriculum units  
**Machine-enforced companion:** `supabase/functions/generate-lesson/cefr-curriculum-scope.ts`  
**A1 first-unit micro-scope:** `supabase/functions/generate-lesson/a1-curriculum-scope.ts`

## 1. Governing rule

The curriculum defines what the learner is expected to do. The lesson engine chooses how to teach and practice it. The model must not silently expand the objective, increase the CEFR level, or assess language that has not been taught or established as prior knowledge.

A level is not determined by sentence length, rare vocabulary, or how intimidating a lesson feels. Difficulty is the combined effect of lexical familiarity, grammar, syntax, discourse organization, speech rate, accent familiarity, inference, task complexity, interaction management, time pressure and independence.

The scope module contains review thresholds for unusually long listening and response content. Those thresholds are guardrails for severe overruns, **not** a CEFR classifier or an automatic quality score.

## 2. Level calibration matrix

| Level | Learner capability being developed | Listening | Speaking / interaction | Independent production | Scaffolding |
|---|---|---|---|---|---|
| A1 | Familiar words and basic expressions for personal information and immediate needs | Very short, clear, predictable; key information explicit | One purpose at a time; short phrases; predictable follow-up | Words, chunks and short direct sentences | Model, explain in English, guide one variation, then brief independent retrieval |
| A2 | Routine exchanges and simple descriptions of immediate surroundings and recent experiences | Short connected exchanges; limited contextual interpretation | Several related turns; simple follow-up, reason or adjustment | Connected simple sentences and short descriptions/accounts | Useful frames first, then personalized response with fewer prompts |
| B1 | Main points on familiar matters, connected descriptions, experiences, plans and reasons | Connected speech; identify main point and supporting details | Sustain a straightforward exchange, explain a problem, clarify and respond | Organized connected speech with sequence, reasons and examples | Planning cues and focused language preparation; no final scripted answer |
| B2 | Complex concrete and abstract topics, viewpoints and flexible interaction | Extended natural speech with stance and implied relationships | Negotiate, disagree tactfully, answer objections and adapt arguments | Developed explanations and arguments with qualification and counterpoints | Precision and discourse strategy; learner makes independent choices |
| C1 | Demanding extended language and nuanced social, academic and professional communication | Extended discourse with implicit relationships, register and stance shifts | Flexible spontaneous interaction, synthesis, tact and ambiguity management | Nuanced, well-structured discourse distinguishing evidence and implication | Minimal scaffolding; focus on precision, register and self-editing |
| C2 | Fine shades of meaning, idiom, rhetoric and near-complete flexibility | Dense, nuanced speech including irony, understatement and rhetorical shifts | Lead and redirect complex discussion; control interpersonal and rhetorical effect | Precise, idiomatic and flexible expression | Selective prompts only; learner independently chooses form and effect |

### Level boundaries

- **A1:** Never assume prior Spanish. Do not bundle multiple unfamiliar verb systems or demand extended spontaneous conversation.
- **A2:** Familiar everyday situations, connected simple language and common past-time reference. Do not smuggle in B1-level sustained narration or abstract argument.
- **B1:** Connected discourse, explanations, reasons, personal accounts and clarification. Do not require B2-level nuanced debate as the default.
- **B2:** Argument, negotiation, qualification and counterpoints. Complexity should be meaningful, not verbosity or obscure vocabulary.
- **C1:** Nuance, synthesis, implication, register and flexible discourse. Interpretive tasks must allow evidence-based alternatives.
- **C2:** Precision, idiom, rhetoric, humor and subtle pragmatic control. Do not turn C2 into obscure trivia or accent guessing.

## 3. Unit-level calibration

These are the required instructional boundaries for the 24 curriculum units. Each lesson must also match the exact assigned objective and evidence-of-learning statement supplied by the curriculum.

### A1 — Foundational everyday communication

| Unit | Core outcome | Mandatory boundary |
|---|---|---|
| A1.01 First interactions and personal information | Greet, exchange a small amount of personal information and close a brief interaction | Sequence names, origin, age and formality separately. Do not bundle all personal-information structures into the first lesson. |
| A1.02 Everyday needs, places and simple requests | Ask for one familiar item or place, express an immediate need and understand a short response | Teach requests and locations in small steps. Introduce hay and estar separately before contrasting them; avoid multi-step directions. |
| A1.03 Food, cafés and simple choices | Order one familiar item, make a simple choice and answer one predictable follow-up | Teach menu vocabulary first. Do not assume gustar, object pronouns or conditional politeness unless taught. |
| A1.04 Daily life, time and familiar routines | Understand and describe a few familiar routine activities and simple times | Limit new verbs and time expressions. Do not require full reflexive paradigms or long routine monologues. |

### A2 — Routine independence

| Unit | Core outcome | Mandatory boundary |
|---|---|---|
| A2.01 Making plans and adjusting them naturally | Suggest a familiar plan, respond to a conflict, propose an alternative and confirm it | Keep the exchange familiar and connected; do not demand elaborate explanations, multiple tense contrasts or B1-level negotiation. |
| A2.02 Appointments, services and changing arrangements | Make or change an appointment, explain a simple conflict and confirm details | Teach date/time language and relevant request forms first. Limit the number of constraints and alternatives. |
| A2.03 Shopping, returns and everyday decisions | Describe a familiar product or simple issue, compare two options and request a solution | Use familiar product vocabulary and one comparison focus. Do not require a complex complaint or legal/consumer argument. |
| A2.04 Personal experiences and recent events | Understand and recount a short recent event with a simple reaction | Teach relevant past forms and sequence markers before assessment. Avoid nuanced narrative aspect contrasts as a hidden prerequisite. |

### B1 — Connected communication and problem-solving

| Unit | Core outcome | Mandatory boundary |
|---|---|---|
| B1.01 Explain a problem and reach a solution | Explain a familiar problem, clarify a misunderstanding and agree on a practical next step | Require connected explanation and repair, but keep the context familiar and the solution concrete. |
| B1.02 Narrate experiences and explain plans | Tell a connected personal account and relate it to a future plan with reasons | Assess meaningful time relationships and sequence, not exhaustive tense paradigms or literary narration. |
| B1.03 Travel changes and practical problem-solving | Explain a disruption, ask for clarification and negotiate a workable alternative | Use realistic constraints and natural repair strategies; do not turn it into a technical specialist briefing. |
| B1.04 Stories, opinions and social connection | Tell a relevant story, explain why it mattered and respond to another viewpoint | Require a clear point and supporting reason; avoid abstract debate or subtle subtext as a hidden prerequisite. |

### B2 — Flexible argument and negotiation

| Unit | Core outcome | Mandatory boundary |
|---|---|---|
| B2.01 Negotiate options and manage disagreement | Compare options, qualify a position, respond to objections and propose a compromise | Assess nuance and interactional flexibility, not a memorized diplomatic phrase. |
| B2.02 Explain complex situations and defend a position | Present a supported argument, attribute viewpoints and respond to a counterpoint | Claims and evidence must be distinguishable; do not reward verbosity without coherent reasoning. |
| B2.03 Resolve everyday disputes and negotiate outcomes | Identify priorities, acknowledge objections and negotiate a defensible outcome | Include competing constraints and meaningful compromise; avoid contrived conflict or specialist knowledge. |
| B2.04 Discuss culture, media and changing perspectives | Analyze a familiar cultural or media issue and defend a qualified view | Provide enough context; evaluate argument quality separately from agreement with a viewpoint. |

### C1 — Nuanced, flexible communication

| Unit | Core outcome | Mandatory boundary |
|---|---|---|
| C1.01 Nuanced social conversations and relationships | Interpret indirect meaning, clarify ambiguity and disagree tactfully | Accept multiple plausible interpretations when supported by contextual or linguistic evidence. |
| C1.02 Synthesize information and communicate implications | Synthesize multiple viewpoints and explain implications while separating evidence from interpretation | Use coherent source material and assess synthesis accuracy, not memory for incidental details. |
| C1.03 Subtext, relationships and social dynamics | Interpret interpersonal stance and navigate a sensitive exchange with deliberate register control | Do not treat cultural stereotypes as facts; interpretations must be grounded in cues and context. |
| C1.04 Synthesize perspectives on culture and society | Compare competing perspectives, evaluate implications and present a qualified synthesis | Require balanced synthesis and clear attribution; distinguish fact, inference and opinion. |

### C2 — Precision, rhetoric and pragmatic mastery

| Unit | Core outcome | Mandatory boundary |
|---|---|---|
| C2.01 Control nuance, idiom and rhetorical effect | Interpret and produce idiomatic language with precise control of tone and rhetorical effect | Do not use obscure idioms as trivia; evaluate appropriateness, meaning and audience effect in context. |
| C2.02 Lead complex discussions and persuade precisely | Lead a complex discussion, synthesize positions and guide it toward a clear outcome | Assess responsiveness and discussion leadership, not dominance or speaking time. |
| C2.03 Humor, irony and fine shades of meaning | Interpret humor, irony and indirect criticism and respond with context-appropriate tone | Allow culturally plausible alternate interpretations; never grade humor by evaluator preference. |
| C2.04 Lead complex social and cultural discussions | Synthesize competing views, redirect discussion productively and preserve nuance | Use rich but fair context; avoid rewarding obscure cultural knowledge unrelated to language ability. |

## 4. Five-stage lesson architecture across all levels

The five-stage architecture remains consistent, but the intellectual demand and support change by level.

1. **Brief & Listen:** establish the communicative purpose and provide a level-appropriate listening sample. Ask a clear listening question. Do not use length or speed as artificial difficulty.
2. **Useful Language:** teach only the vocabulary, phrase patterns, grammar, discourse moves or pragmatic choices needed for the objective. Explain meaning and use in English where helpful.
3. **Pattern Transformation:** require meaningful manipulation appropriate to level. A1 changes one familiar element; B2–C2 may qualify, reformulate, attribute or shift register.
4. **Sentence Construction:** reduce support deliberately. Word tiles are one possible exercise, never the only evidence of productive ability.
5. **Independent Performance:** require an authentic task aligned to the objective. The learner must make meaningful choices without a copyable answer. Speaking credit requires microphone-originated speech when speaking is assessed.

Do not force every objective into the same exercise mechanics. A listening objective should assess listening comprehension; a pragmatics objective should assess contextual choice; a grammar objective should assess use of the target form in meaning.

## 5. Assessment rules

Assess the stated objective, not general impressions of fluency.

Required dimensions as relevant:
- task completion and meaning;
- listening or reading comprehension;
- comprehensibility;
- vocabulary appropriateness and range;
- grammatical control at the target level;
- fluency and interaction management;
- register and pragmatic fit;
- independence and support used.

### Fairness requirements

- Do not penalize a learner for an untaught structure.
- Accept natural, meaning-equivalent responses unless the target form itself is the lesson objective.
- Distinguish a language error from a speech-recognition or connection failure.
- Do not equate accent imitation with communicative competence.
- Do not score C1/C2 interpretation as a single correct answer where multiple readings are defensible.
- Do not let one strong skill hide a weak one; report skill-specific evidence.
- A single successful attempt is evidence of performance, not durable mastery.

### Mastery states

Use explicit states: **introduced → practicing → developing → demonstrated → due for review**. A learner should demonstrate a skill again after time has passed and in a changed context before Ñahtive describes it as retained.

## 6. Remediation and adaptation

Adapt support and practice—not the learner's chosen CEFR level.

| Evidence | Response |
|---|---|
| Repeated vocabulary retrieval difficulty | Short retrieval set, contrastive examples, spaced review |
| Grammar form is understood but not produced | One focused transformation drill, then personalized sentence |
| Listening misses key details | Replay with a narrower listening question, then transcript and focused noticing |
| Speech is understandable but hesitant | Short planning time, chunk retrieval and a second independent attempt |
| Meaning is clear but register is mismatched | Contrast two real contexts and explain likely interpersonal effect |
| Learner succeeds only with prompts | Fade one prompt at a time and reassess independently |
| Speech recognition or audio fails | Mark attempt inconclusive and offer retry; never treat technical failure as learner failure |

The system may increase or reduce scaffolding, vary contexts and schedule review. It must not silently promote or demote a learner.

## 7. Content and quality gates

Every generated lesson must pass:
1. schema and required-field validation;
2. assigned CEFR and unit scope validation;
3. objective/evidence alignment review;
4. teach-before-test review;
5. natural Latin American Spanish review;
6. listening and task complexity review;
7. assessment fairness and alternative-answer review;
8. regression tests for known failure cases.

Deterministic checks can catch structural errors and severe overruns. They cannot prove naturalness, pedagogy or CEFR validity on their own. Model-based quality review and human learner validation remain necessary.

## 8. Rollout and acceptance criteria

1. Validate A1.01 micro-lessons with a true beginner.
2. Complete and validate all four A1 units before expanding A1 production.
3. Pilot one representative unit at A2, B1, B2, C1 and C2; calibrate against the relevant descriptors and learner performance.
4. Review all 24 units and their 96 objectives for prerequisites, teachable scope and evidence.
5. Generate lessons in controlled batches; do not bulk-publish unreviewed generated content.
6. Require regression tests and human review before production deployment.

**Production release gate:** no deployment until the full generator type-checks, regression suite passes, representative lessons at all six levels have been reviewed, and A1 has been tested with genuine beginners.
