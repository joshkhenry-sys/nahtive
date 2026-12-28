// Server-only transport. Never use in the browser or send a test to a customer.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL=/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
export const COMPLETION_SUBJECT='Your Ñahtive account deletion is complete';
const FROM=/^[a-z0-9._+-]+@(?:[a-z0-9-]+\.)*nahtive\.com$/i;
export function createResendDeletionMailer({apiKey,from,queue,fetchImpl=fetch,now=Date.now}={}){
 if(typeof apiKey!=='string'||!apiKey||!FROM.test(from||'')||!['beginEmail','recordEmail','stillOwned'].every(k=>typeof queue?.[k]==='function'))throw Error('deletion_mailer_not_configured');
 return async function sendCompletion(job,{idempotencyKey}={}){
  const result=(delivered=false,needsReview=false)=>({owner:job.user_id,delivered,needsReview});
  if(job.phase!=='verified'||!UUID.test(job.job_id)||idempotencyKey!==job.job_id||!EMAIL.test(job.completion_email||'')||!await queue.stillOwned(job))return result(false,true);
  if(job.notification_delivered_at&&UUID.test(job.notification_provider_id||''))return result(true);
  if(job.notification_provider_id)return result(); // wait for signed delivery webhook; do not resend
  const started=await queue.beginEmail(job);
  const age=now()-Date.parse(started);
  // Resend idempotency keys expire after 24 h. Leave margin; never risk an
  // ambiguous duplicate after the window or when the time is inconsistent.
  if(!started||!Number.isFinite(age)||age < -60000||age>=23*3600000)return result(false,true);
  if(!await queue.stillOwned(job))return result();
  const response=await fetchImpl('https://api.resend.com/emails',{
   method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
   headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json','Idempotency-Key':'nahtive-account-deletion/'+job.job_id},
   body:JSON.stringify({from,to:[job.completion_email],subject:COMPLETION_SUBJECT,
    text:'Your verified Ñahtive account deletion has been completed. Associated learning information has been removed subject to the reviewed retention policy. Some records may be retained where required for legal, security or payment purposes. If you have questions, contact Ñahtive support.'})
  });
  if(!response.ok)return result(false,response.status===400||response.status===401||response.status===403||response.status===422);
  const data=await response.json();if(!UUID.test(data?.id||''))return result(false,true);
  if(!await queue.recordEmail(job,data.id))return result();
  return result(); // an accepted POST is NOT evidence of delivery
 };
}

// Svix signed raw body: timestamp within five minutes, verify HMAC in WebCrypto.
// Accept only a single-recipient delivered event for the bound message/recipient.
export async function verifyResendDeletionDelivery({payload,headers,secret,now=Date.now()}){
 try{
  if(typeof payload!=='string'||payload.length>65536||typeof secret!=='string'||!secret.startsWith('whsec_'))return null;
  const id=headers.get('svix-id'),ts=headers.get('svix-timestamp'),sig=headers.get('svix-signature');
  if(!id||!ts||!/^[0-9]{1,12}$/.test(ts)||Math.abs(now-Number(ts)*1000)>300000||!sig||sig.length>4096)return null;
  const raw=Uint8Array.from(atob(secret.slice(6)),c=>c.charCodeAt(0));
  if(raw.length<24)return null; // Svix documents 24-byte signing secrets; HMAC-SHA256 output remains 32 bytes.
  const key=await crypto.subtle.importKey('raw',raw,{name:'HMAC',hash:'SHA-256'},false,['verify']);
  const message=new TextEncoder().encode(id+'.'+ts+'.'+payload);
  let verified=false;
  for(const part of sig.split(' ')){
   if(!part.startsWith('v1,'))continue;
   const bytes=Uint8Array.from(atob(part.slice(3)),c=>c.charCodeAt(0));
   if(bytes.length===32&&await crypto.subtle.verify('HMAC',key,bytes,message))verified=true;
  }
  if(!verified)return null;
  const e=JSON.parse(payload),d=e?.data;
  if(e?.type!=='email.delivered')return {ignored:true};
  if(!UUID.test(d?.email_id||'')||d?.subject!==COMPLETION_SUBJECT||!Array.isArray(d?.to)||d.to.length!==1||!EMAIL.test(d.to[0]))return {ignored:true};
  return {id:d.email_id,recipient:d.to[0]};
 }catch{return null;}
}

export function createResendDeletionWebhook({queue,secret,now=Date.now}={}){
 return async function handle(request){
  const response=status=>new Response(null,{status,headers:{'Cache-Control':'no-store'}});
  if(request.method!=='POST')return response(405);
  if(!secret||!queue?.recordDelivery)return response(503);
  try{
   // Bounded by gateway plus explicit body budget.
   if(Number(request.headers.get('content-length')||0)>65536)return response(413);
   const event=await verifyResendDeletionDelivery({payload:await request.text(),headers:request.headers,secret,now:now()});
   if(!event)return response(401);
   if(event.ignored)return response(204);
   // If callback beats receipt persistence, return retryable failure, never
   // persist an unbound recipient or claim completion based on an unknown ID.
   return response(await queue.recordDelivery(event.id,event.recipient)?204:503);
  }catch{return response(503);}
 };
}
