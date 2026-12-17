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

// Account-based cost guard: service-only RPC, atomic across all devices.
async function paidAIUser(req: Request): Promise<string | null> {
  const authorization=req.headers.get("Authorization")||"";
  const url=Deno.env.get("SUPABASE_URL")||"", key=Deno.env.get("SUPABASE_ANON_KEY")||"";
  if(!authorization.startsWith("Bearer ")||!url||!key)return null;
  try {
    const r=await fetch(url+"/auth/v1/user",{headers:{Authorization:authorization,apikey:key}});
    if(!r.ok)return null;
    const u=await r.json();
    return typeof u?.id==="string"?u.id:null;
  }catch{return null;}
}
async function paidAICharge(userId:string|null,service:string,units=1):Promise<{status:number;body:any;quota?:any}>{
  if(service!=="public_speech"&&(!userId||!(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId))))return {status:401,body:{error:"Sign in again."}};
  const url=Deno.env.get("SUPABASE_URL")||"", key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
  try{
    if(!url||!key)throw Error("Quota configuration missing");
    const r=await fetch(url+"/rest/v1/rpc/consume_ai_service_usage",{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({p_user:userId,p_service:service,p_units:units}),signal:AbortSignal.timeout(8000)});
    if(!r.ok)throw Error("Quota RPC returned "+r.status);
    const q=await r.json();
    if(typeof q?.allowed!=="boolean")throw Error("Invalid allowance");
    if(q.allowed)return {status:200,body:null,quota:q};
    const labels:Record<string,string>={pronunciation:"pronunciation assessments",writing:"AI writing assessments",live_conversation:"live conversations",conversation_assessment:"conversation assessments",speech_generation:"new audio generations",personalization:"personalized analysis",public_speech:"public audio previews"};
    const serviceLabel=labels[service]||"AI requests";
    const message=service==="public_speech"?"Today's public audio preview allowance has been reached.":("Today's allowance for "+serviceLabel+" has been reached. Keep reviewing saved lessons; this allowance resets at midnight UTC.");
    return {status:429,body:{error:message,code:"ai_daily_limit",quota:q}};
  }catch(err){console.error("Paid AI allowance verification failed:",service,String(err));return {status:503,body:{error:"Usage allowance temporarily unavailable. Please retry.",code:"ai_quota_unavailable"}};}
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);
  let input: any;
  try { input = await req.json(); } catch { return jsonResponse({ error: "Request body must be valid JSON." }, 400); }
  const text = typeof input?.text === "string" ? input.text.trim() : "";
  if (!text || text.length > 1800) return jsonResponse({ error: "Provide Spanish text between 1 and 1,800 characters." }, 400);
  const account=await paidAIUser(req);
  const isSignedIn=Boolean(account);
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
    const units=lines.reduce((n,line)=>n+Math.max(1,Math.ceil(line.length/250)),0);
    const allowance=await paidAICharge(account,isSignedIn?"speech_generation":"public_speech",units);if(allowance.status!==200)return jsonResponse(allowance.body,allowance.status);
    const clips = await Promise.all(lines.map(async (line, i) => {
    const response = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: { "Authorization": "Bearer " + apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-4o-mini-tts",
        voice: dialogue && i % 2 ? "cedar" : "marin",
        input: line,
        instructions: "Speak only the exact text in natural, contemporary Latin American Spanish. Warm, expressive, conversational delivery, clear pronunciation, relaxed rhythm and natural pauses. Do not translate, paraphrase, or add words.",
        response_format: dialogue ? "pcm" : "wav",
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