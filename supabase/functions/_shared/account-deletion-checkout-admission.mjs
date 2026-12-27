// Only called after the live endpoint authenticates the user with Auth.
// Record admission before Stripe can create a session and persist the exact
// provider receipt before returning its URL. Ambiguous attempts stay in the
// deletion ledger; normal customers may retry without being locked out.
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const objId=x=>typeof x==='string'?x:x?.id;
export function createCheckoutAdmission({db,makeId=()=>crypto.randomUUID()}={}){
 if(typeof db?.rpc!=='function')throw Error('BILLING_ADMISSION_UNAVAILABLE');
 const rpc=async(name,args)=>{const {data,error}=await db.rpc(name,args);if(error)throw Error('BILLING_ADMISSION_UNAVAILABLE');return data;};
 return async function admit({owner,kind,customer,create}){
  if(!UUID.test(owner||'')||!['checkout','portal'].includes(kind)||typeof create!=='function')throw Error('BILLING_ADMISSION_UNAVAILABLE');
  const operation=makeId();
  if(!UUID.test(operation))throw Error('BILLING_ADMISSION_UNAVAILABLE');
  if(!await rpc('begin_deletion_checkout_admission_v1',{p_owner:owner,p_operation:operation,p_kind:kind}))throw Error('BILLING_DELETION_PENDING');
  // Idempotency key is server-generated, never supplied by the browser.
  const session=await create({operation,idempotencyKey:'nahtive-billing/'+operation});
  const pattern=kind==='checkout'?/^cs_live_[A-Za-z0-9]{8,240}$/:/^bps_[A-Za-z0-9_]{8,240}$/;
  let url;
  try{url=new URL(session?.url);}catch{throw Error('BILLING_ADMISSION_UNAVAILABLE');}
  if(!pattern.test(session?.id||'')||session?.livemode!==true||url.protocol!=='https:'||
     (kind==='checkout'&&(session.object!=='checkout.session'||session.client_reference_id!==owner))||
     (kind==='portal'&&(session.object!=='billing_portal.session'||objId(session.customer)!==customer))||
     (kind==='checkout'&&customer&&objId(session.customer)!==customer))throw Error('BILLING_ADMISSION_UNAVAILABLE');
  if(await rpc('record_deletion_checkout_admission_v1',{p_owner:owner,p_operation:operation,p_provider:session.id})!==true)throw Error('BILLING_ADMISSION_UNAVAILABLE');
  return session;
 };
}
