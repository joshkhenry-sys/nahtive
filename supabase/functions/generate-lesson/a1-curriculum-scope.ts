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
  return A1_OBJECTIVE_SCOPES[String(learningObjective.id)] || null;
}

export function validateA1Scope(lesson: any, scope: A1Scope | null): string[] {
  if (!scope) return [];
  const errors: string[] = [];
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

