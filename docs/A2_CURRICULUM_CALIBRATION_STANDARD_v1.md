# Ñahtive A2 Curriculum Calibration Standard
## Routine independence — version 1.0

**Status:** Proposed development standard; requires learner and native-speaker validation before publication  
**Applies to:** A2 units, generated lessons, listening, speaking, interaction, grammar, vocabulary, pragmatics and assessment  
**Default variety:** Contemporary Latin American Spanish, broadly intelligible core; regional usage explicitly labeled  
**Machine-enforced companion:** `supabase/functions/generate-lesson/a2-curriculum-scope.ts`

## 1. A2 promise

An A2 learner can manage routine exchanges on familiar matters, describe immediate needs and surroundings, exchange simple information, and give a short account of familiar experiences. The learner may still need clear speech, repetition, thinking time and help when an exchange becomes unpredictable.

A2 is not:
- sustained spontaneous narration with multiple time-frame contrasts;
- abstract argument, nuanced negotiation or complex complaint handling;
- mastery of every present, past, conditional or subjunctive form;
- understanding rapid, dense conversation with unexplained regional slang;
- producing long answers merely to demonstrate level.

**Governing rule:** A2 increases independence and connectedness, not arbitrary sentence length or grammar density. Each lesson teaches the language it assesses.

## 2. What changes from A1

| Dimension | A1 foundation | A2 development |
|---|---|---|
| Communication | One immediate purpose at a time | Complete a familiar routine task across several related turns |
| Listening | Very short, predictable, explicit | Short connected exchange with several explicit details and limited contextual interpretation |
| Speaking | Short phrase or simple sentence | Connected simple sentences and short descriptions/accounts |
| Interaction | Predictable question and response | Follow-up, adjustment, simple reason, confirmation or clarification |
| Grammar | One useful pattern at a time | Combine familiar patterns and add one limited new target at a time |
| Vocabulary | Immediate concrete needs | Familiar social, service, shopping and experience vocabulary |
| Independence | Model, guided variation, short retrieval | Useful frames first, then faded prompts and a personalized response |
| Repair | Repeat or use a taught phrase | Ask for clarification, offer an alternative, confirm or correct a simple misunderstanding |

A learner should not be forced to use all these abilities in every activity. The assigned objective determines the evidence.

## 3. A2 level boundaries

- Keep situations familiar and socially plausible.
- Use short connected exchanges; usually two speakers and one clear communicative problem.
- Teach one main new grammar pattern or discourse move per instructional segment.
- Recycle previously taught forms. A lesson may combine familiar language, but it must not introduce several unrelated systems together.
- Introduce common past-time reference in small, sequenced steps. Do not require an imperfect/preterite contrast unless the specific contrast has been taught and practiced.
- Treat high-utility expressions as chunks when appropriate; do not quietly assess the full grammar paradigm behind a chunk.
- Use one predictable complication at a time. Increase choice before increasing linguistic complexity.
- Allow processing time and a request for repetition.
- English instructions and concise grammar explanations remain appropriate.

## 4. Four-unit progression

### A2.01 — Making plans and adjusting them naturally
**Can-do:** Suggest a familiar plan, check availability, accept or decline, offer one alternative and confirm details.

Sequence the four objectives:
1. Suggest a casual plan and ask whether the time works. Teach one invitation frame and one availability question.
2. Understand a short exchange with one scheduling conflict and one alternative. Assess listening details, not spontaneous narration.
3. Choose a natural acceptance, refusal or rescheduling response for a clearly stated relationship. Label regional forms; do not call Mexican or Colombian slang universal.
4. Handle one changed plan with a simple reason, alternative and confirmation in a brief role-play.

**Keep out:** elaborate negotiation, multiple hypothetical conditions, subjunctive/conditional paradigms, several simultaneous conflicts, and unexplained slang.

### A2.02 — Appointments, services and changing arrangements
**Can-do:** Understand or make a routine appointment, explain one simple conflict, request a service and confirm practical details.

Sequence:
1. Identify date, time, conflict and alternative in a short service exchange.
2. Change an appointment and repeat the confirmed date/time.
3. Use a small set of obligation/ability/past-time expressions as taught chunks or limited forms; isolate them in separate practice.
4. Make a clear, courteous service request and close the interaction.

