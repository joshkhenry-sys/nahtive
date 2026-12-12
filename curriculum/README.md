# Ñahtive curriculum system

## Product principle
The curriculum is the product; the website is the classroom. The instructional system borrows the rigor of intensive government language programs—clear objectives, structured instruction, deliberate practice, authentic interaction, performance assessment and targeted remediation—without military subject matter, role-play or branding.

## Instructional rules
1. Teach communicative outcomes, not lists. Every unit starts with something a learner must do in ordinary life.
2. Teach the move and its context. Explain what a phrase accomplishes, how direct or warm it sounds, who might use it, and where it is common.
3. Prioritize living Spanish. Use contemporary speech, natural turn-taking, common multiword expressions, discourse markers and connected thoughts. Avoid dialogue that exists only to demonstrate a grammar rule.
4. Be honest about variation. The default is contemporary Latin American Spanish, not an invented universal dialect. Label regional forms, explain register, and provide alternatives where usage differs.
5. Use English strategically. Explain difficult grammar and pragmatic contrasts in English; move into Spanish for examples, listening and communication.
6. Progress from controlled to independent performance: briefing, noticing/listening, explicit instruction, controlled drills, guided interaction, independent performance, debrief and remediation.
7. Correct for transfer. Identify recurring patterns, explain the underlying issue, require a corrected retry, and revisit the pattern later.
8. Do not confuse transcription with pronunciation. A speech transcript can support language assessment; it is not a phonetic pronunciation score.
9. The language model executes the curriculum; it does not invent it. It may adapt explanations, prompts and feedback only within fixed objectives, target language and assessment rules.
10. Native review is a release gate. Beta content must be reviewed by qualified native speakers from the varieties represented before being marked published.

## Curriculum architecture
- CEFR levels define broad proficiency progression.
- Competency domains describe what learners can do across listening, interaction, production, reading, writing, grammar, lexis and pragmatics.
- Instructional units group related real-world outcomes.
- Learning objectives define observable evidence and mastery thresholds.
- Lessons specify target functions, structures, expressions and regional notes.
- Activities implement the teaching sequence.
- Rubrics evaluate distinct dimensions rather than one opaque score.
- Learner attempts and competency progress are stored separately from curriculum content.

## Beta editorial quality gate
A lesson is not ready because its Spanish is grammatically possible. Reviewers must check whether a real speaker would naturally say it in the stated situation; whether relationship and register are clear; whether a phrase is common, regional, dated, formal or slang; whether translations are functional rather than literal; whether the exchange sounds like conversation rather than a worksheet; whether multiple valid answers are accepted; and whether the task requires understanding and responding, not merely repeating.

## Pilots

- **A1:** `curriculum/a1/a1-pilot-sequence.v1.json` defines the true-beginner sequence and its prerequisite boundaries.
- **A2:** `curriculum/a2/a2-pilot-sequence.v1.json` defines all 16 objective-level pilot lessons across four units. The generator enforces companion micro-scopes in `supabase/functions/generate-lesson/a2-curriculum-scope.ts`.

A2 progresses through familiar social plans, appointments and services, shopping decisions, and short recent-experience accounts. Regional expressions are labeled rather than treated as universal. Native-speaker review and representative learner testing are required before public publication.
