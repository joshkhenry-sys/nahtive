import { formatObjectiveContext } from "./assessment.ts";
import { getConversationEvidenceRequirements, hasSufficientConversationEvidence, type CEFRLevel } from "./assessment-policy.ts";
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
  if (!authenticated(req)) return jsonResponse({ error: "Sign in to evaluate your conversation." }, 401);
  const apiKey = Deno.env.get("OPENAI_API_KEY");
  if (!apiKey) return jsonResponse({ error: "Conversation assessment is not configured. Add OPENAI_API_KEY to Supabase Edge Function Secrets." }, 503);
  let input: any;
  try { input = await req.json(); } catch { return jsonResponse({ error: "Request body must be valid JSON." }, 400); }
  const turns = Array.isArray(input?.turns) ? input.turns.slice(0, 24).map((turn: any) => ({
    speaker: turn?.speaker === "You" ? "Learner" : "Conversation partner",
    source: turn?.speaker === "You" ? String(turn?.source || "typed") : "assistant_audio",
    text: typeof turn?.text === "string" ? turn.text.trim().slice(0, 700) : ""
  })).filter((turn: any) => turn.text && (turn.speaker !== "Learner" || turn.source === "microphone")) : [];
  const level = ["A1","A2","B1","B2","C1","C2"].includes(input?.level) ? input.level : "A2";
  const scenario = typeof input?.scenario === "string" ? input.scenario.slice(0, 500) : "Everyday conversation";
  const learnerMessages = turns.filter((turn: any) => turn.speaker === "Learner" && turn.source === "microphone");
  const learnerTurns = learnerMessages.length;
  const learnerText = learnerMessages.map((turn: any) => turn.text).join(" ");
  const wordList = learnerText.trim().split(/\s+/).filter(Boolean);
  const uniqueWords = new Set(wordList.map((word: string) => word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")).filter((word: string) => word.length > 1));
  const evidenceRequirements = getConversationEvidenceRequirements(level as CEFRLevel);
  const learnerTurnsRequired = evidenceRequirements.learnerTurns;
  const enoughEvidence = hasSufficientConversationEvidence(level as CEFRLevel, learnerTurns, wordList);
  if (!enoughEvidence) return jsonResponse({
    sufficientEvidence: false, learnerTurns, spokenWordCount: wordList.length, requiredLearnerTurns: learnerTurnsRequired,
    message: "There is not enough microphone-based conversation yet. Use your microphone for at least " + learnerTurnsRequired + " turns and provide a relevant spoken response. Typed messages are not included in the speaking assessment."
  });
  const mode = input?.mode === "open_practice" ? "open-ended conversation practice" : "scenario-based speaking assessment";
  const objectiveContext = formatObjectiveContext(input);
  const prompt = `Assess this learner's spoken Spanish in a ${mode} using ONLY microphone-transcribed learner turns and the conversation context. This is formative feedback, not CEFR certification. Typed learner messages have already been excluded.
Target lesson level: ${level}
${objectiveContext}
Scenario: ${scenario}
Conversation:
${turns.map((turn: any) => turn.speaker + ": " + turn.text).join("\\n")}

Return JSON only with keys:
sufficientEvidence (boolean), taskCompletion, comprehensibility, turnTaking, languageControl, repairStrategy (integers 0-4), strengths (array of 1-3 strings), aboveTargetEvidence (array of 0-3 strings), nextFocus (string), evidence (array of strings), summary (string).
Use these final-score weights: taskCompletion 30%, comprehensibility 25%, turnTaking 20%, languageControl 20%, repairStrategy 5%. Each category is an integer from 0 to 4: 0 = no usable evidence; 1 = very limited; 2 = emerging/partly successful; 3 = effective for the target level; 4 = consistently strong for the target level. Do not penalize the learner twice for the same error.
CEFR CALIBRATION:
- A1: judge whether the learner communicates the basic intended meaning with relevant words, short phrases, or simple sentences. Do NOT require reasons, explanations, storytelling, full sentences, varied tenses, complex grammar, or minimum detail. A simple relevant response can earn a strong task-completion score. Be tolerant of predictable beginner errors when meaning is clear.
- A2: expect short connected everyday responses, simple details, and basic follow-up interaction. Do not require B1-level explanations or sustained narration.
- B1: expect independent everyday communication, connected ideas, reasons, clarification, and basic repair when needed.
- B2: expect flexible handling of less predictable situations, qualification, negotiation, and tactful disagreement.
- C1: expect precise register control, nuanced stance, implied meaning, and cohesive reformulation.
- C2: expect near-native pragmatic flexibility, idiomatic precision, and control of subtle tone and implication.
LEVEL-AWARE EVIDENCE: If the learner uses vocabulary, phrases, tense forms, connectors, or conversational strategies clearly beyond the target level, record specific examples in aboveTargetEvidence. Only include wording actually present in the transcript. Distinguish a sophisticated phrase attempted from one used accurately and independently. Above-level evidence is a strength signal, not automatic proof of next-level mastery. Do not lower the overall assessment simply because the learner attempted a more ambitious expression; assess communicative success first, then describe control issues precisely. Do not award high languageControl solely for complexity if the form is inaccurate.
Do not award a pass merely for repeating a model sentence if it does not answer the actual situation. At A1, one relevant answer to the prompt can be sufficient; do not require a follow-up. At A2 and above, assess meaningful responses to follow-up questions when a follow-up was actually asked. Do not confuse brevity with failure at A1. Score only what the learner was actually asked to do. Do not score accent, pronunciation, fluency speed, or acoustic quality: this is transcript-only. Never invent errors. Evidence must quote or closely reference actual learner wording. If fewer than ${learnerTurnsRequired} learner turns or no meaningful attempt, set sufficientEvidence false.`;
  try {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { "Authorization": "Bearer " + apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "gpt-6-luna", input: prompt, text: { format: { type: "json_object" } }, max_output_tokens: 1200 })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      console.error("OpenAI conversation assessment failed:", response.status, payload);
      return jsonResponse({ error: response.status === 429 ? "OpenAI is rate-limiting the assessment. Try again shortly." : "Conversation assessment is temporarily unavailable." }, 502);
    }
    const raw = typeof payload.output_text === "string" ? payload.output_text :
      (payload.output || []).flatMap((item: any) => item?.content || []).filter((part: any) => part?.type === "output_text").map((part: any) => part.text).join("");
    if (!raw) return jsonResponse({ error: "OpenAI returned no evaluation." }, 502);
    const result = JSON.parse(raw);
    for (const key of ["taskCompletion","comprehensibility","turnTaking","languageControl","repairStrategy"]) result[key] = Math.max(0, Math.min(4, Math.round(Number(result[key]) || 0)));
    result.aboveTargetEvidence = Array.isArray(result.aboveTargetEvidence) ? result.aboveTargetEvidence.slice(0,3).map(String) : [];
    result.sufficientEvidence = Boolean(result.sufficientEvidence);
    result.learnerTurns = learnerTurns;
    result.assessmentBasis = "Microphone-transcribed conversation assessment. Typed messages are excluded; pronunciation and accent are not acoustically scored.";
    result.strengths = Array.isArray(result.strengths) ? result.strengths.slice(0,3).map(String) : [];
    result.evidence = Array.isArray(result.evidence) ? result.evidence.slice(0,4).map(String) : [];
    return jsonResponse({ evaluation: result });
  } catch (error) {
    console.error("OpenAI conversation assessment exception:", error);
    return jsonResponse({ error: "Could not evaluate this conversation. Please try again." }, 500);
  }
});