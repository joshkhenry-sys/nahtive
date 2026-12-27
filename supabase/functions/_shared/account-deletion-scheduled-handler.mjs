export function createScheduledDeletionHandler({verify,ready,build,checkConfiguration}={}){
 if(![verify,ready,build].every(f=>typeof f==='function'))throw Error('scheduler_dependencies_required');
 const reply=(status,code)=>new Response(JSON.stringify({status:code}),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
 const allowed=new Set(['disabled','idle','advanced','complete','queue_unavailable','invalid_claim','lease_lost','needs_review','retry']);
 return async req=>{
  if(req.method!=='POST')return reply(405,'method_not_allowed');
  const token=req.headers.get('x-nahtive-worker-token')||'';
  if(!/^[a-f0-9]{64}$/.test(token))return reply(401,'unauthorized');
  try{
   if(!await verify(token))return reply(401,'unauthorized');
   if(Number(req.headers.get('content-length')||0)>64)return reply(400,'unexpected_body');
   const body=await req.text();
   if(body.trim()!==''&&body.trim()!=='{}')return reply(400,'unexpected_body');
   if(!await ready()){
    if(typeof checkConfiguration==='function'){
     const c=await checkConfiguration();
     const ready=c===true||c?.configured===true;
     const allowed=new Set(['restricted_key','resend','subscriptions','checkout_sessions','invoices','invoice_items','payment_intents','charges','subscription_schedules']);
     const missing=Array.isArray(c?.missing)?c.missing.filter(x=>allowed.has(x)):[];
     const failures=Array.isArray(c?.failures)?c.failures.filter(x=>missing.includes(x?.name)&&typeof x?.reason==='string'&&/^(http_[1-5][0-9]{2}|invalid_list_or_mode|transport_or_parse)$/.test(x.reason)).map(({name,reason})=>({name,reason})):[];
     return new Response(JSON.stringify({status:ready?'disabled_configuration_present':'disabled_configuration_missing',missing,failures}),{status:200,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
    }
    return reply(200,'disabled');
   }
   const run=await build();
   const r=await run();
   return reply(200,allowed.has(r?.status)?r.status:'retry');
  }catch{return reply(503,'worker_unavailable');}
 };
}