**Keep out:** dense scheduling constraints, legal/bureaucratic language, full usted or conditional paradigms, and several new tense systems in one lesson.

### A2.03 — Shopping, returns and everyday decisions
**Can-do:** Ask about a familiar product, compare two options, explain one simple issue and request a practical solution.

Sequence:
1. Understand the product, price/size detail, issue and next step in a short exchange.
2. Compare two familiar options and state a preference or make one request.
3. Practice one comparative frame and one simple completed-event expression in separate steps.
4. Explain one issue and ask for help with appropriate directness.

**Keep out:** complex consumer disputes, legal claims, technical product vocabulary, multi-factor comparisons and abstract argument.

### A2.04 — Personal experiences and recent events
**Can-do:** Follow and give a short chronological account of a familiar recent experience, react and ask one relevant follow-up.

Sequence:
1. Follow a short account and identify the main event plus one detail or reaction.
2. Describe one recent experience with a small set of taught completed-past forms.
3. Use common preterite forms and basic sequence markers for two or three connected statements.
4. React naturally and ask one relevant follow-up question.

**Keep out:** hidden imperfect/preterite contrasts, pluperfect, long autobiographical narration, multiple time shifts and abstract interpretation.

## 5. Five-stage lesson architecture

1. **Brief & Listen:** establish the real-world purpose; use a short connected exchange at natural, clear speed. Ask a question tied to the assigned objective.
2. **Useful Language:** teach a small set of expressions with function, meaning, register and regional reach. Explain grammar in English when useful.
3. **Pattern Transformation:** manipulate the taught target meaningfully. Change one variable at a time before combining familiar patterns.
4. **Sentence Construction:** retrieve and assemble useful chunks or words. Do not let visible tiles substitute for independent production.
5. **Independent Performance:** use a fresh but familiar situation. Fade sentence prompts; require only the evidence specified by the objective.

The five stages are a method, not a reason to force every objective into the same task type. A listening objective must be passed through listening evidence; a pragmatics objective must assess contextual choice; speaking credit must use actual microphone-originated speech when the assessment is speaking.

## 6. Language and naturalness rules

- Default to contemporary Latin American Spanish with broadly intelligible core expressions.
- State who might use a regional expression and where it is common; avoid presenting one country's usage as universal.
- Prefer functional translations over word-for-word glosses.
- Dialogue must sound like people coordinating ordinary life, not actors reading a grammar worksheet.
- Do not add workplace, military, tactical or artificial customer-service content unless it is the actual everyday objective.
- Accept natural equivalent answers that satisfy the objective.
- Do not penalize an untaught structure or require a particular regional phrase.

## 7. Assessment and remediation

Assess only the objective taught. Report task completion, comprehensibility, relevant language control, listening accuracy, interaction and pragmatic fit as appropriate; do not collapse unrelated skills into one score.

- If listening detail is missed, replay a focused segment and ask a narrower question before revealing the transcript.
- If the learner understands a phrase but cannot retrieve it, use a short retrieval cue and fade it on the next attempt.
- If a grammar form is inaccurate, isolate that form rather than reteaching the entire unit.
- If a pragmatic choice is awkward, contrast two real contexts and explain likely interpersonal effect.
- If the microphone or transcription fails, mark the attempt inconclusive and offer retry; do not treat technical failure as learner failure.
- A single successful attempt is evidence of performance, not durable mastery. Revisit the skill in a changed context after time has passed.

## 8. Automated and human quality gates

Every A2 objective must resolve to a micro-scope. The generator must reject level/objective mismatch, prohibited advanced forms when they are not taught, and severe listening/response overruns. These deterministic checks are guardrails, not a substitute for academic review.

Human review must check:
- objective and evidence match;
- all essential vocabulary and structures are taught before assessment;
- no more than one principal new grammar target is introduced per segment;
- listening is comprehensible and contains only details the question asks about;
- phrase use is natural for the stated relationship and variety;
- accepted answers include valid alternatives;
- the final task is independent but fair for A2;
- the learner can complete the task without hidden B1 demands.

Keep A2 content in beta until representative learners and qualified speakers validate it.
