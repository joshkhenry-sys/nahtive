// Common boundaries for voice handlers. No retries or external side effects here.
export const VOICE_UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LEVELS=new Set(["A1","A2","B1","B2","C1","C2"]);
type Environment=(name:string)=>string;
type AuthResult={ok:true;id:string}|{ok:false;status:401|503};
export async function resolveVoiceUser(authorization:string,env:Environment):Promise<AuthResult>{
  if(!/^Bearer [^\s]+$/i.test(authorization))return{ok:false,status:401};
  const url=env("SUPABASE_URL"),key=env("SUPABASE_ANON_KEY");
  if(!url||!key)return{ok:false,status:503};
  try{
    const response=await fetch(url+"/auth/v1/user",{headers:{Authorization:authorization,apikey:key},signal:AbortSignal.timeout(8000)});
    if([400,401,403].includes(response.status))return{ok:false,status:401};
    if(!response.ok)return{ok:false,status:503};
    const data=await response.json();
    if(typeof data?.id!=="string"||!VOICE_UUID.test(data.id))return{ok:false,status:503};
    return{ok:true,id:data.id};
  }catch{return{ok:false,status:503};}
}
const integer=(v:unknown,min:number,max:number)=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=min&&v<=max;
// Treat only the exact service-only RPC response as authorization to spend.
// Never coerce strings or accept a missing/invalid session or remaining budget.
export function validateVoiceQuota(value:unknown,kind:"start"|"turn",lesson=false):any{
  if(!value||typeof value!=="object"||Array.isArray(value))throw Error("quota_invalid");
  const q=value as Record<string,unknown>;
  if(typeof q.allowed!=="boolean")throw Error("quota_invalid");
  if(!q.allowed)return q;
  if(kind==="start"){
    if(typeof q.session_id!=="string"||!VOICE_UUID.test(q.session_id)||!integer(q.seconds,1,600)||!integer(q.turn_limit,1,lesson?12:30))throw Error("quota_invalid");
  }else{
    if(!integer(q.remaining,0,lesson?11:29)||typeof q.level!=="string"||!LEVELS.has(q.level))throw Error("quota_invalid");
    if(lesson&&(typeof q.situation!=="string"||!q.situation||q.situation.length>900||typeof q.objective!=="string"||q.objective.length>300||typeof q.target!=="string"||q.target.length>250))throw Error("quota_invalid");
  }
  return q;
}
// TTS responses use variable sample rates and RIFF chunks, unlike the fixed
// microphone format. Check the container without requiring a 16 kHz layout.
export function isVoiceReplyWav(bytes:Uint8Array):boolean{
  return bytes.length>=44&&bytes.length<=4_000_000&&
    String.fromCharCode(...bytes.subarray(0,4))==="RIFF"&&String.fromCharCode(...bytes.subarray(8,12))==="WAVE";
}
