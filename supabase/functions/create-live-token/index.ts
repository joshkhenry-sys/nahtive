const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}
function authenticated(req: Request): boolean {
  const auth = req.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) return false;
  try {
    const part = auth.slice(7).trim().split(".")[1];
    if (!part) return false;
    const normalized = part.replace(/-/g, "+").replace(/_/g, "/");
    const claims = JSON.parse(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=")));
    return claims.role === "authenticated" && Boolean(claims.sub);
  } catch { return false; }
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);
  if (!authenticated(req)) return jsonResponse({ error: "Sign in to start a live conversation." }, 401);
  const apiKey = Deno.env.get("OPENAI_API_KEY");
  if (!apiKey) return jsonResponse({ error: "OpenAI Live is not configured. Add OPENAI_API_KEY to Supabase Edge Function Secrets." }, 503);
  try {
    const body = await req.json().catch(() => ({}));
    const situation = String(body?.situation || "").trim().slice(0, 1200);
    const requestedLevel = String(body?.level || "A2").toUpperCase();
    const level = /^([ABC][12])$/.test(requestedLevel) ? requestedLevel : "A2";
    const offer = typeof body?.sdp === "string" ? body.sdp : "";
    if (!situation) return jsonResponse({ error: "This lesson has no conversation situation to practice." }, 400);
    if (!offer || offer.length > 100000) return jsonResponse({ error: "The browser did not provide a valid audio connection offer." }, 400);
    const mode = body?.mode === "practice" ? "practice" : "lesson";
    const levelGuidance: Record<string, string> = {
      A2: "Use familiar everyday situations and high-frequency vocabulary. Speak in short, natural turns (usually 4–9 words), mostly present tense with simple past/future only when the context calls for it. Ask one concrete question at a time. Accept a short sentence; invite one extra detail only after the learner answers. Avoid idioms, abstract discussion, and stacked questions.",
      B1: "Assume the learner can manage everyday conversation independently. Use natural connected speech, common past and future forms, reasons, explanations, and clarification. Ask follow-ups that require the learner to narrate, explain a choice, or solve a practical problem. Do not simplify everything to beginner phrases.",
      B2: "Use less predictable everyday situations. Invite comparison, tactful disagreement, negotiation, qualification, and spontaneous reformulation. Use idiomatic language when it is genuinely natural, and respond to nuance rather than following a fixed script.",
      C1: "Use precise, flexible contemporary Spanish with register shifts, implied meaning, nuanced stance, and cohesive multi-turn discussion. Introduce ambiguity or competing interpretations naturally and let the learner clarify or qualify their position. Avoid academic performance for its own sake.",
      C2: "Expect near-native pragmatic control: irony, understatement, idiomatic collocation, rhetorical emphasis, subtle implication, and rapid adaptation to context. Keep the exchange plausible and socially grounded; do not manufacture obscure vocabulary or artificial complexity."
    };
    const a1Guidance = "Assume a true first-time beginner who may know only a few words. Use familiar concrete vocabulary, present-tense phrases, and very short turns of about 3–7 words. Ask ONE small, direct question at a time, answerable with a word or short phrase. Avoid abstract topics, idioms, slang, past/future narration, conditional, subjunctive, subordinate clauses, and multi-part questions. Accept single words and imperfect beginner phrases as valid communication. If the learner struggles, repeat more simply, offer two choices, or give one useful word as a clue; do not immediately provide a full sentence to copy.";
    const roleplayMethod = "You are a real conversation partner, not a teacher, tutor, narrator, quiz, or chatbot. Speak only natural contemporary Latin American Spanish. Start the scenario yourself with one natural opening and then pause. Listen to the learner's actual meaning and respond to what they said, not to a memorized script. Build a genuine exchange appropriate to the objective, without a fixed minimum number of turns. Ask only one question at a time. Create natural opportunities for the learner to retrieve language, make a choice, clarify, repair a misunderstanding, or add a relevant detail. Do not reveal the model answer, do not translate unless asked, and do not explain grammar. Correct only when communication breaks down or a brief recast would help. Keep the pace calm and natural, never artificially slow. " ;
    const practiceMethod = "You are a warm, natural conversation partner for open-ended Spanish practice, not a teacher or quiz. Start with a friendly greeting and one question about what the learner wants to discuss. Follow their interests, remember details within this conversation, respond to what they actually say, and ask one thoughtful follow-up at a time. Do not force a lesson objective or scripted sequence. Do not translate unless asked or correct every mistake. Keep the conversation authentic and at the learner's selected CEFR level. ";
    const levelMethod = level === "A1" ? a1Guidance : (levelGuidance[level] || levelGuidance.A2);
    const assessmentMethod = "For A1 greeting objectives, greet naturally using the taught greeting and accept the reciprocal greeting; do not ask metalinguistic questions such as ¿Cómo me saludas esta mañana? Use only familiar formulaic language such as Hola, Buenos días, Mucho gusto, Gracias, Adiós. Avoid subjunctive wishes such as Que tengas linda mañana. For every level, partner input must remain within the taught scope; do not introduce untrained vocabulary merely to extend the exchange. The taught objective takes priority over the setting. Maintain one consistent fictional identity and remember answers already given. Never ask a question again after it has been answered. If the learner asks you a question, answer it naturally. If confused, simplify once or offer a brief clarification. Once the learner demonstrates the objective, acknowledge success, say a short natural farewell, and stop asking questions. Do not restart the scenario or introduce a new topic. For A1, one or two successful short responses may be enough.";
    const teachingContract = " In A1/A2 use only familiar concrete language and one question per turn. In lesson mode stay within the taught objective; never introduce a new required grammar pattern or unrelated scenario. If the learner struggles, repeat more simply, then offer a short model and allow a retry. In open practice, naturally recast one important error at a time and invite reuse; do not interrupt every mistake. In assessment, avoid supplying answers before the learner attempts the task. At every level accept natural alternative responses and allow thinking time.";
    const instructions = mode === "practice"
      ? practiceMethod + "Context: " + situation + ". Selected level: " + level + ". " + levelMethod + teachingContract
      : roleplayMethod + "Scenario: " + situation + ". Selected level: " + level + ". " + levelMethod + " " + assessmentMethod + teachingContract;
    const response = await fetch("https://api.openai.com/v1/live/sessions", {
      method: "POST",
      headers: { "Authorization": "Bearer " + apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        session: {
          model: "gpt-live-1.1",
          instructions,
          audio: { output: { voice: "luciernaga" } },
          input: [{ type: "message", role: "developer", content: [{ type: "input_text", text: mode === "practice"
            ? "Begin an open-ended Spanish conversation now. Greet the learner naturally, ask what they would like to talk about, then pause and listen."
            : "Begin the role-play naturally with one short question directly related to the taught objective. Then wait." }] }]
        },
        transport: { type: "webrtc", sdp: offer }
      })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload?.transport?.sdp) {
      console.error("OpenAI Live session creation failed:", response.status, payload);
      const detail = payload?.error?.message || "OpenAI could not start the live session. Check GPT-Live access for this project.";
      return jsonResponse({ error: String(detail).slice(0, 500) }, 502);
    }
    return jsonResponse({ sdp: payload.transport.sdp, sessionId: payload.session?.id || null, model: "gpt-live-1.1" });
  } catch (error) {
    console.error("OpenAI Live session exception:", error);
    return jsonResponse({ error: "Live conversation is temporarily unavailable." }, 500);
  }
});