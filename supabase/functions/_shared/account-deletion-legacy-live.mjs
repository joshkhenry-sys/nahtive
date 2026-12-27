// Owner is derived by server Auth verification; operation ID is server generated.
// Retain any ambiguous start/response. Only an exact provider terminal event
// observed on the authenticated sideband can clear the admission.
export function createLegacyLiveAdmission({rpc,owner,operationId,mode}={}){
 if(typeof rpc!=='function'||!owner||!operationId||!['lesson','assessment'].includes(mode))throw Error('legacy_admission_dependencies');
 let admitted=false,bound=null;
 const args={p_owner:owner,p_operation:operationId};
 const call=async(name,extra)=>{try{return await rpc(name,{...args,...extra})===true;}catch{return false;}};
 return {
  async reserve(){if(admitted)return false;admitted=await call('begin_deletion_legacy_live_v1',{p_mode:mode});return admitted;},
  async bind(providerId){
   if(!admitted||typeof providerId!=='string'||!providerId||providerId.length>256||bound&&bound!==providerId)return false;
   if(!await call('bind_deletion_legacy_live_v1',{p_provider:providerId}))return false;
   bound=providerId;return true;
  },
  async observeTerminal(event){
   if(!bound||event?.type!=='session.closed'||event?.session?.id!==bound)return false;
   return call('finish_deletion_legacy_live_v1',{p_provider:bound});
  }
 };
}
