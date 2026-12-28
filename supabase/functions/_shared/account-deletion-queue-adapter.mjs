// Server-only Supabase adapter. Never instantiate with a client/public key.
export function createDeletionQueue(db){
 const rpc=async(name,args={})=>{const {data,error}=await db.rpc(name,args);if(error)throw Error('deletion_queue_unavailable');return data;};
 return {
  claim:()=>rpc('claim_account_deletion_job_v1'),
  async stillOwned(j){
   const {data:policy,error:pError}=await db.from('account_deletion_worker_policy_v1').select('enabled').eq('singleton',true).maybeSingle();
   if(pError||policy?.enabled!==true)return false;
   const {data:row,error}=await db.from('account_deletion_jobs_v1').select('job_id,user_id,phase,claim_token,lease_until,needs_review').eq('job_id',j.job_id).maybeSingle();
   return !error&&row?.user_id===j.user_id&&row.phase===j.phase&&row.claim_token===j.claim_token&&!row.needs_review&&Date.parse(row.lease_until)>Date.now();
  },
  advance:(j,phase,email=null)=>rpc('advance_account_deletion_job_v1',{p_job_id:j.job_id,p_claim:j.claim_token,p_from:j.phase,p_to:phase,p_email:email}),
  defer:(j,code,review)=>rpc('defer_account_deletion_job_v1',{p_job_id:j.job_id,p_claim:j.claim_token,p_code:code,p_review:review}),
  beginEmail:j=>rpc('begin_account_deletion_email_v1',{p_job_id:j.job_id,p_claim:j.claim_token}),
  recordEmail:(j,id)=>rpc('record_account_deletion_email_v1',{p_job_id:j.job_id,p_claim:j.claim_token,p_provider_id:id}),
  recordDelivery:(id,recipient)=>rpc('record_account_deletion_delivery_v1',{p_provider_id:id,p_recipient:recipient}),
  finish:j=>rpc('finish_account_deletion_job_v1',{p_job_id:j.job_id,p_claim:j.claim_token})
 };
}
