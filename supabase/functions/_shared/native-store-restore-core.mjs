// Unwired server-only orchestration. The verify adapter MUST use the Apple
// signed server API response / authenticated Google Developer API and map
// the provider account binding to the server-authenticated Supabase user.
// Do not pass client-asserted status or a decoded unverified transaction.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const digest=/^[0-9a-f]{64}$/;
const dates=s=>typeof s==='string'&&Number.isFinite(Date.parse(s));
export function createStoreRestoreCore({verify,record,readMembership,now=Date.now}){
 for(const fn of [verify,record,readMembership,now])if(typeof fn!=='function')throw Error('store_adapter_required');
 return async function restore({userId,provider,proofs}){
  if(typeof userId!=='string'||!uuid.test(userId)||!['apple','google'].includes(provider)||!Array.isArray(proofs)||proofs.length<1||proofs.length>10||!proofs.every(x=>typeof x==='string'&&x.length>=1&&x.length<=16384))return {ok:false,code:'invalid_restore'};
  let restored=0,unavailable=0;
  for(const proof of new Set(proofs)){
   // The time is captured before the provider request to prevent a delayed
   // older response from overriding a newer authoritative observation.
   const observedAt=new Date(now()).toISOString();
   try{
    const v=await verify({provider,proof,userId});
    if(!v||v.provider!==provider||v.environment!=='production'||v.userId!==userId||!digest.test(v.purchaseKey??'')||
      typeof v.productId!=='string'||v.productId.length<1||v.productId.length>128||!['active','expired','revoked','pending'].includes(v.status)||!dates(v.accessUntil)){
     unavailable++;continue;
    }
    const result=await record({p_provider:provider,p_environment:v.environment,p_product:v.productId,p_purchase_key:v.purchaseKey,p_user:userId,p_status:v.status,p_access_until:v.accessUntil,p_observed_at:observedAt});
    if(result?.ok!==true){unavailable++;continue;}
    restored++;
   }catch{unavailable++;}
  }
  // Return a fresh resolved membership; a restored receipt is not itself
  // proof of current access (the observation may be expired or revoked).
  try{
   const m=await readMembership(userId);
   if(!m||typeof m.premium!=='boolean')throw Error('membership_unavailable');
   return {ok:unavailable===0,code:unavailable?'restore_incomplete':'restore_verified',restored,unavailable,premium:m.premium};
  }catch{return {ok:false,code:'membership_unavailable',restored,unavailable};}
 };
}
