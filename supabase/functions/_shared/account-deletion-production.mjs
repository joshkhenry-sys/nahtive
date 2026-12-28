import {createDeletionRuntime} from './account-deletion-runtime.mjs';
import {createDeletionQueue} from './account-deletion-queue-adapter.mjs';
import {createDeletionLocalBillingReader,createStripeDeletionReader,createDeletionBillingReconciler} from './account-deletion-billing.mjs';
import {createDeletionConsentReader,createStripeCancellationTransport,createDeletionSubscriptionCanceller} from './account-deletion-stripe-cancel.mjs';
import {createStripeAccountInventory,createDeletionStripeEvidence} from './account-deletion-stripe-evidence.mjs';
// Real server-side composition. All independent gates originate in the
// owner-controlled DB policy, job state, or authenticated provider API.
export function createProductionDeletionWorker({db,stripeKey,resendKey,resendFrom,fetchImpl=fetch}={}){
 const queue=createDeletionQueue(db);
 const rpc=async(name,args)=>{const {data,error}=await db.rpc(name,args);if(error)throw Error('worker_rpc_unavailable');return data;};
 const claimArgs=j=>({p_job:j.job_id,p_claim:j.claim_token});
 const readState=j=>rpc('account_deletion_runtime_state_v1',claimArgs(j));
 const bound=(s,j)=>s?.owner===j.user_id&&s.jobId===j.job_id;
 const readLocal=createDeletionLocalBillingReader(db);
 const stripe=createStripeDeletionReader({apiKey:stripeKey,liveMode:true,fetchImpl});
 const inventory=createStripeAccountInventory({apiKey:stripeKey,liveMode:true,fetchImpl});
 const readEvidence=createDeletionStripeEvidence({queue,readLocal,readState,inventory,
  readAdmissions:j=>rpc('account_deletion_billing_admissions_v1',{p_owner:j.user_id,...claimArgs(j)}),
  closeAdmission:(j,a)=>rpc('close_deletion_checkout_admission_v1',{p_owner:j.user_id,p_operation:a.operationId,p_provider:a.providerId})});
 const reconcile=createDeletionBillingReconciler({queue,readLocal,readEvidence,stripe});
 const cancel=createDeletionSubscriptionCanceller({enabled:true,queue,readLocal,readConsent:createDeletionConsentReader(db),readEvidence,stripe,
  transport:createStripeCancellationTransport({enabled:true,apiKey:stripeKey,liveMode:true,fetchImpl})});
 const gates=(s,j)=>bound(s,j)&&s.billingAdmissionVerified===true&&s.nativeStoreDisabled===true&&s.providerAdmissionsVerified===true&&s.retentionReviewed===true&&s.retentionDisclosed===true;
 async function admission(j){
  let s=await readState(j);
  if(!gates(s,j)||!await queue.stillOwned(j))return {owner:j.user_id,jobId:j.job_id};
  if(s.requestExists===true&&s.banned!==true&&j.phase==='preflight'){
   const {error}=await db.auth.admin.updateUserById(j.user_id,{ban_duration:'8760h'});
   if(error)return {owner:j.user_id,jobId:j.job_id};
   s=await readState(j);
  }
  return {owner:j.user_id,jobId:j.job_id,writeBarrierActive:gates(s,j)&&s.banned===true&&s.drained===true&&(s.requestExists===true||s.identityAbsent===true),
   sessionsRevoked:s?.sessionsRevoked===true,priorCheckpointVerified:s?.billingCheckpointVerified===true&&s.identityAbsent===true};
 }
 async function billing(j){
  const s=await readState(j);
  if(!gates(s,j))return {owner:j.user_id,billingResolved:false};
  if(s.identityAbsent===true&&s.billingCheckpointVerified===true&&j.phase==='ready_to_delete')return {owner:j.user_id,billingResolved:true};
  let b=await reconcile(j);
  if(!b.billingResolved&&j.phase==='preflight'){const c=await cancel(j);if(c.cancellationVerified)b=await reconcile(j);}
  if(!b.billingResolved)return b;
  return {owner:j.user_id,billingResolved:await rpc('record_account_deletion_billing_verified_v1',claimArgs(j))===true};
 }
 const run=createDeletionRuntime({enabled:true,db,billing,admission,
  providers:async j=>{const s=await readState(j);return {owner:j.user_id,jobId:j.job_id,providersReviewed:gates(s,j)};},
  retention:async j=>{const s=await readState(j);return {owner:j.user_id,jobId:j.job_id,retentionReviewed:gates(s,j),retentionDisclosed:gates(s,j)};},
  cleanup:async j=>{
   const voice=await rpc('clean_account_deletion_converse_v1',claimArgs(j));
   if(!bound(voice,j)||voice.converseResidualCleared!==true)return {owner:j.user_id,jobId:j.job_id,learningResidualCleared:false};
   return rpc('clean_account_deletion_learning_v1',claimArgs(j));
  },
  resend:{apiKey:resendKey,from:resendFrom,fetchImpl}});
 return run;
}
