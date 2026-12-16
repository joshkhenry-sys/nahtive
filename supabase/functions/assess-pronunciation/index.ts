const headers={"Access-Control-Allow-Origin":"https://www.nahtive.com","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info, x-reference-text","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json","Vary":"Origin"};
Deno.serve(async req=>{
 const h={...headers};const origin=req.headers.get("origin");if(origin && ["https://nahtive.com","https://localhost"].includes(origin))h["Access-Control-Allow-Origin"]=origin;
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
 const key=Deno.env.get("AZURE_SPEECH_KEY"),region=Deno.env.get("AZURE_SPEECH_REGION");
 if(!key||!region||!/^[a-z0-9]+$/.test(region))return reply({error:"Speech configuration unavailable"},503);
 const cfg=btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify({ReferenceText:ref,GradingSystem:"HundredMark",Granularity:"Phoneme",Dimension:"Comprehensive",EnableMiscue:true}))));
 const r=await fetch("https://"+region+".stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=es-MX&format=detailed",{method:"POST",headers:{"Ocp-Apim-Subscription-Key":key,"Content-Type":"audio/wav; codecs=audio/pcm; samplerate=16000","Pronunciation-Assessment":cfg,Accept:"application/json"},body:wav,signal:AbortSignal.timeout(25000)});
 if(!r.ok)return reply({error:"Speech provider returned "+r.status},502);
 const out=await r.json(),n=out.NBest?.[0],p=n?.PronunciationAssessment||n;
 if(out.RecognitionStatus!=="Success"||!Number.isFinite(p?.PronScore))return reply({error:"No assessable speech detected. Try again."},422);
 return reply({score:p.PronScore,accuracy:p.AccuracyScore,fluency:p.FluencyScore,completeness:p.CompletenessScore,words:(n.Words||[]).map((w:any)=>({word:w.Word,accuracy:(w.PronunciationAssessment||w).AccuracyScore,error:(w.PronunciationAssessment||w).ErrorType}))});
 }catch{return reply({error:"Speech assessment request failed"},502);}
});