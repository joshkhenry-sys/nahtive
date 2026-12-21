// STAGING ONLY: do not deploy this adapter to hosted Supabase. It never contacts
// a speech provider. Actual candidate handler imports follow this module.
const expected = "local-voice-fixture-v1";
const localOrigins = new Set([
  "http://127.0.0.1:56321",
  "http://localhost:56321",
  "http://kong:8000",
  "http://supabase_kong_nahtive-voice-staging:8000",
]);
const localURL = Deno.env.get("SUPABASE_URL") || "";
if (Deno.env.get("NAHTIVE_STAGING_ONLY") !== expected ||
    !localOrigins.has(localURL) ||
    Deno.env.get("OPENAI_API_KEY") !== "fixture-only" ||
    Deno.env.get("AZURE_SPEECH_KEY") !== "fixture-only" ||
    Deno.env.get("AZURE_SPEECH_REGION") !== "fixture") {
  throw new Error("Refusing to run the local voice fixture outside its isolated stack");
}
const original = globalThis.fetch.bind(globalThis);
const rpcPaths = new Set(["converse_start_v1","converse_reserve_turn_v1","lesson_voice_start_v1","lesson_voice_reserve_turn_v1"].map(n=>"/rest/v1/rpc/"+n));
function fixtureWav() {
  const bytes=new Uint8Array(32044),v=new DataView(bytes.buffer);
  const tag=(at:number,s:string)=>bytes.set(new TextEncoder().encode(s),at);
  tag(0,"RIFF");v.setUint32(4,bytes.length-8,true);tag(8,"WAVEfmt ");v.setUint32(16,16,true);
  v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);v.setUint32(28,32000,true);
  v.setUint16(32,2,true);v.setUint16(34,16,true);tag(36,"data");v.setUint32(40,bytes.length-44,true);
  for(let i=44;i<bytes.length;i+=2)v.setInt16(i,Math.round(4000*Math.sin(i/12)),true);
  return bytes;
}
globalThis.fetch=async (input:RequestInfo|URL,init?:RequestInit)=>{
  // The candidate only uses URL strings. Reject alternate request forms.
  if(typeof input!=="string")throw Error("Unsupported staging fetch form");
  const url=new URL(input), method=(init?.method||"GET").toUpperCase();
  if(url.username||url.password||url.hash)throw Error("Invalid staging URL");
  if(url.origin===localURL && !url.search && ((url.pathname==="/auth/v1/user"&&method==="GET")||(rpcPaths.has(url.pathname)&&method==="POST"))){
    // No redirect can escape the isolated service allowlist.
    return original(input,{...init,redirect:"error"});
  }
  if(method!=="POST")throw Error("Staging request blocked");
  if(url.origin==="https://api.openai.com"&&!url.search){
    const auth=new Headers(init?.headers).get("Authorization");
    if(auth!=="Bearer fixture-only")throw Error("Non-fixture provider credential rejected");
    if(url.pathname==="/v1/audio/transcriptions")return Response.json({text:"Hola, me llamo Ana."});
    if(url.pathname==="/v1/responses"){
      const body=JSON.parse(String(init?.body));
      const text=body.text?.format?.name==="lesson_partner_turn"?JSON.stringify({reply:"Muy bien. ¿Y tú?",done:true}):"Muy bien. ¿Y tú?";
      return Response.json({output:[{content:[{type:"output_text",text}]}]});
    }
    if(url.pathname==="/v1/audio/speech")return new Response(fixtureWav(),{headers:{"Content-Type":"audio/wav"}});
  }
  if(url.origin==="https://fixture.stt.speech.microsoft.com"&&url.pathname==="/speech/recognition/conversation/cognitiveservices/v1"&&url.searchParams.get("language")==="es-MX"){
    if(new Headers(init?.headers).get("Ocp-Apim-Subscription-Key")!=="fixture-only")throw Error("Non-fixture Azure credential rejected");
    return Response.json({RecognitionStatus:"Success",DisplayText:"Hola, me llamo Ana."});
  }
  throw Error("Unexpected outbound request blocked by local voice fixture");
};
