import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

const allowedLevels = ["A1", "A2", "B1", "B2", "C1", "C2"];

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function isString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function validateLesson(lesson: any, level: string) {
  const requiredStrings = [
    lesson?.title,
    lesson?.summary,
    lesson?.blindListening?.promptEs,
    lesson?.blindListening?.contextEn,
    lesson?.blindListening?.questionEn,
    lesson?.blindListening?.correct,
    lesson?.blindListening?.explanation,
    lesson?.chunkDrill?.chunkEs,
    lesson?.chunkDrill?.meaningEn,
    lesson?.chunkDrill?.shadowEs,
    lesson?.chunkDrill?.shadowEn,
    lesson?.patternDrill?.grammarNote,
    lesson?.patternDrill?.promptEn,
    lesson?.patternDrill?.baseEs,
    lesson?.patternDrill?.cueEn,
    lesson?.patternDrill?.correct,
    lesson?.patternDrill?.explanation,
    lesson?.assemble?.promptEn,
    lesson?.assemble?.targetEs,
    lesson?.opiScenario?.situationEn,
    lesson?.opiScenario?.targetEs,
    lesson?.opiScenario?.hintEn,
  ];
  if (!requiredStrings.every(isString)) return false;
  if (lesson.level !== level) return false;
  if (!Array.isArray(lesson.blindListening.options) || lesson.blindListening.options.length !== 3) return false;
  if (!Array.isArray(lesson.chunkDrill.vocabulary) || lesson.chunkDrill.vocabulary.length < 2 || lesson.chunkDrill.vocabulary.length > 5) return false;
  if (!lesson.chunkDrill.vocabulary.every((item: any) => isString(item?.es) && isString(item?.en) && isString(item?.usage))) return false;
  if (!Array.isArray(lesson.opiScenario.acceptedResponses) || lesson.opiScenario.acceptedResponses.length < 1 || lesson.opiScenario.acceptedResponses.length > 3) return false;
  if (!lesson.opiScenario.acceptedResponses.every((item: any) => isString(item) && item.length <= 260)) return false;
  if (!Array.isArray(lesson.patternDrill.options) || lesson.patternDrill.options.length < 2) return false;
  if (!Array.isArray(lesson.assemble.tiles) || lesson.assemble.tiles.length < 4) return false;
  if (!lesson.blindListening.options.includes(lesson.blindListening.correct)) return false;
  if (!lesson.patternDrill.options.includes(lesson.patternDrill.correct)) return false;
  if (lesson.assemble.tiles.join(" ").toLowerCase().includes(lesson.assemble.targetEs.toLowerCase())) return false;

  const serialized = JSON.stringify(lesson).toLowerCase();
  const disallowed = [
    "operational", "intelligence contact", "surveillance", "checkpoint", "border crossing",
    "target acquisition", "hostile", "tactical", "covert", "mission briefing", "chain of custody",
    "flanks", "exposure at the border", "field contact", "activar la segunda fase",
    "control en la carretera", "proteger la fuente", "expediente"
  ];
  if (disallowed.some(term => serialized.includes(term))) return false;

  const phrases = [
    lesson.blindListening.promptEs,
    lesson.chunkDrill.chunkEs,
    lesson.chunkDrill.shadowEs,
    lesson.patternDrill.baseEs,
    lesson.assemble.targetEs,
    lesson.opiScenario.targetEs
  ];
  if (phrases.some((phrase: string) => phrase.length > 260)) return false;

  // The independent speaking model must be a real Spanish response at the requested level.
  const targetWords = lesson.opiScenario.targetEs.trim().split(/\s+/).filter(Boolean);
  const wordBands: Record<string, [number, number]> = {
    A1: [4, 14], A2: [6, 18], B1: [9, 24],
    B2: [11, 30], C1: [13, 36], C2: [15, 42]
  };
  const [minWords, maxWords] = wordBands[level];
  if (targetWords.length < minWords || targetWords.length > maxWords) return false;
  if (!/[áéíóúñ¿¡]/i.test(lesson.opiScenario.targetEs) &&
      !/\b(el|la|los|las|un|una|que|por|para|con|mañana|hoy|puedo|podría|quiero|necesito|tengo|estoy|está|me|te|se)\b/i.test(lesson.opiScenario.targetEs)) return false;
  return true;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);

  const auth = req.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) return jsonResponse({ error: "Sign in with Google to generate lessons." }, 401);

  // Supabase verifies the JWT signature before the function runs (verify_jwt=true).
  // Also require a real authenticated user rather than accepting the public anon key.
  try {
    const token = auth.slice(7).trim();
    const payloadPart = token.split(".")[1];
    if (!payloadPart) throw new Error("Missing JWT payload");
    const normalized = payloadPart.replace(/-/g, "+").replace(/_/g, "/");
    const claims = JSON.parse(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=")));
    if (claims.role !== "authenticated" || !claims.sub) {
      return jsonResponse({ error: "Sign in with Google before generating lessons." }, 401);
    }
  } catch {
    return jsonResponse({ error: "Your sign-in session is invalid. Sign in again and retry." }, 401);
  }

  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) {
    return jsonResponse({
      error: "Lesson generation is coded but not activated yet. Add GEMINI_API_KEY to Supabase Edge Function Secrets."
    }, 503);
  }

  let input: any;
  try {
    input = await req.json();
  } catch {
    return jsonResponse({ error: "Request body must be valid JSON." }, 400);
  }

  const level = String(input?.level || "A2").toUpperCase();
  if (!allowedLevels.includes(level)) return jsonResponse({ error: "Choose a valid CEFR level." }, 400);

  const recentLessons = Array.isArray(input?.recentLessons)
    ? input.recentLessons.slice(0, 12).map((lesson: any) => ({
        title: String(lesson?.title || "").slice(0, 100),
        listening: String(lesson?.listening || "").slice(0, 240),
        corePhrase: String(lesson?.corePhrase || "").slice(0, 120),
        scenario: String(lesson?.scenario || "").slice(0, 180),
        objective: String(lesson?.objective || "").slice(0, 300)
      }))
    : [];
  const focus = typeof input?.learnerFocus === "string"
    ? input.learnerFocus.slice(0, 500)
    : "Everyday communication and natural conversational Spanish.";
  const safeField = (value: unknown, max = 500) =>
    typeof value === "string" ? value.replace(/[<>]/g, "").trim().slice(0, max) : "";
  const curriculumUnit = input?.curriculumUnit && typeof input.curriculumUnit === "object" ? {
    id: safeField(input.curriculumUnit.id, 80), code: safeField(input.curriculumUnit.code, 40),
    title: safeField(input.curriculumUnit.title, 160), domain: safeField(input.curriculumUnit.domain, 100),
    outcome: safeField(input.curriculumUnit.outcome, 500), variety: safeField(input.curriculumUnit.variety, 300)
  } : null;
  const learningObjective = input?.learningObjective && typeof input.learningObjective === "object" ? {
    id: safeField(input.learningObjective.id, 100), type: safeField(input.learningObjective.type, 40),
    objective: safeField(input.learningObjective.objective, 400), evidence: safeField(input.learningObjective.evidence, 400),
    masteryThreshold: Math.max(0, Math.min(100, Number(input.learningObjective.masteryThreshold) || 80))
  } : null;
  const reviewMode = Boolean(input?.reviewMode);

  const model = "gemini-3.5-flash-lite";
  const schema = {
    type: "OBJECT",
    properties: {
      title: { type: "STRING" },
      summary: { type: "STRING" },
      level: { type: "STRING" },
      blindListening: {
        type: "OBJECT",
        properties: {
          promptEs: { type: "STRING" },
          elisionNote: { type: "STRING" },
          contextEn: { type: "STRING" },
          questionEn: { type: "STRING" },
          options: { type: "ARRAY", items: { type: "STRING" } },
          correct: { type: "STRING" },
          explanation: { type: "STRING" }
        },
        required: ["promptEs", "elisionNote", "contextEn", "questionEn", "options", "correct", "explanation"]
      },
      chunkDrill: {
        type: "OBJECT",
        properties: {
          chunkEs: { type: "STRING" },
          meaningEn: { type: "STRING" },
          shadowEs: { type: "STRING" },
          shadowEn: { type: "STRING" },
          vocabulary: { type: "ARRAY", items: { type: "OBJECT", properties: {
            es: { type: "STRING" }, en: { type: "STRING" }, usage: { type: "STRING" }
          }, required: ["es", "en", "usage"] } }
        },
        required: ["chunkEs", "meaningEn", "shadowEs", "shadowEn", "vocabulary"]
      },
      patternDrill: {
        type: "OBJECT",
        properties: {
          promptEn: { type: "STRING" },
          baseEs: { type: "STRING" },
          cueEn: { type: "STRING" },
          options: { type: "ARRAY", items: { type: "STRING" } },
          correct: { type: "STRING" },
          explanation: { type: "STRING" },
          grammarNote: { type: "STRING" }
        },
        required: ["promptEn", "baseEs", "cueEn", "options", "correct", "explanation", "grammarNote"]
      },
      assemble: {
        type: "OBJECT",
        properties: {
          promptEn: { type: "STRING" },
          targetEs: { type: "STRING" },
          tiles: { type: "ARRAY", items: { type: "STRING" } }
        },
        required: ["promptEn", "targetEs", "tiles"]
      },
      opiScenario: {
        type: "OBJECT",
        properties: {
          situationEn: { type: "STRING" },
          targetEs: { type: "STRING" },
          hintEn: { type: "STRING" },
          acceptedResponses: { type: "ARRAY", items: { type: "STRING" } }
        },
        required: ["situationEn", "targetEs", "hintEn", "acceptedResponses"]
      }
    },
    required: ["title", "summary", "level", "blindListening", "chunkDrill", "patternDrill", "assemble", "opiScenario"]
  };

  const prompt = `
Create ONE original ${level} Spanish lesson for Ñahtive.

IDENTITY AND METHOD
- Ñahtive is a self-guided language-training application. There is NO instructor persona, teacher character, chatbot conversation, or role-play as a virtual teacher.
- Use the rigor and sequencing associated with intensive government/defense language programs: authentic listening, noticing, explicit language analysis, substitution/transformation drills, rapid retrieval, guided real-world interaction, and an independent performance check.
- Borrow the training methodology only. Do NOT create military, intelligence, policing, tactical, surveillance, combat, border, checkpoint, covert, or operational subject matter.
- The curriculum is delivered by the application. Supabase is for learner progress tracking, not lesson authorship.

LANGUAGE QUALITY — NON-NEGOTIABLE
- Teach contemporary, spoken Latin American Spanish that real people commonly use in the stated situation.
- Prefer short, high-frequency, natural turns over formal, stiff, translated, literary, or artificially elaborate sentences.
- Default to broadly understandable Latin American phrasing. If a phrase is regional, label the region and do not present it as universal.
- Clearly distinguish casual, neutral, and polite register. Teach the relationship and context in which a phrase fits.
- Use natural discourse markers and everyday turn-taking when appropriate (e.g. pues, bueno, o sea, a ver, claro, ya, igual, depende), but do not stuff them in mechanically.
- Do not force a target grammar structure into unnatural dialogue. The communication goal comes first; grammar supports it.
- Never manufacture a phrase to demonstrate a grammar rule. If a structure is uncommon in the scenario, select a better scenario.
- Avoid textbook/formal constructions such as “¿Cuál es tu opinión al respecto?”, “Deseo cambiar la fecha”, “¿Sería posible que nos reuniéramos?” unless the context genuinely requires that register.
- Every Spanish line must pass this test: would an ordinary native speaker naturally say this to this person in this exact situation?
- Keep the learner at ${level}; make the task appropriately challenging without using obscure vocabulary as a substitute for difficulty.
- Apply this CEFR calibration exactly; do not simply label an easy lesson with a higher level:
  * A1: concrete familiar needs; short present-tense clauses; common verbs; one-step requests; highly supported response.
  * A2: routine exchanges involving plans, appointments, shopping, travel or recent events; simple past/future and common connectors; linked but straightforward sentences.
  * B1: independent everyday problem-solving; explain reasons and consequences; narrate or clarify; combine clauses with porque, aunque, cuando, si; use past and future flexibly.
  * B2: handle less predictable situations; qualify opinions, negotiate alternatives, use conditionals and naturally motivated subjunctive; sustain a coherent multi-sentence response with register control.
  * C1: precise, flexible communication; subtle stance, implication, register shifts and cohesive discourse; nuanced syntax must serve the communicative goal.
  * C2: near-native precision in idiom, tone, implication and rhetorical control; nuanced but still plausible spoken language, never artificial complexity.
- The same single real-world communication objective must run through all five stages. Stage 1 listening, Stage 2 core phrase, Stage 3 grammar/pattern transformation, Stage 4 sentence assembly, and Stage 5 independent scenario must reinforce the SAME situation, useful language and level-appropriate structure. Do not make the stages five unrelated mini-lessons.
- Stage 2 must explicitly teach 2–5 useful words or short expressions with accurate English meanings and a brief usage note (register, collocation, or context). These must be useful in THIS lesson, not generic filler.
- Stage 3 must include a concise, accurate grammarNote explaining the actual form being practiced, when it is used, and one common learner error to avoid. Keep it level-appropriate and in clear English.
- Stage 5 MUST contain a complete, natural Spanish model response (not English, not a description, and never blank) that directly answers its English situation. The model answer must reuse or naturally adapt the core phrase taught in Stage 2 and the language pattern practiced in Stage 3; Stage 4 should rehearse a useful part of that response. Keep its length within the CEFR band: A1 4–14 words; A2 6–18; B1 9–24; B2 11–30; C1 13–36; C2 15–42.
- Stage 5 must also provide 1–3 genuinely different, natural acceptedResponses that complete the same communicative task. They must not be trivial punctuation or single-word edits of targetEs. These are examples, not exhaustive answers.
- Do not require the learner to guess the Spanish from an English-only scenario. Show the Spanish model response before the live speaking check, with a working listen button.
- Explain expressions in clear English. English explanations are allowed; Spanish content should sound natural.

PRACTICAL SUBJECT MATTER
Choose a genuinely different ordinary-life situation the learner may actually encounter. Rotate across varied contexts: talking with friends, making plans, ordering food, returning an item, booking or changing an appointment, dealing with a delivery, describing a problem with an apartment, asking for directions, explaining a misunderstanding, making small talk, discussing a movie or event, comparing options, handling a travel disruption, talking about work, or telling a short personal story.
CURRICULUM ALIGNMENT — SOURCE OF TRUTH
${curriculumUnit && learningObjective ? `Assigned unit: ${JSON.stringify(curriculumUnit)}
Assigned learning objective: ${JSON.stringify(learningObjective)}
Review mode: ${reviewMode ? "cumulative retrieval review" : "new objective practice"}` : "No structured curriculum assignment was supplied; use the selected CEFR level and ordinary-life communication."}
- When a curriculum unit and objective are supplied, they are authoritative. Build the entire lesson around that exact objective and its evidence of learning.
- Do not substitute a different topic or broaden the objective. Choose a concrete situation that lets the learner demonstrate the stated objective.
- Keep the unit's communicative outcome visible in the lesson design. Target grammar and vocabulary must serve the objective.
- Follow the stated Spanish variety guidance; label regional alternatives rather than presenting them as universal.
- In review mode, reactivate the skill in a meaningfully new situation. Do not repeat an old script or target phrase.
Recent lesson content to avoid repeating (titles, phrases, scenarios, and objectives): ${JSON.stringify(recentLessons)}.
Do not reuse the same communicative function, central phrase frame, listening line, scenario, or grammar transformation from recent lessons. Do not merely rename a previous topic.
Learner focus: ${focus}

LESSON SEQUENCE / OUTPUT
1. Blind listening: a short, natural spoken line or mini-exchange (1–3 sentences) with a realistic context and a comprehension question with exactly three options.
2. Spoken chunk: one useful high-frequency phrase frame, one natural complete example for shadowing, and 2–5 contextual vocabulary items with meanings and usage notes.
3. Pattern drill: a useful transformation using grammar that naturally belongs in this situation. Exactly one correct option, with plausible distractors, a concise explanation, and a short explicit grammarNote.
4. Sentence assembly: one natural sentence a learner could genuinely say. Tiles must be shuffled individual words/tokens, and must NOT already contain the complete target sentence in order.
5. Independent performance scenario: a practical fresh situation with one model target, a short hint, and 1–3 distinct valid alternative responses. The learner should be able to respond in more than one valid way; targetEs is an example, not the only accepted answer.

Return only JSON matching the supplied schema. Set level to exactly ${level}. Spanish should be idiomatic and concise. Do not include teacher/instructor directions or speak as an instructor.
`;

  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.75,
          responseMimeType: "application/json",
          responseSchema: schema
        }
      })
    });

    const payload = await response.json();
    if (!response.ok) {
      console.error("Gemini generation error:", payload);
      return jsonResponse({ error: "The lesson model could not generate content. Check the Gemini API key and model access." }, 502);
    }

    const raw = payload?.candidates?.[0]?.content?.parts?.map((part: any) => part.text || "").join("");
    if (!raw) return jsonResponse({ error: "The lesson model returned an empty response. Try again." }, 502);

    let lesson: any;
    try {
      lesson = JSON.parse(raw);
    } catch {
      return jsonResponse({ error: "The lesson model returned invalid structured content. Try again." }, 502);
    }

    if (!validateLesson(lesson, level)) {
      console.warn("Generated lesson failed Ñahtive quality validation.");
      return jsonResponse({ error: "This lesson did not pass Ñahtive's natural-language and structure checks. Generate another." }, 422);
    }

    lesson.id = `GEN-${crypto.randomUUID()}`;
    lesson.code = `${level}.GEN`;
    lesson.generated = true;
    return jsonResponse({ lesson });
  } catch (error) {
    console.error("Lesson generation request failed:", error);
    return jsonResponse({ error: "Lesson generation failed unexpectedly. Try again." }, 500);
  }
});
