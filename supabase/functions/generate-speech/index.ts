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
  "Ahora mismo vamos hacia la estación.",
  "¿Qué me recomiendas de aquí?",
  "Oye, ¿sabes si todavía tienen espacio para mañana?",
  "Lo tengo complicado. ¿Te parece si lo dejamos para el viernes?",
  "Si salgo a tiempo, te aviso.",
  "¿Me puedes confirmar la hora antes de que salga?",
  "Entiendo lo que me dices, pero necesito revisar otra opción.",
  "Quiero un café.",
  "Me gustaría pedir un café con leche.",
  "Normalmente tomo café por la mañana, pero hoy prefiero un té.",
  "Aunque suelo tomar café, últimamente estoy intentando reducir la cafeína.",
  "Por mucho que disfrute del café, he decidido moderar su consumo para mejorar la calidad de mi sueño.",
  "No es que haya perdido el gusto por el café, sino que he aprendido a disfrutarlo sin convertirlo en una necesidad."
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
function joinSpeechWav(clips: Uint8Array[]): Uint8Array {
  if (clips.some(c => c.length % 2 !== 0)) throw Error("Invalid PCM length");
  const pause=10560;
  const size=clips.reduce((n,c)=>n+c.length,0)+pause*(clips.length-1);
  const out=new Uint8Array(44+size), v=new DataView(out.buffer);
  const tag=(i:number,t:string)=>out.set([...t].map(c=>c.charCodeAt(0)),i);
  tag(0,"RIFF");v.setUint32(4,out.length-8,true);tag(8,"WAVE");tag(12,"fmt ");v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,24000,true);v.setUint32(28,48000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);tag(36,"data");v.setUint32(40,size,true);
  let offset=44;for(const c of clips){out.set(c,offset);offset+=c.length+pause;}
  return out;
}
// Bounded per-isolate cache. No learner audio is stored; only synthesized clips.
const speechCache = new Map<string, { bytes: Uint8Array; expires: number }>();
const pendingSpeech = new Map<string, Promise<Uint8Array>>();
const CACHE_LIMIT = 8 * 1024 * 1024;
let cacheBytes = 0;
async function cachedSpeech(key: string, generate: () => Promise<Uint8Array>): Promise<Uint8Array> {
  const hit = speechCache.get(key);
  if (hit) {
    speechCache.delete(key);
    if (hit.expires > Date.now()) {
      speechCache.set(key, hit);
      return hit.bytes;
    }
    cacheBytes -= hit.bytes.length;
  }
  const pending = pendingSpeech.get(key);
  if (pending) return pending;
  const task = (async () => {
    const bytes = await generate();
    if (bytes.length > 0 && bytes.length <= CACHE_LIMIT) {
      while (speechCache.size && (cacheBytes + bytes.length > CACHE_LIMIT || speechCache.size >= 128)) {
        const oldest = speechCache.keys().next().value!;
        cacheBytes -= speechCache.get(oldest)!.bytes.length;
        speechCache.delete(oldest);
      }
      speechCache.set(key, { bytes, expires: Date.now() + 30 * 60 * 1000 });
      cacheBytes += bytes.length;
    }
    return bytes;
  })();
  pendingSpeech.set(key, task);
  try { return await task; } finally { pendingSpeech.delete(key); }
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
    const turns = isSignedIn && text.startsWith("—") ? text.split("—").map(t=>t.trim()).filter(Boolean) : [];
    const dialogue = turns.length >= 2 && turns.length <= 12;
    const lines = dialogue ? turns : [text];
    const clips = await Promise.all(lines.map(async (line, i) => {
    const payload = { model: "gpt-4o-mini-tts", voice: dialogue && i % 2 ? "cedar" : "marin", input: line, instructions: "Speak only the exact text in natural, contemporary Latin American Spanish. Warm, expressive, conversational delivery, clear pronunciation, relaxed rhythm and natural pauses. Do not translate, paraphrase, or add words.", response_format: dialogue ? "pcm" : "wav", speed: 1.0 };
    return cachedSpeech(JSON.stringify(payload), async () => {
    const response = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: { "Authorization": "Bearer " + apiKey, "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    if (!response.ok) {
      const detail = await response.text();
      console.error("OpenAI speech request failed:", response.status, detail.slice(0, 1200));
      throw Error("Speech provider returned " + response.status);
    }
    return new Uint8Array(await response.arrayBuffer());
    });
    }));
    const bytes = dialogue ? joinSpeechWav(clips) : clips[0];
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + 0x8000, bytes.length)));
    return jsonResponse({ audio: btoa(binary), mimeType: "audio/wav", voice: dialogue ? "marin+cedar" : "marin", model: "gpt-4o-mini-tts" });
  } catch (error) {
    console.error("OpenAI TTS exception:", error);
    return jsonResponse({ error: "Voice generation is temporarily unavailable." }, 500);
  }
});