// Server-only, read-only. Unknown schema, retained usage, ambiguous storage and
// stale claims block deletion. An empty inventory is necessary, not sufficient.
export function createDeletionDataReader({db,queue}={}){
 if(typeof db?.rpc!=='function'||typeof queue?.stillOwned!=='function')throw Error('data_inventory_dependencies_required');
 return async job=>{
  const fail={owner:job.user_id,known:false};
  try{
   if(!await queue.stillOwned(job))return fail;
   const {data,error}=await db.rpc('account_deletion_data_inventory_v1',{p_job_id:job.job_id,p_claim:job.claim_token});
   if(error||data?.owner!==job.user_id||data.jobId!==job.job_id||data.schemaKnown!==true||
      !['cascadeRows','residualRows','storageRows'].every(k=>Number.isSafeInteger(data[k])&&data[k]>=0)||
      typeof data.identityAbsent!=='boolean'||typeof data.requestExists!=='boolean'||!await queue.stillOwned(job))return fail;
   return {owner:job.user_id,known:true,requestExists:data.requestExists,identityAbsent:data.identityAbsent,
    storageCleared:data.storageRows===0,nonCascadeCleared:data.residualRows===0,
    associatedDataRemoved:data.identityAbsent&&!data.requestExists&&data.cascadeRows===0&&data.residualRows===0&&data.storageRows===0};
  }catch{return fail;}
 };
}
