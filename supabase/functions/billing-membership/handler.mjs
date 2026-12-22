// Candidate for Phase 7.3. Not deployed until the reviewed SQL is installed.
// No arbitrary user lookup, no provider purchase or access mutation.
const origins=new Set(['https://www.nahtive.com','https://nahtive.com','https://localhost','capacitor://localhost']);
const uid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const statuses=new Set(['none','active','trialing','past_due','canceled','unpaid','incomplete','incomplete_expired','paused']);
const fields=['founder','premium','has_stripe_customer','stripe_active','stripe_trialing','apple_active','google_active'];
export function createMembershipHandler({authenticate,readMembership}){
 if(typeof authenticate!=='function'||typeof readMembership!=='function')throw Error('membership_adapter_required');
 return async req=>{
  const origin=req.headers.get('origin');
  const headers={'Cache-Control':'no-store','Content-Type':'application/json','Vary':'Origin'};
  if(origin&&origins.has(origin))Object.assign(headers,{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS'});
  const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
  if(origin&&!origins.has(origin))return reply({error:'origin_not_allowed'},403);
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(req.method!=='POST')return reply({error:'method_not_allowed'},405);
  const token=req.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9._-]{20,8192})$/i)?.[1];
  if(!token)return reply({error:'sign_in_required'},401);
  try{
   const user=await authenticate(token);
   if(!user?.id||!uid.test(user.id))return reply({error:'sign_in_required'},401);
   // Disregard client-supplied body entirely. Only the verified JWT identity
   // is passed to the service-role function, no account enumeration.
   const value=await readMembership(user.id);
   if(!value||!statuses.has(value.subscription_status)||!fields.every(k=>typeof value[k]==='boolean')||
    value.premium!== (value.founder||['active','trialing'].includes(value.subscription_status)))return reply({error:'membership_unavailable'},503);
   const out=Object.fromEntries(fields.map(k=>[k,value[k]]));
   return reply({owner:user.id,membership:{...out,subscription_status:value.subscription_status}});
  }catch{return reply({error:'membership_unavailable'},503);}
 };
}
