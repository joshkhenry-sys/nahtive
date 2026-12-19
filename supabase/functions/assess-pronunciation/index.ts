// Phase 4. Acoustic feedback is an estimate; these coaching targets are NOT CEFR cutoffs.
const PRACTICE_TARGETS: Record<string, {accuracy:number;word:number}> = {
  A1:{accuracy:70,word:50}, A2:{accuracy:74,word:55}, B1:{accuracy:78,word:60},
  B2:{accuracy:82,word:65}, C1:{accuracy:85,word:68}, C2:{accuracy:88,word:70}
};
function metric(v:unknown):number|null {
 return typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=100?Math.round(v*10)/10:null;
}
function ms(t:unknown):number|null {
 return typeof t==="number"&&Number.isFinite(t)&&t>=0&&t<=150000000?Math.round(t/10000):null;
}
function tokens(s:string) {
 return (s.normalize("NFC").toLocaleLowerCase("es").match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu)||[]);
}
function extractWords(n:any) {
 return (Array.isArray(n?.Words)?n.Words:[]).slice(0,100).flatMap((w:any)=>{
  if(typeof w?.Word!=="string"||!w.Word.trim())return [];
  const pa=w.PronunciationAssessment||w;
  const error=["None","Omission","Insertion","Mispronunciation"].includes(pa.ErrorType)?pa.ErrorType:null;
  // Azure es-MX returns segment scores; named phonemes, syllables and prosody aren't supported.
  const segments=(Array.isArray(w.Phonemes)?w.Phonemes:[]).map((p:any)=>metric((p?.PronunciationAssessment||p)?.AccuracyScore)).filter((x:number|null)=>x!==null) as number[];
  return [{word:w.Word.trim().slice(0,80),accuracy:metric(pa.AccuracyScore),error,offset_ms:ms(w.Offset),duration_ms:ms(w.Duration),sound_segments:segments.length,low_sound_segments:segments.filter(x=>x<60).length}];
 });
}
function assessResult(reference:string, p:any, words:ReturnType<typeof extractWords>, level:string) {
 const wordCount=tokens(reference).length,raw=metric(p?.PronScore),accuracy=metric(p?.AccuracyScore),completeness=metric(p?.CompletenessScore),fluency=metric(p?.FluencyScore);
 const target=PRACTICE_TARGETS[level]||PRACTICE_TARGETS.A1;
 const short=wordCount<=5;
 const mode=wordCount===1?"word_accuracy":short?"short_phrase":"full_utterance";
 const base={accuracy,completeness,fluency,words,locale:"es-MX",grading_version:"practice-target-v4",scoring_mode:mode,provider_score:raw,reference_word_count:wordCount,practice_level:level||"A1",practice_target:target.accuracy,word_target:target.word,fluency_applicable:wordCount>=6,prosody_available:false,named_phonemes_available:false};
 if(!wordCount||raw===null||accuracy===null||completeness===null)return {...base,status:"unavailable",error:"Not enough reliable acoustic evidence. Try again."};
 const missing=words.filter(w=>w.error==="Omission"),inserted=words.filter(w=>w.error==="Insertion");
 const partial=completeness<99||missing.length>0||inserted.length>0;
 if(partial){
  const evidence=words.filter(w=>w.error!=="Omission"&&w.error!=="Insertion"&&w.accuracy!==null);
  if(!evidence.length||completeness===0)return {...base,status:"unavailable",error:"No reliable reference speech detected. Try again."};
  const score=Math.round(Math.min(raw,completeness)*10)/10;
  return {...base,score,status:"incomplete",practice_target_met:false,focus_words:evidence.filter(w=>w.accuracy<target.word||w.error==="Mispronunciation").sort((a,b)=>a.accuracy-b.accuracy).slice(0,2),note:"Partial phrase detected. Review missing or extra words and repeat the full phrase."};
 }
 const spoken=words.filter(w=>w.error!=="Omission"&&w.error!=="Insertion");
 const sameWords=spoken.flatMap(w=>tokens(w.word)).join(" ")===tokens(reference).join(" ");
 const reliableWords=spoken.length>0&&sameWords&&spoken.every(w=>w.accuracy!==null);
 // Raw acoustic score is retained. No arbitrary bonus or automatic grade inflation.
 // Short read-alouds use accuracy-dominant scoring; fluency is not interpreted for short clips.
 const score=wordCount===1?accuracy:short?Math.round((accuracy*.85+completeness*.15)*10)/10:raw;
 if(!reliableWords)return {...base,score,status:"estimate_only",practice_target_met:null,focus_words:[],note:"A phrase estimate was returned, but word-level evidence is limited."};
 const focus=spoken.filter(w=>w.accuracy!==null&&(w.accuracy<target.word||w.error==="Mispronunciation"||w.accuracy<target.accuracy)).sort((a,b)=>(a.accuracy??100)-(b.accuracy??100)).slice(0,2);
 const met=accuracy>=target.accuracy&&spoken.every(w=>w.accuracy!==null&&w.accuracy>=target.word);
 return {...base,score,status:"assessed",practice_target_met:met,focus_words:focus,note:met?"The phrase meets this lesson’s coaching target.":"Focus on the flagged words and repeat the full phrase."};
}
function audioIssue(v:DataView) {
 if(v.byteLength<11244||v.byteLength>480044)return "Record between 0.35 and 15 seconds.";
 if(v.getUint32(0)!==0x52494646||v.getUint32(4,true)!==v.byteLength-8||v.getUint32(8)!==0x57415645||
 v.getUint32(12)!==0x666d7420||v.getUint32(16,true)!==16||v.getUint16(20,true)!==1||v.getUint16(22,true)!==1||
 v.getUint32(24,true)!==16000||v.getUint32(28,true)!==32000||v.getUint16(32,true)!==2||v.getUint16(34,true)!==16||
 v.getUint32(36)!==0x64617461||v.getUint32(40,true)!==v.byteLength-44||(v.byteLength-44)%2!==0)return "Invalid audio format. Record again.";
 const count=(v.byteLength-44)/2;let sum=0,peak=0,clipped=0;
 for(let i=44;i<v.byteLength;i+=2){const x=Math.abs(v.getInt16(i,true));sum+=x*x;peak=Math.max(peak,x);if(x>=32700)clipped++;}
 if(peak<200&&Math.sqrt(sum/count)<60)return "The recording is too quiet. Check the microphone and try again.";
 if(clipped/count>.08)return "The recording is distorted. Move slightly away from the microphone and try again.";
 return null;
}

