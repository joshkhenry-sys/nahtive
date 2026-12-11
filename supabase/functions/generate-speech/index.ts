const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}
async function authenticated(req: Request): Promise<boolean> {
  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return false;
  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
  if (!supabaseUrl || !anonKey) return false;
  try {
    const response = await fetch(supabaseUrl + "/auth/v1/user", {
      headers: { apikey: anonKey, Authorization: authorization }
    });
    return response.ok;
  } catch { return false; }
}

const publicDemoSamples = [
  "¿Me podrías dar un poco más de contexto antes de decidir?",
  "Si hubiéramos salido diez minutos antes, no habría tráfico.",
  "Entiendo tu postura; sin embargo, conviene revisar los datos.",
  "Ahora mismo salimos hacia la estación.",
  "¿Qué me recomiendas de aquí?",
  "Oye, ¿sabes si todavía tienen espacio para mañana?",
  "Lo tengo complicado. ¿Te parece si lo dejamos para el viernes?",
  "Si salgo a tiempo, te aviso.",
  "¿Me puedes confirmar la hora antes de que salga?",
  "Entiendo lo que me dices, pero necesito revisar otra opción."
];
const publicDemoRequests = new Map<string, { count: number; resetAt: number }>();
function allowPublicDemo(req: Request): boolean {
  const ip = req.headers.get("cf-connecting-ip") ||
    (req.headers.get("x-forwarded-for") || "unknown").split(",")[0].trim();
  const now = Date.now();
  const current = publicDemoRequests.get(ip);
  if (!current || current.resetAt <= now) {
    publicDemoRequests.set(ip, { count: 1, resetAt: now + 10 * 60 * 1000 });
    return true;
  }
  if (current.count >= 6) return false;
  current.count++;
  return true;
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);
  let input: any;
  try { input = await req.json(); } catch { return jsonResponse({ error: "Request body must be valid JSON." }, 400); }
  const text = typeof input?.text === "string" ? input.text.trim() : "";
  if (!text || text.length > 1800) return jsonResponse({ error: "Provide Spanish text between 1 and 1,800 characters." }, 400);
  const isSignedIn = await authenticated(req);
  if (!isSignedIn) {
    if (!publicDemoSamples.includes(text)) {
      return jsonResponse({ error: "Sign in to use lesson audio. The public homepage is limited to its approved sample lines." }, 401);
    }
    if (!allowPublicDemo(req)) {
      return jsonResponse({ error: "The public audio preview is temporarily rate-limited. Please try again in a few minutes." }, 429);
    }
  }
  const apiKey = Deno.env.get("OPENAI_API_KEY");
  if (!apiKey) return jsonResponse({ error: "OpenAI voice is not configured. Add OPENAI_API_KEY to Supabase Edge Function Secrets." }, 503);
  try {
    const response = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: { "Authorization": "Bearer " + apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-4o-mini-tts",
        voice: "marin",
        input: text,
        instructions: "Speak only the exact text in natural, contemporary Latin American Spanish. Warm, expressive, conversational delivery, clear pronunciation, relaxed rhythm and natural pauses. Do not translate, paraphrase, or add words.",
        response_format: "wav",
        speed: 1.0
      })
    });
    if (!response.ok) {
      const detail = await response.text();
      console.error("OpenAI speech request failed:", response.status, detail.slice(0, 1200));
      return jsonResponse({ error: response.status === 429 ? "OpenAI voice is rate-limited. Please wait and try again." : "OpenAI could not generate this audio. Check voice model access and project billing." }, response.status === 429 ? 429 : 502);
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + 0x8000, bytes.length)));
    return jsonResponse({ audio: btoa(binary), mimeType: "audio/wav", voice: "marin", model: "gpt-4o-mini-tts" });
  } catch (error) {
    console.error("OpenAI TTS exception:", error);
    return jsonResponse({ error: "Voice generation is temporarily unavailable." }, 500);
  }
});