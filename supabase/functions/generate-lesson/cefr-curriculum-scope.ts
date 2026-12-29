import { PHASE7_FOUNDATION } from "./phase7-foundation.ts";
import { PHASE2_UNITS } from "./phase2-curriculum.ts";

export type CEFRLevel = "A1" | "A2" | "B1" | "B2" | "C1" | "C2";

type LevelProfile = {
  learnerAssumption: string;
  listening: string;
  interaction: string;
  production: string;
  scaffolding: string;
  complexity: string;
  stretch: string;
  listeningReviewWords: number;
  responseReviewWords: number;
};

type UnitProfile = {
  focus: string;
  communicativeOutcome: string;
  boundary: string;
};

const LEVEL_PROFILES: Record<CEFRLevel, LevelProfile> = {
  A1: {
    learnerAssumption: "May have zero prior Spanish and no grammar terminology.",
    listening: "Very short, clearly articulated, predictable utterances. One speaker or a simple two-person exchange. Essential information is explicit; no inference is needed to pass.",
    interaction: "One clear purpose, one question at a time, predictable response and at most one simple follow-up. A short phrase or sentence can demonstrate success.",
    production: "Words, chunks and short direct sentences using language taught in this lesson or previously taught.",
    scaffolding: "Model meaning and pronunciation; provide a worked example; guide one variation at a time; then remove prompts for a very small independent response.",
    complexity: "Concrete familiar vocabulary, simple word order, one principal new language pattern at a time. English instructions and explanations.",
    stretch: "Stretch through independent retrieval, a new familiar person/item/place, or a small choice—not extra grammar, speed, length or hidden vocabulary.",
    listeningReviewWords: 30,
    responseReviewWords: 12
  },
  A2: {
    learnerAssumption: "Can manage familiar everyday language and simple routine exchanges, but may need clear speech and support.",
    listening: "Short connected exchanges on familiar topics. Two speakers are typical; key details are mostly explicit, with limited contextual interpretation.",
    interaction: "Several related turns to complete a familiar task, ask a simple follow-up, explain a basic problem or adjust a plan. Allow thinking time and repair.",
    production: "Connected simple sentences and short descriptions or accounts using familiar structures and a limited new target.",
    scaffolding: "Teach a small set of useful frames, contrast alternatives, then reduce prompts and require a personalized response.",
    complexity: "Everyday vocabulary, common present and past forms as taught, simple connectors, comparisons and basic reasons. Avoid stacking several new grammar systems.",
    stretch: "Increase choice, combine familiar structures, or add one predictable complication without turning the task into B1 spontaneous narration.",
    listeningReviewWords: 40,
    responseReviewWords: 16
  },
  B1: {
    learnerAssumption: "Can understand main points on familiar matters and produce connected language, though gaps and hesitation remain.",
    listening: "Connected speech on familiar topics with clear organization, some natural reductions and more than one relevant detail. Distinguish main point from supporting information.",
    interaction: "Sustain a straightforward exchange, explain a problem, narrate an experience, give reasons and manage a clarification or follow-up.",
    production: "Organized connected speech with sequence, reasons, examples or a clear point of view; occasional errors are expected.",
    scaffolding: "Use focused language preparation, planning cues and feedback; avoid supplying a complete script for the final performance.",
    complexity: "Multiple familiar time frames, common subordinate links, cause, contrast and consequence. The task should require connected meaning, not isolated grammar trivia.",
    stretch: "Introduce an unfamiliar detail within a familiar domain, require clarification or adaptation, and expect learner-led continuation.",
    listeningReviewWords: 135,
    responseReviewWords: 50
  },
  B2: {
    learnerAssumption: "Can interact with fluency and explain viewpoints on concrete and abstract topics.",
    listening: "Extended natural speech with varied supporting points, stance and some implied relationships; accent remains broadly accessible.",
    interaction: "Spontaneous discussion, negotiation, tactful disagreement, responding to objections and adapting arguments to the other speaker.",
    production: "Developed explanations and arguments with examples, qualification, counterpoints and coherent conclusions.",
    scaffolding: "Teach precision and discourse strategies, not basic sentence templates; final performance should allow independent choices.",
    complexity: "Abstract and concrete topics, varied syntax, reported viewpoints, conditional/concessive and other structures when relevant.",
    stretch: "Increase nuance, competing constraints and audience adaptation rather than merely increasing length or rare vocabulary.",
    listeningReviewWords: 180,
    responseReviewWords: 80
  },
  C1: {
    learnerAssumption: "Can understand demanding extended speech and communicate fluently for social, academic and professional purposes.",
    listening: "Extended authentic-style discourse with implicit relationships, stance shifts, register variation and nuanced argument structure.",
    interaction: "Flexible, spontaneous interaction requiring tact, clarification, synthesis, turn management and interpretation of indirect meaning.",
    production: "Well-structured, nuanced discourse that distinguishes evidence, implication, qualification and evaluation.",
    scaffolding: "Focus on noticing, precision, register and self-editing; avoid over-scaffolding or simplifying the intellectual task.",
    complexity: "Complex syntax, cohesive reference, subtle modality, pragmatic nuance and precise lexical choices.",
    stretch: "Require synthesis, adaptation to audience and careful interpretation of ambiguity while accepting defensible alternative readings.",
    listeningReviewWords: 240,
    responseReviewWords: 120
  },
  C2: {
    learnerAssumption: "Can understand virtually all forms of language and express fine shades of meaning with precision.",
    listening: "Dense, nuanced speech with idiom, humor, irony, rhetorical shifts and culturally situated implications; interpretation must be evidence-based.",
    interaction: "Lead and redirect complex discussions, respond spontaneously to subtle cues and control rhetorical and interpersonal effect.",
    production: "Precise, flexible, idiomatic discourse with fine control of register, emphasis, understatement and rhetorical structure.",
    scaffolding: "Use selective prompts only to focus attention; learner independently chooses language, register and rhetorical approach.",
    complexity: "Subtle semantic distinctions, idiomatic collocations, rhetorical choices, register shifts and complex discourse management.",
    stretch: "Test precision, interpretive justification and audience effect—not obscure trivia, arbitrary rare vocabulary or accent guessing.",
    listeningReviewWords: 300,
    responseReviewWords: 160
  }
};

