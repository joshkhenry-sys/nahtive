import "jsr:@supabase/functions-js/edge-runtime.d.ts";
const cors={"Access-Control-Allow-Origin":"https://www.nahtive.com","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json"}});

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
if(req.method==="OPTIONS")return new Response(null,{headers:cors});
if(req.method!=="POST")return json({error:"Method not allowed"},405);
const key=Deno.env.get("AZURE_SPEECH_KEY"),region=Deno.env.get("AZURE_SPEECH_REGION");
if(!key||!region||!/^[a-z0-9]+$/.test(region))return json({error:"Pronunciation service is not configured."},503);
try{
const form=await req.formData(),audio=form.get("audio"),reference=String(form.get("reference")||"").trim();
if(!(audio instanceof File)||audio.size<1000||audio.size>1000000||!reference||reference.length>300)return json({error:"Record a short phrase and try again."},400);
const bytes=new Uint8Array(await audio.arrayBuffer());
if(new TextDecoder().decode(bytes.slice(0,4))!=="RIFF")return json({error:"WAV recording required."},400);
const config={ReferenceText:reference,GradingSystem:"HundredMark",Granularity:"Phoneme",Dimension:"Comprehensive",EnableMiscue:true};
const encoded=btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(config))));
const account=await paidAIUser(req);
const allowance=await paidAICharge(account,"pronunciation",Math.max(1,Math.ceil((bytes.length-44)/480000)));if(allowance.status!==200)return json(allowance.body,allowance.status);
const response=await fetch("https://"+region+".stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=es-MX&format=detailed",{method:"POST",headers:{"Ocp-Apim-Subscription-Key":key,"Content-Type":"audio/wav; codecs=audio/pcm; samplerate=16000","Pronunciation-Assessment":encoded,"Accept":"application/json"},body:bytes,signal:AbortSignal.timeout(20000)});
if(!response.ok)return json({error:"Speech assessment temporarily unavailable."},502);
const data=await response.json(),best=data.NBest?.[0];if(data.RecognitionStatus!=="Success"||!best)return json({error:"Speech was not clear enough to assess. Try again."},422);
const p=best.PronunciationAssessment||best;const score=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)?Math.max(0,Math.min(100,v)):null;
return json({accuracy:score(p.AccuracyScore),fluency:score(p.FluencyScore),completeness:score(p.CompletenessScore),overall:score(p.PronScore),words:(best.Words||[]).slice(0,50).map((w:any)=>({word:w.Word,accuracy:score(w.PronunciationAssessment?.AccuracyScore??w.AccuracyScore),error:w.PronunciationAssessment?.ErrorType??w.ErrorType})),locale:"es-MX"});
}catch{return json({error:"Could not assess recording. Try again."},500);}
});