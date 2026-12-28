import { PHASE7_FOUNDATION } from "./phase7-foundation.ts";
import { PHASE2_UNITS } from "./phase2-curriculum.ts";
type A1Scope = {
  code: string;
  title: string;
  objective: string;
  newLanguage: string[];
  reviewLanguage: string[];
  grammarScope: string[];
  mustNotRequire: string[];
  listeningLimit: string;
  speakingLimit: string;
  prohibitedPatterns: RegExp[];
  objectiveType?: string;
};

// These scopes deliberately narrow the broad database objectives into teachable
// beginner lessons. Expand only after the A1 pilot is reviewed with true beginners.
const A1_OBJECTIVE_SCOPES: Record<string, A1Scope> = {
  "A1-U01-OBJ1": {
    code: "A1.01.01",
    title: "Recognize and exchange names",
    objective: "Understand and complete a very short first greeting/name exchange.",
    newLanguage: ["hola", "me llamo…", "¿Cómo te llamas?", "gracias", "adiós"],
    reviewLanguage: [],
    grammarScope: ["Teach me llamo… as one complete useful expression.", "Recognize ¿Cómo te llamas? as a memorized question; no grammar terminology."],
    mustNotRequire: ["origin or nationality", "age or numbers", "gustar or preferences", "full verb conjugations", "more than one new question pattern"],
    listeningLimit: "One speaker or a two-person exchange of no more than two short turns; test one name only; no inference.",
    speakingLimit: "One short phrase or simple question; learner gives their own name and asks one person's name.",
    prohibitedPatterns: [/\bsoy\s+de\b/i, /\bde\s+d[oó]nde\b/i, /\b(?:tengo|tienes)\b/i, /\b(?:cu[aá]ntos|a[nñ]os)\b/i, /\b(?:me|te)\s+gusta\b/i, /\bgustar\b/i]
  },
  "A1-U01-OBJ2": {
    code: "A1.01.02",
    title: "Say where you are from",
    objective: "Ask where one person is from and say where you are from using a familiar place.",
    newLanguage: ["¿De dónde eres?", "soy de…", "¿Y tú?"],
    reviewLanguage: ["hola", "me llamo…", "¿Cómo te llamas?"],
    grammarScope: ["Use soy de + place as one complete pattern.", "Do not require a full ser conjugation table."],
    mustNotRequire: ["age or tener for age", "gustar or preferences", "nationality adjective agreement", "past or future tenses"],
    listeningLimit: "At most two speakers and two short turns; one clearly stated place of origin; no inference.",
    speakingLimit: "One or two short phrases giving a familiar city or country; ask or answer the origin question.",
    prohibitedPatterns: [/\b(?:tengo|tienes)\b/i, /\b(?:cu[aá]ntos|a[nñ]os)\b/i, /\b(?:me|te)\s+gusta\b/i, /\bgustar\b/i]
  },
  "A1-U01-OBJ3": {
    code: "A1.01.03",
    title: "Give your age",
    objective: "Understand and give an age using tengo … años with numbers taught in the lesson.",
    newLanguage: ["¿Cuántos años tienes?", "tengo … años"],
    reviewLanguage: ["me llamo…", "soy de…"],
    grammarScope: ["Teach tengo … años as a complete expression.", "Briefly explain that Spanish uses tener for age; do not require a conjugation table."],
    mustNotRequire: ["all forms of tener", "large untaught number ranges", "gustar or preferences", "past-tense narration"],
    listeningLimit: "At most two speakers and two short turns; one explicitly stated age; numbers required for the task must be taught.",
    speakingLimit: "One short sentence using a number provided or taught in the lesson.",
    prohibitedPatterns: [/\b(?:me|te)\s+gusta\b/i, /\bgustar\b/i]
  },
  "A1-U01-OBJ4": {
    code: "A1.01.PRG",
    title: "Choose a suitable greeting and closing",
    objective: "Choose a simple greeting and closing that fit a first interaction.",
    newLanguage: ["hola", "buenos días", "buenas tardes", "gracias", "adiós", "hasta luego"],
    reviewLanguage: [],
    grammarScope: ["No new grammar; focus on when a greeting or closing is appropriate."],
    mustNotRequire: ["formal/informal pronoun conjugation", "origin, age or preferences", "grammar analysis"],
    listeningLimit: "One short greeting/closing exchange; test the social situation, not implied personal details.",
    speakingLimit: "Choose and say one suitable greeting or closing.",
    prohibitedPatterns: [/\bsoy\s+de\b/i, /\bde\s+d[oó]nde\b/i, /\b(?:tengo|tienes)\b/i, /\b(?:cu[aá]ntos|a[nñ]os)\b/i, /\b(?:me|te)\s+gusta\b/i, /\bgustar\b/i]
  }
};