const UNIT_PROFILES: Record<string, UnitProfile> = {
  "A1.01": { focus: "first interactions and personal information", communicativeOutcome: "greet someone, exchange a small amount of personal information and close a brief interaction", boundary: "Sequence names, origin, age and formality separately. Do not bundle all personal-information structures into the first lesson." },
  "A1.02": { focus: "everyday needs, places and simple requests", communicativeOutcome: "ask for one familiar item or place, express one immediate need and understand one short response", boundary: "Teach requests and locations in small steps. Introduce hay and estar separately before contrasting them; avoid multi-step directions." },
  "A1.03": { focus: "food, cafés and simple choices", communicativeOutcome: "order one familiar item, make a simple choice and answer one predictable follow-up", boundary: "Teach menu vocabulary before use. Do not assume gustar, object pronouns or conditional politeness unless explicitly taught." },
  "A1.04": { focus: "daily life, time and familiar routines", communicativeOutcome: "understand and describe a few familiar routine activities and simple times", boundary: "Limit new verbs and time expressions. Do not require full reflexive paradigms or long routine monologues." },
  "A2.01": { focus: "making plans and adjusting them naturally", communicativeOutcome: "suggest a familiar plan, respond to a conflict, propose an alternative and confirm it", boundary: "Keep the exchange familiar and connected; do not demand elaborate explanations, multiple tense contrasts or B1-level negotiation." },
  "A2.02": { focus: "appointments, services and changing arrangements", communicativeOutcome: "make or change an appointment, explain a simple conflict and confirm details", boundary: "Teach date/time language and the relevant request forms first. Limit the number of constraints and alternatives." },
  "A2.03": { focus: "shopping, returns and everyday decisions", communicativeOutcome: "describe a familiar product or simple issue, compare two options and request a practical solution", boundary: "Use familiar product vocabulary and one comparison focus. Do not require a complex complaint or legal/consumer argument." },
  "A2.04": { focus: "personal experiences and recent events", communicativeOutcome: "understand and recount a short recent event with a simple reaction", boundary: "Teach the relevant past forms and sequence markers before assessment. Avoid demanding nuanced narrative aspect contrasts." },
  "B1.01": { focus: "explaining a problem and reaching a solution", communicativeOutcome: "explain a familiar problem, clarify a misunderstanding and agree on a practical next step", boundary: "Require connected explanation and repair, but keep the context familiar and the solution concrete." },
  "B1.02": { focus: "narrating experiences and explaining plans", communicativeOutcome: "tell a connected personal account and relate it to a future plan with reasons", boundary: "Assess meaningful time relationships and sequence, not exhaustive tense paradigms or literary narration." },
  "B1.03": { focus: "travel changes and practical problem-solving", communicativeOutcome: "explain a disruption, ask for clarification and negotiate a workable alternative", boundary: "Use realistic constraints and natural repair strategies; do not turn the task into a technical specialist briefing." },
  "B1.04": { focus: "stories, opinions and social connection", communicativeOutcome: "tell a relevant story, explain why it mattered and respond to another viewpoint", boundary: "Require a clear point and supporting reason; avoid abstract debate or subtle subtext as a hidden prerequisite." },
  "B2.01": { focus: "negotiating options and managing disagreement", communicativeOutcome: "compare options, qualify a position, respond to objections and propose a compromise", boundary: "Assess nuance and interactional flexibility, not a single memorized diplomatic phrase." },
  "B2.02": { focus: "explaining complex situations and defending a position", communicativeOutcome: "present a supported argument, attribute viewpoints and respond to a counterpoint", boundary: "Claims and evidence must be distinguishable; do not reward verbosity without coherent reasoning." },
  "B2.03": { focus: "resolving disputes and negotiating outcomes", communicativeOutcome: "identify priorities, acknowledge objections and negotiate a defensible outcome", boundary: "Include competing constraints and meaningful compromise; avoid contrived conflict or specialist knowledge." },
  "B2.04": { focus: "culture, media and changing perspectives", communicativeOutcome: "analyze a familiar cultural or media issue and defend a qualified view", boundary: "Provide enough context for the task; evaluate argument quality separately from agreement with a viewpoint." },
  "C1.01": { focus: "nuanced social conversations and relationships", communicativeOutcome: "interpret indirect meaning, clarify ambiguity and disagree tactfully", boundary: "Accept multiple plausible interpretations when supported by contextual or linguistic evidence." },
  "C1.02": { focus: "synthesizing information and communicating implications", communicativeOutcome: "synthesize multiple viewpoints and explain implications while separating evidence from interpretation", boundary: "Use coherent source material and assess synthesis accuracy, not memory for incidental details." },
  "C1.03": { focus: "subtext, relationships and social dynamics", communicativeOutcome: "interpret interpersonal stance and navigate a sensitive exchange with deliberate register control", boundary: "Do not treat cultural stereotypes as facts; interpretations must be grounded in cues and context." },
  "C1.04": { focus: "synthesizing perspectives on culture and society", communicativeOutcome: "compare competing perspectives, evaluate implications and present a qualified synthesis", boundary: "Require balanced synthesis and clear attribution; distinguish fact, inference and opinion." },
  "C2.01": { focus: "controlling nuance, idiom and rhetorical effect", communicativeOutcome: "interpret and produce idiomatic language with precise control of tone and rhetorical effect", boundary: "Do not use obscure idioms as trivia; evaluate appropriateness, meaning and audience effect in context." },
  "C2.02": { focus: "leading complex discussions and persuading precisely", communicativeOutcome: "lead a complex discussion, synthesize positions and guide it toward a clear outcome", boundary: "Assess responsiveness and discussion leadership, not dominance or speaking time." },
  "C2.03": { focus: "humor, irony and fine shades of meaning", communicativeOutcome: "interpret humor, irony and indirect criticism and respond with context-appropriate tone", boundary: "Allow culturally plausible alternate interpretations; never grade humor by whether the evaluator personally finds it funny." },
  "C2.04": { focus: "leading complex social and cultural discussions", communicativeOutcome: "synthesize competing views, redirect discussion productively and preserve nuance", boundary: "Use rich but fair context; avoid rewarding obscure cultural knowledge unrelated to language ability." }
};

