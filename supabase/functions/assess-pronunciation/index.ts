function calibrate(reference: string, p: any, words: {word?: string; error?: string}[]) {
  const wordCount = (reference.match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu) || []).length;
  const valid = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100;
  const raw = p.PronScore;
  if (!valid(raw)) return {error:"No reliable pronunciation score was returned. Try again."};
  const short = wordCount >= 1 && wordCount <= 5;
  const mode = wordCount === 1 ? "word_accuracy" : short ? "short_phrase" : "full_utterance";
  if (!short) return {score:raw,scoring_mode:mode,provider_score:raw,reference_word_count:wordCount};
  if (!valid(p.AccuracyScore) || !valid(p.CompletenessScore)) {
    return {error:"Not enough information to assess this short recording. Try again.",scoring_mode:mode};
  }
  if (p.CompletenessScore < 99 || words.some(w=>w.error==="Omission")) {
    return {error:"Not all reference words were detected. Say the entire phrase and pause briefly before finishing the recording.",scoring_mode:mode,reference_word_count:wordCount};
  }
  const score = wordCount === 1 ? p.AccuracyScore : Math.round((p.AccuracyScore * 0.85 + p.CompletenessScore * 0.15)*10)/10;
  return {score,scoring_mode:mode,provider_score:raw,reference_word_count:wordCount};
}
function audioIssue(v: DataView) {
  if (v.byteLength<44 || v.getUint32(36)!==0x64617461 || v.getUint32(40,true)!==v.byteLength-44 || (v.byteLength-44)%2!==0) return null;
  const count=(v.byteLength-44)/2;
  if(!count)return "No audio was recorded. Check your microphone and try again.";
  let sum=0,peak=0,clipped=0;
  for(let i=44;i<v.byteLength;i+=2){
    const sample=Math.abs(v.getInt16(i,true));
    sum+=sample*sample;
    if(sample>peak)peak=sample;
    if(sample>=32700)clipped++;
  }
  const rms=Math.sqrt(sum/count);
  if(peak<200&&rms<60)return "The recording is too quiet to assess reliably. Check your microphone and try again.";
  if(clipped/count>0.08)return "The recording is distorted. Move slightly away from the microphone and try again.";
  return null;
}
const headers={"Access-Control-Allow-Origin":"https://www.nahtive.com","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info, x-reference-text","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json","Vary":"Origin"};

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

Deno.serve(async req=>{
 const h={...headers};const origin=req.headers.get("origin");if(origin && ["https://nahtive.com","https://localhost","capacitor://localhost"].includes(origin))h["Access-Control-Allow-Origin"]=origin;
 const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:h});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:h});
 if(req.method!=="POST")return reply({error:"Method not allowed"},405);
 try{
 const auth=req.headers.get("authorization")||"";
 const user=await fetch(Deno.env.get("SUPABASE_URL")+"/auth/v1/user",{headers:{Authorization:auth,apikey:Deno.env.get("SUPABASE_ANON_KEY")!}});
 if(!user.ok)return reply({error:"Sign in again"},401);
 const ref=decodeURIComponent(req.headers.get("x-reference-text")||"").trim();
 if(!ref||ref.length>500)return reply({error:"Invalid reference sentence"},400);
 const wav=await req.arrayBuffer();
 if(wav.byteLength<16044||wav.byteLength>480044)return reply({error:"Record 0.5–15 seconds"},400);
 const v=new DataView(wav);if(v.getUint32(0)!==0x52494646||v.getUint32(8)!==0x57415645||v.getUint16(20,true)!==1||v.getUint16(22,true)!==1||v.getUint32(24,true)!==16000||v.getUint16(34,true)!==16)return reply({error:"Invalid audio format"},400);
 const signalProblem=audioIssue(v);if(signalProblem)return reply({error:signalProblem},422);
 const key=Deno.env.get("AZURE_SPEECH_KEY"),region=Deno.env.get("AZURE_SPEECH_REGION");
 if(!key||!region||!/^[a-z0-9]+$/.test(region))return reply({error:"Speech configuration unavailable"},503);
 const cfg=btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify({ReferenceText:ref,GradingSystem:"HundredMark",Granularity:"Phoneme",Dimension:"Comprehensive",EnableMiscue:true}))));
 const account=await user.json();
 const allowance=await paidAICharge(account.id,"pronunciation",1);if(allowance.status!==200)return reply(allowance.body,allowance.status);
 const r=await fetch("https://"+region+".stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=es-MX&format=detailed",{method:"POST",headers:{"Ocp-Apim-Subscription-Key":key,"Content-Type":"audio/wav; codecs=audio/pcm; samplerate=16000","Pronunciation-Assessment":cfg,Accept:"application/json"},body:wav,signal:AbortSignal.timeout(25000)});
 if(!r.ok)return reply({error:"Speech provider returned "+r.status},502);
 const out=await r.json(),n=out.NBest?.[0],p=n?.PronunciationAssessment||n;
 if(out.RecognitionStatus!=="Success"||!Number.isFinite(p?.PronScore))return reply({error:"No assessable speech detected. Try again."},422);
 const words=(Array.isArray(n.Words)?n.Words:[]).map((w:any)=>({word:w.Word,accuracy:(w.PronunciationAssessment||w).AccuracyScore,error:(w.PronunciationAssessment||w).ErrorType}));
 const calibrated=calibrate(ref,p,words);
 const metrics={accuracy:p.AccuracyScore,fluency:p.FluencyScore,completeness:p.CompletenessScore,words,locale:"es-MX",grading_version:"short-utterance-v1"};
 if(calibrated.error)return reply({...metrics,...calibrated,provider_score:p.PronScore},422);
 return reply({...metrics,...calibrated,quota:allowance.quota});
 }catch{return reply({error:"Speech assessment request failed"},502);}
});