const headers={"Access-Control-Allow-Origin":"https://www.nahtive.com","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info, x-reference-text, x-practice-level","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json","Vary":"Origin"};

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
 let ref:string;
 try{ref=decodeURIComponent(req.headers.get("x-reference-text")||"").trim();}catch{return reply({error:"Invalid reference sentence"},400);}
 const requestedLevel=String(req.headers.get("x-practice-level")||"A1").toUpperCase();
 const level=Object.hasOwn(PRACTICE_TARGETS,requestedLevel)?requestedLevel:"A1";
 if(!ref||ref.length>500||tokens(ref).length===0||tokens(ref).length>40)return reply({error:"Invalid reference sentence"},400);
 if(Number(req.headers.get("content-length")||0)>480044)return reply({error:"Record 0.35–15 seconds"},400);
 const wav=await req.arrayBuffer();
 const signalProblem=audioIssue(new DataView(wav));if(signalProblem)return reply({status:"recording_issue",error:signalProblem},422);
 const key=Deno.env.get("AZURE_SPEECH_KEY"),region=Deno.env.get("AZURE_SPEECH_REGION");
 if(!key||!region||!/^[a-z0-9]+$/.test(region))return reply({error:"Speech configuration unavailable"},503);
 const cfg=btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify({ReferenceText:ref,GradingSystem:"HundredMark",Granularity:"Phoneme",Dimension:"Comprehensive",EnableMiscue:true}))));
 const account=await user.json();
 const allowance=await paidAICharge(account.id,"pronunciation",1);if(allowance.status!==200)return reply(allowance.body,allowance.status);
 const r=await fetch("https://"+region+".stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=es-MX&format=detailed",{method:"POST",headers:{"Ocp-Apim-Subscription-Key":key,"Content-Type":"audio/wav; codecs=audio/pcm; samplerate=16000","Pronunciation-Assessment":cfg,Accept:"application/json"},body:wav,signal:AbortSignal.timeout(25000)});
 if(!r.ok)return reply({error:"Speech provider returned "+r.status},502);
 const out=await r.json(),n=out.NBest?.[0],p=n?.PronunciationAssessment||n;
 if(out.RecognitionStatus!=="Success"||!p)return reply({status:"unavailable",error:"No assessable speech detected. Try again.",quota:allowance.quota},422);
 const words=extractWords(n);
 const calibrated=assessResult(ref,p,words,level);
 return reply({...calibrated,quota:allowance.quota},calibrated.error?422:200);
 }catch{return reply({error:"Speech assessment request failed"},502);}
});