export function getCEFRScope(level: string, curriculumUnit: any, learningObjective: any, phase7=false) {
  const unitCode = String(curriculumUnit?.code || String(learningObjective?.id || "").match(/^([A-C][12]\.\d{2})/)?.[1] || "");
  const expandedUnit = PHASE2_UNITS[unitCode];
  if (!LEVEL_PROFILES[level as CEFRLevel] || !(UNIT_PROFILES[unitCode] || expandedUnit)) return null;
  const profile = LEVEL_PROFILES[level as CEFRLevel];
  const unit = UNIT_PROFILES[unitCode] || expandedUnit;
  const unitParts = unitCode.match(/^([A-C][12])\.(\d{2})$/);
  const expectedObjectivePrefix = unitParts ? `${unitParts[1]}-U${Number(unitParts[2]).toString().padStart(2, "0")}-OBJ` : "";
  const objectiveId = String(learningObjective?.id || "");
  const foundation=phase7?PHASE7_FOUNDATION[unitCode]:null;
  const curatedObjective = expandedUnit?.objectives[objectiveId] || foundation?.[objectiveId];
  const assignmentValid = unitCode.slice(0, 2) === level &&
    (expandedUnit||foundation ? Boolean(curatedObjective) : (!objectiveId || objectiveId.startsWith(expectedObjectivePrefix)));
  return {
    level,
    unitCode,
    assignmentValid,
    phase7Quality: phase7,
    learnerAssumption: profile.learnerAssumption,
    listening: profile.listening,
    interaction: profile.interaction,
    production: profile.production,
    scaffolding: profile.scaffolding,
    complexity: profile.complexity,
    stretch: profile.stretch,
    listeningReviewWords: profile.listeningReviewWords,
    responseReviewWords: profile.responseReviewWords,
    unitFocus: unit.focus,
    communicativeOutcome: unit.communicativeOutcome,
    boundary: unit.boundary,
    objectiveId: learningObjective?.id || null,
    objectiveType: curatedObjective?.type || learningObjective?.type || null,
    objective: curatedObjective?.objective || learningObjective?.objective || null,
    evidence: curatedObjective?.evidence || learningObjective?.evidence || null,
    ...(expandedUnit ? { unitLanguage: expandedUnit.unitLanguage, curriculumPhase: 2, instructionalRule: "The curated objective and evidence above are authoritative. Unit language is a reference for the full unit, not a list to test all at once. Teach one principal new language target needed by this objective; recycle relevant familiar language and preteach any essential unfamiliar vocabulary. Listening objectives need a check that measures the stated listening evidence; lexis objectives require meaning and retrieval of the target expression; grammar objectives need a real transformation of the target structure; production, pragmatics and interaction objectives need evidence in the final conversation. Assess only the assigned action at its stated level; do not require all six objectives in one lesson." } : {})
  };
}

