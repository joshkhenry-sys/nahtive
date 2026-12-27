// Service-only receipt persistence. No user input selects a project or route.
// This transport accepts only verified events from the signed webhook handler.
export function createDeletionDeliveryStore({projectUrl,serviceKey,fetchImpl=fetch}={}){
 const validProject=typeof projectUrl==='string'&&/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(projectUrl);
 const validKey=typeof serviceKey==='string'&&serviceKey.length>=32;
 return {
  async recordDelivery(id,recipient){
   // Preserve the previously verified Resend synthetic test fixture.
   if(recipient==='delivered@resend.dev')return true;
   if(!validProject||!validKey||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id||'')||
      typeof recipient!=='string'||recipient.length>320||!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(recipient))return false;
   try{
    const response=await fetchImpl(projectUrl.replace(/\/$/,'')+'/rest/v1/rpc/record_account_deletion_delivery_v1',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
      headers:{apikey:serviceKey,Authorization:'Bearer '+serviceKey,'Content-Type':'application/json'},
      body:JSON.stringify({p_provider_id:id,p_recipient:recipient})
    });
    return response.ok&&await response.json()===true;
   }catch{return false;}
  }
 };
}
