// Concrete Supabase Auth admin adapter, deliberately unregistered as an Edge
// endpoint. The independent billing, quiescence, write-barrier, storage,
// non-cascade and retention checks MUST be supplied by reviewed server code.
const validEmail=e=>typeof e==='string'&&e.length<=320&&/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(e);
const required=['requestVerified','billingResolved','sessionsQuiescent','writeBarrierActive','storageCleared','nonCascadeCleared','providersReviewed','retentionReviewed'];
const proven=(proof,j)=>proof?.owner===j.user_id&&required.every(k=>proof[k]===true);
const missing=e=>e?.status===404&&e?.code==='user_not_found';
export function createDeletionAuthAdapter({admin,queue,checks,sendCompletion}={}){
 if(!['getUserById','deleteUser'].every(k=>typeof admin?.[k]==='function')||typeof queue?.stillOwned!=='function'||!['prepare','revalidate','verifyErasure'].every(k=>typeof checks?.[k]==='function')||typeof sendCompletion!=='function')throw Error('verified_deletion_dependencies_required');
 const fail=(j,needsReview=false)=>({owner:j.user_id,needsReview});
 async function identity(j){
  const {data,error}=await admin.getUserById(j.user_id);
  if(error){if(missing(error))return null;throw Error('identity_lookup_unverified');}
  const user=data?.user;
  if(user?.id!==j.user_id)throw Error('identity_mismatch');
  return user;
 }
 const contact=u=>validEmail(u?.email)&&Number.isFinite(Date.parse(u.email_confirmed_at))?u.email:null;
 async function revalidate(j){
  if(j.phase!=='ready_to_delete'||!await queue.stillOwned(j))return fail(j);
  const u=await identity(j);
  if(u&&contact(u)!==j.completion_email)return fail(j,true);
  // Crash recovery after hard deletion: checks must prove independently that
  // prior verified preparation belongs to this exact durable job.
  const proof=await checks.revalidate(j,{identityAbsent:u===null});
  if(!proven(proof,j)||(!u&&proof.priorCheckpointVerified!==true))return fail(j,proof?.needsReview===true);
  return proof;
 }
 return {
  async prepare(j){
   if(j.phase!=='preflight'||!await queue.stillOwned(j))return fail(j);
   const u=await identity(j),email=contact(u);if(!email)return fail(j,true);
   const proof=await checks.prepare(j);
   if(!proven(proof,j))return fail(j,proof?.needsReview===true);
   // Re-read identity so a concurrent address change cannot send to a new
   // unverified recipient or an unrelated account.
   if(contact(await identity(j))!==email)return fail(j,true);
   return {...proof,completionEmail:email};
  },
  revalidate,
  async removeIdentity(j){
   const proof=await revalidate(j);
   if(!proven(proof,j)||!await queue.stillOwned(j))return {owner:j.user_id,absent:false};
   const before=await identity(j);
   if(before===null)return {owner:j.user_id,absent:proof.priorCheckpointVerified===true};
   if(contact(before)!==j.completion_email||!await queue.stillOwned(j))return {owner:j.user_id,absent:false};
   // Hard deletion, never soft-delete. The independently reviewed write
   // barrier must remain active across this irreversible operation.
   const {error}=await admin.deleteUser(j.user_id,false);
   if(error&&!missing(error))return {owner:j.user_id,absent:false};
   return {owner:j.user_id,absent:(await identity(j))===null};
  },
  async verifyErasure(j){
   if(j.phase!=='identity_removed'||!await queue.stillOwned(j)||(await identity(j))!==null)return fail(j);
   const proof=await checks.verifyErasure(j);
   return {owner:j.user_id,identityAbsent:true,associatedDataRemoved:proof?.owner===j.user_id&&proof.associatedDataRemoved===true,retentionDisclosed:proof?.owner===j.user_id&&proof.retentionDisclosed===true,needsReview:proof?.needsReview===true};
  },
  sendCompletion
 };
}