export function getA1Scope(level: string, learningObjective: any): A1Scope | null {
  if (level !== "A1" || !learningObjective?.id) return null;
  const id = String(learningObjective.id);
  const match = id.match(/^A1-U(\d{2})-OBJ(\d+)$/);
  if (!match) return null;
  const unitCode = "A1." + match[1];
  const expanded = PHASE2_UNITS[unitCode];
  const canonical = PHASE7_FOUNDATION[unitCode]?.[id] || expanded?.objectives[id];
  const pilot = A1_OBJECTIVE_SCOPES[id];
  if (!canonical) return null;
  if (pilot) return { ...pilot, objectiveType: canonical.type,
    grammarScope: [...pilot.grammarScope, ...(canonical.type === "grammar" ? ["Show a complete worked example; then change one familiar value in a second exercise."] : [])],
    reviewLanguage: [...pilot.reviewLanguage, "Optional fixed repair phrases: No entiendo; ¿Puedes repetir?; Más despacio, por favor. Teach meaning without requiring them to pass."] };
  const early: Record<string, { language: string; boundary: string }> = {
    "A1.02": { language: "quiero, necesito, hay, está, aquí/allí, familiar items and places, courtesy", boundary: "One immediate need or location. Teach existence and location separately before contrasting; no multi-step directions." },
    "A1.03": { language: "un/una + familiar food/drink, quiero, por favor, gracias, pequeño/grande", boundary: "One order or preference; one predictable follow-up. No unexplained menu terms or conditional paradigms." },
    "A1.04": { language: "common first-person routine verbs, a la una/a las + taught times, ¿A qué hora?", boundary: "Teach clock numbers as small usable sets. One or two present-tense activities, not a conjugation table or past narration." }
  };
  const reference = early[unitCode];
  return {
    code: unitCode + "." + match[2].padStart(2,"0"),
    title: canonical.objective,
    objective: canonical.objective,
    objectiveType: canonical.type,
    newLanguage: [expanded?.unitLanguage || reference?.language || canonical.objective, "Only the small subset required for this objective; preteach essential new words."],
    reviewLanguage: ["Previously taught everyday phrases and a familiar example; repair phrases are optional support."],
    grammarScope: [canonical.evidence, "One principal pattern. Model it first, then change ONE meaningful feature (person, object, time, location or intent)."],
    mustNotRequire: [expanded?.boundary || reference?.boundary || "One familiar purpose.", "untaught vocabulary, extended speech, unrestricted conjugations, past/future narratives or unrelated follow-ups"],
    listeningLimit: "Short clear concrete source; explicitly stated detail, no hidden inference. Repetition and slower replay allowed.",
    speakingLimit: "One short answer or at most two familiar turns when the objective explicitly calls for interaction. Accept personal details and equivalent expressions.",
    prohibitedPatterns: []
  };
}

export function validateA1Scope(lesson: any, scope: A1Scope | null): string[] {
  if (!scope) return [];
  const errors: string[] = [];
  if (scope.objectiveType === "grammar") {
    const controlled = [lesson?.patternDrill, lesson?.patternPractice];
    if (!controlled.some(p => p && ["transform","error_correction"].includes(p.activityType)
      && typeof p.baseEs === "string" && !/_{2,}/.test(p.baseEs)
      && p.baseEs.trim().toLowerCase() !== String(p.correct || "").trim().toLowerCase()
      && typeof p.cueEn === "string" && p.cueEn.trim())) {
      errors.push("A1 grammar requires a complete worked example and a meaningful, single-change transformation or correction, not two fill-in-the-blank exercises.");
    }
  }
  const spanishFields = [
    lesson?.blindListening?.promptEs, lesson?.chunkDrill?.chunkEs,
    lesson?.chunkDrill?.shadowEs, lesson?.patternDrill?.baseEs,
    lesson?.patternDrill?.correct, ...(lesson?.patternDrill?.options || []),
    lesson?.reading?.passageEs, lesson?.patternPractice?.baseEs, lesson?.patternPractice?.correct,
    ...(Array.isArray(lesson?.patternPractice?.options)?lesson.patternPractice.options:[]),
    ...(Array.isArray(lesson?.patternPractice?.acceptedResponses)?lesson.patternPractice.acceptedResponses:[]),
    ...(Array.isArray(lesson?.patternDrill?.acceptedResponses)?lesson.patternDrill.acceptedResponses:[]),
    ...(Array.isArray(lesson?.assemble?.acceptedResponses)?lesson.assemble.acceptedResponses:[]),
    lesson?.assemble?.targetEs, ...(lesson?.assemble?.tiles || []),
    lesson?.opiScenario?.targetEs, ...(lesson?.opiScenario?.acceptedResponses || [])
  ].filter((value) => typeof value === "string");
  for (const pattern of scope.prohibitedPatterns) {
    if (spanishFields.some((value: string) => pattern.test(value))) {
      errors.push("A1 scope " + scope.code + " includes language outside its taught sequence (" + pattern.source + ")");
    }
  }
  const targetWords = String(lesson?.opiScenario?.targetEs || "").trim().split(/\s+/).filter(Boolean);
  if (scope.code === "A1.01.01" && targetWords.length > 7) {
    errors.push("A1.01.01 independent response must remain a single short name phrase or question");
  }
  if (scope.code === "A1.01.PRG" && targetWords.length > 10) {
    errors.push("A1 greeting/closing performance must remain brief");
  }
  return errors;
}

