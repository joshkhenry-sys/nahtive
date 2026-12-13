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
function joinSpeechWav(clips: Uint8Array[]): Uint8Array {
  const parts = clips.map(bytes => {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const tag = (i: number) => String.fromCharCode(...bytes.subarray(i,i+4));
    if (tag(0)!=="RIFF" || tag(8)!=="WAVE") throw Error("Invalid WAV");
    let fmt: Uint8Array | undefined, pcm: Uint8Array | undefined;
    for(let i=12;i+8<=bytes.length;) {
      const n=v.getUint32(i+4,true);
      if(i+8+n>bytes.length) throw Error("Invalid WAV chunk");
      if(tag(i)==="fmt ") fmt=bytes.slice(i+8,i+8+n);
      if(tag(i)==="data") pcm=bytes.slice(i+8,i+8+n);
      i+=8+n+(n%2);
    }
    if(!fmt || !pcm || fmt.length<16) throw Error("Missing WAV data");
    return {fmt,pcm};
  });
  const fmt=parts[0].fmt, f=new DataView(fmt.buffer);
  if(f.getUint16(0,true)!==1 || f.getUint16(14,true)!==16 || parts.some(p=>p.fmt.length!==fmt.length || p.fmt.some((b,i)=>b!==fmt[i]))) throw Error("Incompatible WAV formats");
  const block=f.getUint16(12,true), pause=Math.round(f.getUint32(4,true)*0.22)*block;
  const size=parts.reduce((n,p)=>n+p.pcm.length,0)+pause*(parts.length-1);
  const out=new Uint8Array(28+fmt.length+size), v=new DataView(out.buffer);
  const tag=(i:number,t:string)=>out.set([...t].map(c=>c.charCodeAt(0)),i);
  tag(0,"RIFF");v.setUint32(4,out.length-8,true);tag(8,"WAVE");tag(12,"fmt ");v.setUint32(16,fmt.length,true);out.set(fmt,20);tag(20+fmt.length,"data");v.setUint32(24+fmt.length,size,true);
  let offset=28+fmt.length;for(const p of parts){out.set(p.pcm,offset);offset+=p.pcm.length+pause;}
  return out;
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
    const response = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: { "Authorization": "Bearer " + apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-4o-mini-tts",
        voice: dialogue && i % 2 ? "cedar" : "marin",
        input: line,
        instructions: "Speak only the exact text in natural, contemporary Latin American Spanish. Warm, expressive, conversational delivery, clear pronunciation, relaxed rhythm and natural pauses. Do not translate, paraphrase, or add words.",
        response_format: "wav",
        speed: 1.0
      })
    });
    if (!response.ok) {
      const detail = await response.text();
      console.error("OpenAI speech request failed:", response.status, detail.slice(0, 1200));
      throw Error("Speech provider returned " + response.status);
    }
    return new Uint8Array(await response.arrayBuffer());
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