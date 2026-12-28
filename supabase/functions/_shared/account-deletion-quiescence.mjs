// Service-only observational snapshot, not an authorization or write barrier.
// Never cancel ongoing work or interpret time expiry as provider settlement.
// The worker still needs a durable admission fence and independent proof that
// session revocation and remote audio/provider costs have been reconciled.
export function createDeletionQuiescenceReader({db,queue,now=Date.now}={}){
 if(typeof db?.from!=='function'||typeof queue?.stillOwned!=='function')throw Error('quiescence_dependencies_required');
 return async job=>{
  const result=(known,localQuiescent=false)=>({owner:job.user_id,known,localQuiescent});
  try{
   if(!await queue.stillOwned(job))return result(false);
   const iso=new Date(now()).toISOString();
   const count=(table,field)=>db.from(table).select(field,{count:'exact',head:true}).eq('user_id',job.user_id);
   const checks=await Promise.all([
    count('lesson_generation_requests','request_id').eq('status','pending'),
    count('lesson_voice_sessions_v1','id').gt('expires_at',iso),
    count('converse_live_leases_v1','id').neq('state','closed'),
    count('converse_live_leases_v1','id').not('uncertain_at','is',null)
   ]);
   if(checks.some(c=>c.error||!Number.isSafeInteger(c.count)||c.count<0)||!await queue.stillOwned(job))return result(false);
   return result(true,checks.every(c=>c.count===0));
  }catch{return result(false);}
 };
}