function wordCount(value: unknown): number {
  return typeof value === "string" ? value.trim().split(/\s+/).filter(Boolean).length : 0;
}

export function validateCEFRScope(lesson: any, scope: ReturnType<typeof getCEFRScope>): string[] {
  if (!scope) return [];
  const errors: string[] = [];
  const listeningWords = wordCount(lesson?.blindListening?.promptEs);
  const responseWords = wordCount(lesson?.opiScenario?.targetEs);
  // These are severe-overrun guardrails, not standalone CEFR classifiers.
  if (listeningWords > scope.listeningReviewWords * 2) {
    errors.push(`${scope.level} listening passage is a severe length overrun (${listeningWords} words; review threshold ${scope.listeningReviewWords}).`);
  }
  if (responseWords > scope.responseReviewWords * 2) {
    errors.push(`${scope.level} independent response is a severe length overrun (${responseWords} words; review threshold ${scope.responseReviewWords}).`);
  }
  if (!scope.assignmentValid) {
    errors.push("The selected CEFR level, curriculum unit and learning objective identifiers do not match.");
  }
  if (lesson?.level && lesson.level !== scope.level) {
    errors.push(`Lesson level ${lesson.level} does not match assigned curriculum level ${scope.level}.`);
  }
  if (scope.phase7Quality && scope.objectiveType === "grammar" && ["B1","B2","C1","C2"].includes(scope.level)) {
    const patterns = [lesson?.patternDrill, lesson?.patternPractice];
    if (!patterns.some(p => p && ["transform","register_shift","error_correction"].includes(p.activityType)
      && typeof p.baseEs === "string" && p.baseEs.trim() && !/_{2,}/.test(p.baseEs)
      && typeof p.correct === "string" && p.correct.trim()
      && p.baseEs.trim().toLowerCase() !== String(p.correct || "").trim().toLowerCase()
      && typeof p.cueEn === "string" && p.cueEn.trim())) {
      errors.push(scope.level + " grammar requires a modeled transformation, register shift or meaningful correction, not only completion exercises.");
    }
  }
  return errors;
}


