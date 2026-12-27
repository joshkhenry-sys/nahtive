// Explicit authenticated intake followed by global sign-out using the same
// caller JWT. The token never enters the queue, database, logs or email.
const validReceipt=r=>r&&typeof r.available==='boolean'&&r.pending===true&&typeof r.requested_at==='string'&&Number.isFinite(Date.parse(r.requested_at));
export function createAccountDeletionRequest({identify,submit,revoke}={}){
 if(![identify,submit,revoke].every(f=>typeof f==='function'))throw Error('request_dependencies_required');
 const headers={'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS'};
 const reply=(status,value)=>new Response(JSON.stringify(value),{status,headers});
 return async request=>{
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(request.method!=='POST')return reply(405,{error:'method_not_allowed'});
  const authorization=request.headers.get('Authorization')||'';
  if(!authorization.startsWith('Bearer ')||authorization.length>12000)return reply(401,{error:'sign_in_required'});
  const token=authorization.slice(7);
  try{
   const body=await request.json();
   if(body?.p_confirmation!=='DELETE'||body?.p_billing_consent!=='delete-web-cancel-now-v1')return reply(400,{error:'confirmation_required'});
   const user=await identify(token);
   if(!user?.id)return reply(401,{error:'sign_in_required'});
   const receipt=await submit(token);
   if(!validReceipt(receipt))return reply(503,{error:'request_unavailable'});
   // Receipt was durably committed. Revocation failure must not turn it into
   // a falsely failed request or permit the worker to skip session checks.
   let sessionsRevoked=false;
   try{sessionsRevoked=await revoke(token)===true;}catch{}
   return reply(200,{...receipt,sessionsRevoked});
  }catch{return reply(503,{error:'request_unavailable'});}
 };
}
