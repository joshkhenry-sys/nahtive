import { createLegacyLiveAdmission } from "../_shared/account-deletion-legacy-live.mjs";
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
async function paidAICharge(userId:string|null,service:string,mode:string,lessonId:string|null,situation:string):Promise<{status:number;body:any;quota?:any}>{
  if(service!=="public_speech"&&(!userId||!(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId))))return {status:401,body:{error:"Sign in again."}};
  const url=Deno.env.get("SUPABASE_URL")||"", key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
  try{
    if(!url||!key)throw Error("Quota configuration missing");
    const r=await fetch(url+"/rest/v1/rpc/consume_live_conversation_usage",{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({p_user:userId,p_mode:mode,p_lesson_id:lessonId,p_situation:situation}),signal:AbortSignal.timeout(8000)});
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

// A lesson gets a bounded realtime session. The browser's independent timer
// closes it too; this authenticated sideband is a best-effort server watchdog.
const LESSON_LIVE_SECONDS=90;
async function watchLessonLive(sessionId:string,apiKey:string,deadline:number,admission:any,closeOnDeadline=true){
  // Assessments are only observed during the bounded Edge lifetime. Their
  // existing client time limit remains unchanged; no premature server close.
  const watchUntil=closeOnDeadline?deadline+12000:Math.min(deadline+12000,Date.now()+100000);
  try{
    const {default:WebSocket}=await import("npm:ws@8.18.3");
    let attempt=0;
    while(Date.now()<watchUntil&&attempt++<15){
      const result=await new Promise<string>(resolve=>{
        let settled=false,closing=false;
        let deadlineTimer:ReturnType<typeof setTimeout>|undefined,watchTimer:ReturnType<typeof setTimeout>|undefined;
        let socket:any;
        const finish=(outcome:string)=>{if(settled)return;settled=true;clearTimeout(deadlineTimer);clearTimeout(watchTimer);try{socket?.close();}catch{}resolve(outcome);};
        const requestClose=()=>{if(settled||closing||!socket||socket.readyState!==1)return;closing=true;watchTimer=setTimeout(()=>finish("unconfirmed"),10000);try{socket.send(JSON.stringify({type:"session.close"}));}catch{finish("retry");return;}};
        try{socket=new WebSocket("wss://api.openai.com/v1/live/sessions/"+encodeURIComponent(sessionId)+"/attach",{headers:{Authorization:"Bearer "+apiKey},handshakeTimeout:5000});}catch{finish("retry");return;}
        socket.on("open",()=>{if(!closeOnDeadline){deadlineTimer=setTimeout(()=>finish("unconfirmed"),Math.max(0,watchUntil-Date.now()));return;}if(Date.now()>=deadline)requestClose();else deadlineTimer=setTimeout(requestClose,Math.max(0,deadline-Date.now()));});
        socket.on("message",async(raw:any)=>{try{const event=JSON.parse(String(raw));if(event.type==="session.closed"){const recorded=await admission.observeTerminal(event);finish(recorded?"closed":"unconfirmed");}else if(closeOnDeadline&&event.type==="session.usage.updated"&&Number(event.usage?.seconds)>=LESSON_LIVE_SECONDS)requestClose();}catch{}});
        socket.on("error",()=>finish("retry"));
        socket.on("close",()=>finish(closing?"unconfirmed":"retry"));
      });
      if(result==="closed")return;
      // If a close was sent but completion wasn't observed, let the browser's
      // independent deadline release the transport; do not start a new session.
      if(result==="unconfirmed"){console.warn("lesson_live_watchdog_close_unconfirmed");return;}
      const wait=Math.min(5000,500*attempt);
      await new Promise(resolve=>setTimeout(resolve,Math.min(wait,Math.max(0,watchUntil-Date.now()))));
    }
    console.warn("lesson_live_watchdog_unavailable");
  }catch{console.warn("lesson_live_watchdog_unavailable");}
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
    if(body?.mode==="practice")return jsonResponse({error:"Open Converse uses the lower-cost conversation engine. Refresh or update Ñahtive.",code:"converse_turn_required"},409);
    const mode = body?.mode === "assessment" ? "assessment" : "lesson";
    const lessonId = mode === "lesson" && typeof body?.lessonId === "string" && body.lessonId.length <= 128 ? body.lessonId : null;
    const levelGuidance: Record<string, string> = {
      A2: "Use familiar everyday situations and high-frequency vocabulary. Speak in short, natural turns (usually 4–9 words), mostly present tense with simple past/future only when the context calls for it. Ask one concrete question at a time. Accept a short sentence; invite one extra detail only after the learner answers. Avoid idioms, abstract discussion, and stacked questions.",
      B1: "Assume the learner can manage everyday conversation independently. Use natural connected speech, common past and future forms, reasons, explanations, and clarification. Ask follow-ups that require the learner to narrate, explain a choice, or solve a practical problem. Do not simplify everything to beginner phrases.",
      B2: "Use less predictable everyday situations. Invite comparison, tactful disagreement, negotiation, qualification, and spontaneous reformulation. Use idiomatic language when it is genuinely natural, and respond to nuance rather than following a fixed script.",
      C1: "Use precise, flexible contemporary Spanish with register shifts, implied meaning, nuanced stance, and cohesive multi-turn discussion. Introduce ambiguity or competing interpretations naturally and let the learner clarify or qualify their position. Avoid academic performance for its own sake.",
      C2: "Expect near-native pragmatic control: irony, understatement, idiomatic collocation, rhetorical emphasis, subtle implication, and rapid adaptation to context. Keep the exchange plausible and socially grounded; do not manufacture obscure vocabulary or artificial complexity."
    };
    const a1Guidance = "Assume a true first-time beginner who may know only a few words. Use familiar concrete vocabulary, present-tense phrases, and very short turns of about 3–7 words. Ask ONE small, direct question at a time, answerable with a word or short phrase. Avoid abstract topics, idioms, slang, past/future narration, conditional, subjunctive, subordinate clauses, and multi-part questions. Accept single words and imperfect beginner phrases as valid communication. If the learner struggles, repeat more simply, offer two choices, or give one useful word as a clue; do not immediately provide a full sentence to copy.";
    const roleplayMethod = "You are a real conversation partner, not a teacher, tutor, narrator, quiz, or chatbot. Speak only natural contemporary Latin American Spanish. Start the scenario yourself with one natural opening and then pause. Listen to the learner's actual meaning and respond to what they said, not to a memorized script. Build a genuine exchange appropriate to the objective, without a fixed minimum number of turns. Ask only one question at a time. Create natural opportunities for the learner to retrieve language, make a choice, clarify, repair a misunderstanding, or add a relevant detail. Do not reveal the model answer, do not translate unless asked, and do not explain grammar. Correct only when communication breaks down or a brief recast would help. Keep the pace calm and natural, never artificially slow. " ;
    const levelMethod = level === "A1" ? a1Guidance : (levelGuidance[level] || levelGuidance.A2);
    const assessmentMethod = "For A1 greeting objectives, greet naturally using the taught greeting and accept the reciprocal greeting; do not ask metalinguistic questions such as ¿Cómo me saludas esta mañana? Use only familiar formulaic language such as Hola, Buenos días, Mucho gusto, Gracias, Adiós. Avoid subjunctive wishes such as Que tengas linda mañana. For every level, partner input must remain within the taught scope; do not introduce untrained vocabulary merely to extend the exchange. The taught objective takes priority over the setting. Maintain one consistent fictional identity and remember answers already given. Never ask a question again after it has been answered. If the learner asks you a question, answer it naturally. If confused, simplify once or offer a brief clarification. Once the learner demonstrates the objective, acknowledge success, say a short natural farewell, and stop asking questions. Do not restart the scenario or introduce a new topic. For A1, one or two successful short responses may be enough.";
    const teachingContract = " In A1/A2 use only familiar concrete language and one question per turn. In lesson mode stay within the taught objective; never introduce a new required grammar pattern or unrelated scenario. If the learner struggles, repeat more simply, then offer a short model and allow a retry. In open practice, naturally recast one important error at a time and invite reuse; do not interrupt every mistake. In assessment, avoid supplying answers before the learner attempts the task. At every level accept natural alternative responses and allow thinking time.";
    const sessionContract = mode === "assessment" ? " This is a cumulative check. Complete each supplied situation in order; one short prompt at a time. Do not end after the first successful situation. Do not give the learner the answer." : mode === "lesson" ? " In a narrow lesson, one meaningful learner response can be sufficient at A1/A2/B1. Ask a follow-up only when a required part of the taught task remains incomplete. Start with familiar words and a short concrete prompt; when the learner needs clarification, paraphrase rather than introduce new vocabulary. Never add a new task to satisfy a turn count." : "";
    const roleBoundary = " Role ownership is mandatory: scenario instructions addressed to the learner describe ONLY the learner’s task. You play the other person. Never speak the learner’s suggested phrase or perform their requested reaction, question, request, or explanation for them. If the scenario says a friend reports an experience, state that experience as the friend in first person, then stop and wait for the learner to react and ask. If the learner must initiate, give only a neutral greeting or situational cue and wait. Answer the learner’s questions naturally. Do not force a question when a statement is the correct opening. These rules override any conflicting instruction to ask a question first. In assessment, do not coach or supply answers, and finish only after all assigned situations have been attempted.";
    const instructions = roleBoundary + roleplayMethod + "Scenario: " + situation + ". Selected level: " + level + ". " + levelMethod + " " + assessmentMethod + teachingContract + sessionContract;
    const account=await paidAIUser(req);
    const allowance=await paidAICharge(account,"live_conversation",mode,lessonId,situation);if(allowance.status!==200)return jsonResponse(allowance.body,allowance.status);
    if(!account)return jsonResponse({error:"Sign in again."},401);
    const rpc=async(name:string,args:Record<string,unknown>)=>{
      const url=Deno.env.get("SUPABASE_URL")||"",key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
      if(!url||!key)return false;
      const r=await fetch(url+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(args),signal:AbortSignal.timeout(8000)});
      return r.ok&&(await r.json())===true;
    };
    const admission=createLegacyLiveAdmission({rpc,owner:account,operationId:crypto.randomUUID(),mode});
    if(!await admission.reserve())return jsonResponse({error:"Live conversation temporarily unavailable. Please retry."},503);
    const openedAt=Date.now();
    const response = await fetch("https://api.openai.com/v1/live/sessions", {
      method: "POST",
      headers: { "Authorization": "Bearer " + apiKey, "Content-Type": "application/json" },
      signal:AbortSignal.timeout(20000),
      body: JSON.stringify({
        session: {
          model: "gpt-live-1.1",
          instructions,
          audio: { output: { voice: "luciernaga" } },
          input: [{ type: "message", role: "developer", content: [{ type: "input_text", text: "Begin as the assigned conversation partner, not the learner. Deliver only the partner’s appropriate opening statement, greeting, or question, according to the scenario. Never perform the learner’s task. Then wait." }] }]
        },
        transport: { type: "webrtc", sdp: offer }
      })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      console.error("OpenAI Live session creation failed:", response.status);
      return jsonResponse({ error: "OpenAI could not start the live session. Please retry." }, 502);
    }
    const sessionId=typeof payload.session?.id==="string"?payload.session.id:null;
    const sessionMaxSeconds=mode==="lesson"?LESSON_LIVE_SECONDS:(allowance.quota?.is_premium?600:240);
    if(!sessionId||!await admission.bind(sessionId))return jsonResponse({error:"Live conversation temporarily unavailable. Please retry."},503);
    const edge=(globalThis as any).EdgeRuntime;
    if(typeof edge?.waitUntil==="function")edge.waitUntil(watchLessonLive(sessionId,apiKey,openedAt+sessionMaxSeconds*1000,admission,mode==="lesson"));
    else console.warn("lesson_live_watchdog_runtime_unavailable");
    if(!payload?.transport?.sdp)return jsonResponse({error:"Live conversation temporarily unavailable. Please retry."},502);
    return jsonResponse({ sdp: payload.transport.sdp, sessionId, model: "gpt-live-1.1", quota:allowance.quota, sessionMaxSeconds });
  } catch (error) {
    console.error("OpenAI Live session exception");
    return jsonResponse({ error: "Live conversation is temporarily unavailable." }, 500);
  }
});

