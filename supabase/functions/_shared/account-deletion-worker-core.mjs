// Deliberately NOT a deployed Edge endpoint. Worker requires verified server-only
// adapters and a disabled-by-default database policy. No browser input is accepted.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const phases=new Set(['preflight','ready_to_delete','identity_removed','verified']);
const proofs=['requestVerified','billingResolved','sessionsQuiescent','writeBarrierActive','storageCleared','nonCascadeCleared','providersReviewed','retentionReviewed'];
const validEmail=e=>typeof e==='string'&&e.length<=320&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const bound=(v,j)=>v?.owner===j.user_id;
const shape=j=>j&&uuid.test(j.job_id)&&uuid.test(j.user_id)&&uuid.test(j.claim_token)&&phases.has(j.phase)&&Number.isFinite(Date.parse(j.lease_until))&&Date.parse(j.lease_until)>Date.now();
const secureProof=(v,j)=>bound(v,j)&&proofs.every(k=>v[k]===true);
const result=(status)=>({status}); // never emit user IDs, emails, or exceptions
export function createAccountDeletionWorker({enabled=false,queue,adapters}={}){
 const requiredQueue=['claim','stillOwned','advance','defer','finish'];
 const requiredAdapters=['prepare','revalidate','removeIdentity','verifyErasure','sendCompletion'];
 if(enabled&&(!requiredQueue.every(k=>typeof queue?.[k]==='function')||!requiredAdapters.every(k=>typeof adapters?.[k]==='function')))throw Error('verified_adapters_required');
 return async function runOne(){
  if(!enabled)return result('disabled');
  let j;try{j=await queue.claim();}catch{return result('queue_unavailable');}
  if(j===null)return result('idle');
  if(!shape(j))return result('invalid_claim');
  const owned=()=>queue.stillOwned(j);
  const advance=(phase,email=null)=>queue.advance(j,phase,email);
  const defer=(code,review=false)=>queue.defer(j,code,review);
  const pause=async(code,review=false)=>{try{if(await owned())await defer(code,review);}catch{}return result(review?'needs_review':'retry');};
  try{
   if(!await owned())return result('lease_lost');
   if(j.phase==='preflight'){
    // Adapter must derive all billing and account data server-side, verify request
    // ownership, freeze unsafe writes, reconcile/clear personal data and preserve
    // only necessary records before returning proof. No cancellation alone creates a job.
    const proof=await adapters.prepare(j);
    if(!secureProof(proof,j)||!validEmail(proof.completionEmail))return pause('preflight_unverified',proof?.needsReview===true);
    if(!await owned())return result('lease_lost');
    return result(await advance('ready_to_delete',proof.completionEmail)?'advanced':'lease_lost');
   }
   if(!validEmail(j.completion_email))return pause('worker_error',true);
   if(j.phase==='ready_to_delete'){
    // Do not delete merely because a previous pass said it was safe. For retry after
    // Auth was already removed, the trusted adapter must verify absence and durable proof.
    const proof=await adapters.revalidate(j);
    if(!secureProof(proof,j))return pause('preflight_unverified',proof?.needsReview===true);
    if(!await owned())return result('lease_lost');
    const removal=await adapters.removeIdentity(j);
    if(!bound(removal,j)||removal.absent!==true)return pause('identity_unverified');
    if(!await owned())return result('lease_lost');
    return result(await advance('identity_removed')?'advanced':'lease_lost');
   }
   if(j.phase==='identity_removed'){
    const verification=await adapters.verifyErasure(j);
    if(!bound(verification,j)||verification.identityAbsent!==true||verification.associatedDataRemoved!==true||verification.retentionDisclosed!==true)return pause('erasure_unverified',verification?.needsReview===true);
    if(!await owned())return result('lease_lost');
    return result(await advance('verified')?'advanced':'lease_lost');
   }
   // This phase persists across Auth deletion. Use the stable job id as the
   // notification idempotency key. The adapter must implement delivery deduplication.
   const delivery=await adapters.sendCompletion(j,{idempotencyKey:j.job_id});
   if(!bound(delivery,j)||delivery.delivered!==true)return pause('notification_unverified',delivery?.needsReview===true);
   if(!await owned())return result('lease_lost');
   return result(await queue.finish(j)?'complete':'lease_lost');
  }catch{return pause('worker_error');}
 };
}