export function getProgressionBand(level: string, curriculumUnit: any, objective: any) {
  const id = String(objective?.id || "");
  const code = String(curriculumUnit?.code || "");
  const match = id.match(/^([A-C][12])-U(\d{2})-OBJ(\d+)$/);
  const unitMatch = code.match(/^([A-C][12])\.(\d{2})$/);
  const unit = match?.[1]===level ? Number(match[2]) : unitMatch?.[1]===level ? Number(unitMatch[2]) : 1;
  const step = match?.[1]===level ? Number(match[3]) : 1;
  if (level === "A1") return unit===1
    ? { band:"foundation", listeningWords:30, shadowWords:9, responseWords:12, guidance:"One familiar name, place, number or greeting. Present-tense chunks only. One explicit detail; one short question or response. If the Objective is the A1.01 pilot, obey its narrower micro-scope." }
    : { band:"foundation_to_A2", listeningWords:40, shadowWords:12, responseWords:12, guidance:"Build toward A2 using familiar present-tense needs, time and routine. Teach one new form. Join two familiar short ideas with y or a simple time expression only if the assigned objective calls for it. Do not introduce past narration as a hidden prerequisite." };
  if (level === "A2") return unit===1 && step<=2
    ? { band:"A2_entry_bridge", listeningWords:40, shadowWords:13, responseWords:16, guidance:"Bridge from A1: use familiar activities, days, times, ir/querer/poder and a single plan frame. Teach the time-check phrase before use. 2-3 short turns; ask one main question, not a chain of questions. Reuse the same frame with a different time or activity. Only introduce a new form if the objective needs it. No specialized words or unexplained past tense." }
    : { band:"A2_developing", listeningWords:52, shadowWords:16, responseWords:16, guidance:"Use familiar routine exchanges; add one reason, alternative or recent event only when the assigned objective requires it. Introduce essential words before the learner must produce them; one new grammar target, common connectors. No spontaneous multi-clause argument." };
  if(level==="B1") return unit===1 && step<=2
    ? { band:"B1_entry_bridge", listeningWords:62, shadowWords:20, responseWords:20, guidance:"Bridge from A2 through simple connected explanations: a familiar everyday problem, one cause, one practical next step. Use common words and previously taught tense forms. Prioritize a single connector like porque; avoid technical vocabulary or demanding a debate. Invite a natural follow-up only if the objective is not complete." }
    : { band:"B1_developing", listeningWords:78, shadowWords:24, responseWords:20, guidance:"Build connected narration and explanations with one or two familiar time frames, reasons and clarification when needed. New vocabulary must support the concrete goal; do not increase difficulty by simply adding rare words or extra tasks." };
  if (level === "B2") return unit===1 && step<=2
    ? {band:"B2_entry_bridge",listeningWords:105,shadowWords:18,responseWords:24,guidance:"Bridge from B1: compare familiar viewpoints and negotiate one concrete compromise. Add one explicit condition or concession; do not stack unfamiliar arguments. Focused models are not full proficiency tests."}
    : {band:"B2_developing",listeningWords:135,shadowWords:18,responseWords:24,guidance:"Connected discussion of concrete and abstract subjects. Elicit a concession, qualification or response to an objection. Use a supported example before independent interaction; no arbitrary jargon."};
  if (level === "C1") return unit===1 && step<=2
    ? {band:"C1_entry_bridge",listeningWords:145,shadowWords:20,responseWords:28,guidance:"Bridge from B2 by adding implied meaning, register or one subtle distinction to a familiar situation. Require contextual support, not obscure vocabulary."}
    : {band:"C1_developing",listeningWords:180,shadowWords:20,responseWords:28,guidance:"Use nuanced discourse, interpretation, reformulation, precise register and coherent qualification. Focused model length is a guardrail only; extended independent tasks are separate."};
  if (level === "C2") return unit===1 && step<=2
    ? {band:"C2_entry_bridge",listeningWords:185,shadowWords:22,responseWords:32,guidance:"Bridge from C1 through competing interpretations, rhetorical nuance and precise reformulation with evidence. Do not confuse rare words or length with proficiency."}
    : {band:"C2_developing",listeningWords:220,shadowWords:22,responseWords:32,guidance:"Train pragmatic precision, synthesis, nuanced interpretation and audience adaptation. Require meaningful contextual decisions rather than a scripted idiom; independent proficiency requires separate extended evidence."};
  return null;
}
export function validateProgressionBand(lesson:any, band: ReturnType<typeof getProgressionBand>):string[] {
  if(!band)return [];
  const problems:string[]=[];
  const fields:[string,unknown,number][]=[
    ["listening",lesson?.blindListening?.promptEs,band.listeningWords],
    ["pronunciation model",lesson?.chunkDrill?.shadowEs,band.shadowWords],
    ["independent speaking model",lesson?.opiScenario?.targetEs,band.responseWords]
  ];
  for(const [name,value,limit] of fields){
    const count=typeof value==="string"?(value.match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu)||[]).length:0;
    if(count>limit)problems.push(band.band+" "+name+" has "+count+" words; limit "+limit+". Simplify without removing the required communicative content.");
  }
  return problems;
}
