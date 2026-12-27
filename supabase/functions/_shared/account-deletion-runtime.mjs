import {createAccountDeletionWorker} from './account-deletion-worker-core.mjs';
import {createDeletionQueue} from './account-deletion-queue-adapter.mjs';
import {createDeletionAuthAdapter} from './account-deletion-auth.mjs';
import {createDeletionDataReader} from './account-deletion-data.mjs';
import {createDeletionQuiescenceReader} from './account-deletion-quiescence.mjs';
import {createResendDeletionMailer} from './account-deletion-resend.mjs';
// Composition only. Evidence must come from implemented, trusted server
// adapters, not environment booleans, request fields, or hardcoded approvals.
export function createDeletionRuntime({enabled=false,db,billing,admission,providers,retention,cleanup,resend}={}){
 if(!enabled)return createAccountDeletionWorker();
 if(![billing,admission,providers,retention,cleanup].every(f=>typeof f==='function'))throw Error('release_evidence_required');
 const queue=createDeletionQueue(db);
 const readData=createDeletionDataReader({db,queue});
 const quiescence=createDeletionQuiescenceReader({db,queue});
 const mailer=createResendDeletionMailer({...resend,queue});
 const bound=(r,j)=>r?.owner===j.user_id&&r.jobId===j.job_id;
 async function evaluate(j,{identityAbsent=false}={}){
  const fail={owner:j.user_id,needsReview:false};
  if(!await queue.stillOwned(j))return fail;
  const a=await admission(j),p=await providers(j),r=await retention(j);
  if(![a,p,r].every(v=>bound(v,j))||a.writeBarrierActive!==true||a.sessionsRevoked!==true||p.providersReviewed!==true||r.retentionReviewed!==true)return fail;
  const b=await billing(j),q=await quiescence(j);
  if(b?.owner!==j.user_id||b.billingResolved!==true||q.known!==true||q.localQuiescent!==true)return fail;
  if(j.phase==='preflight'){const c=await cleanup(j);if(!bound(c,j)||c.learningResidualCleared!==true)return fail;}
  const d=await readData(j);
  if(b?.owner!==j.user_id||b.billingResolved!==true||q.known!==true||q.localQuiescent!==true||
     !d.known||d.identityAbsent!==identityAbsent||!d.storageCleared||!d.nonCascadeCleared||!await queue.stillOwned(j))return fail;
  const requestVerified=identityAbsent?d.associatedDataRemoved&&a.priorCheckpointVerified===true:d.requestExists;
  if(!requestVerified)return fail;
  return {owner:j.user_id,requestVerified,billingResolved:true,sessionsQuiescent:true,writeBarrierActive:true,
   storageCleared:true,nonCascadeCleared:true,providersReviewed:true,retentionReviewed:true,
   priorCheckpointVerified:identityAbsent&&a.priorCheckpointVerified===true};
 }
 const checks={prepare:evaluate,revalidate:evaluate,async verifyErasure(j){
  const d=await readData(j),r=await retention(j),p=await providers(j),a=await admission(j);
  return {owner:j.user_id,associatedDataRemoved:d.associatedDataRemoved===true&&bound(a,j)&&a.writeBarrierActive===true&&bound(p,j)&&p.providersReviewed===true,
   retentionDisclosed:bound(r,j)&&r.retentionReviewed===true&&r.retentionDisclosed===true};
 }};
 return createAccountDeletionWorker({enabled:true,queue,adapters:createDeletionAuthAdapter({admin:db.auth.admin,queue,checks,sendCompletion:mailer})});
}
