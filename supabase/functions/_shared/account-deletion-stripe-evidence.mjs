// Read the complete bounded Stripe account inventory by exact authenticated
// owner reference (never email). Ambiguous historical records, portal sessions,
// disputes, pending payments and unknown pagination block automatic deletion.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const objId=v=>typeof v==='string'?v:v?.id;
const id=(v,p)=>typeof v==='string'&&v.startsWith(p)&&/^[A-Za-z0-9_]{5,255}$/.test(v);
const terminalSession=x=>x.status==='expired'||(x.status==='complete'&&['paid','no_payment_required'].includes(x.payment_status));
export function createStripeAccountInventory({apiKey,liveMode,fetchImpl=fetch,maxPages=20}={}){
 if(typeof liveMode!=='boolean'||typeof apiKey!=='string'||!apiKey.startsWith(liveMode?'rk_live_':'rk_test_')||!Number.isInteger(maxPages)||maxPages<1||maxPages>50)throw Error('restricted_stripe_key_required');
 async function list(path,prefix,filters={}){
  const seen=new Set(),rows=[];let cursor;
  for(let page=0;page<maxPages;page++){
   const url=new URL('https://api.stripe.com/v1/'+path);
   url.search=new URLSearchParams({limit:'100',...filters,...(cursor?{starting_after:cursor}:{})}).toString();
   const response=await fetchImpl(url,{method:'GET',redirect:'error',signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+apiKey,'Stripe-Version':'2026-12-16.endive'}});
   if(!response.ok)throw Error('stripe_inventory_unavailable');
   const value=await response.json();
   if(value?.object!=='list'||typeof value.has_more!=='boolean'||!Array.isArray(value.data)||value.data.length>100)throw Error('stripe_inventory_invalid');
   for(const row of value.data){
    if(!id(row?.id,prefix)||seen.has(row.id)||row.livemode!==liveMode||(filters.customer&&objId(row.customer)!==filters.customer))throw Error('stripe_inventory_mismatch');
    seen.add(row.id);rows.push(row);
   }
   if(!value.has_more)return rows;
   if(!value.data.length)throw Error('stripe_inventory_incomplete');
   cursor=value.data.at(-1).id;
  }
  throw Error('stripe_inventory_limit');
 }
 return {
  allCheckout:()=>list('checkout/sessions','cs_'),
  allSubscriptions:()=>list('subscriptions','sub_',{status:'all'}),
  paymentIntents:customer=>list('payment_intents','pi_',{customer}),
  charges:customer=>list('charges','ch_',{customer}),
  schedules:customer=>list('subscription_schedules','sub_sched_',{customer})
 };
}
export function createDeletionStripeEvidence({queue,readLocal,readState,readAdmissions,closeAdmission,inventory}={}){
 return async function readEvidence(j){
  const fail={owner:j.user_id,jobId:j.job_id};
  if(!uuid.test(j.user_id||'')||!uuid.test(j.job_id||''))return fail;
  try{
   if(!await queue.stillOwned(j))return fail;
   const state=await readState(j),local=await readLocal(j),ledger=await readAdmissions(j);
   if(state?.owner!==j.user_id||state.jobId!==j.job_id||state.billingAdmissionVerified!==true||state.nativeStoreDisabled!==true||
    state.retentionReviewed!==true||state.requestExists!==true||local?.owner!==j.user_id||!Array.isArray(local.records)||
    ledger?.owner!==j.user_id||ledger.jobId!==j.job_id||ledger.requestExists!==true||!Array.isArray(ledger.admissions))return fail;
   if(local.records.some(r=>r.user_id!==j.user_id||r.founder===true))return fail;
   // An already issued portal URL or unrecorded request is not terminal by time.
   if(ledger.admissions.some(a=>a.kind!=='checkout'||!id(a.providerId,'cs_')||!uuid.test(a.operationId||'')))return fail;
   const [sessions,subs]=await Promise.all([inventory.allCheckout(),inventory.allSubscriptions()]);
   const ownedSessions=sessions.filter(s=>s.client_reference_id===j.user_id);
   const ownedSubIds=new Set(ownedSessions.map(s=>objId(s.subscription)).filter(Boolean));
   const ownedSubs=subs.filter(s=>s.metadata?.user_id===j.user_id||ownedSubIds.has(s.id));
   const customers=new Set([...local.records.map(r=>r.stripe_customer_id),...ownedSessions.map(s=>objId(s.customer)),...ownedSubs.map(s=>objId(s.customer))].filter(x=>x!=null));
   const localSubs=new Set(local.records.map(r=>r.stripe_subscription_id).filter(x=>x!=null));
   if(customers.size>1||localSubs.size>1||!Array.from(customers).every(x=>id(x,'cus_'))||!Array.from(localSubs).every(x=>ownedSubs.some(s=>s.id===x)))return fail;
   if(ownedSessions.some(s=>!terminalSession(s))||ownedSubs.some(s=>s.metadata?.user_id&&s.metadata.user_id!==j.user_id))return fail;
   for(const a of ledger.admissions){
    const s=ownedSessions.find(v=>v.id===a.providerId&&v.metadata?.nahtive_operation_id===a.operationId);
    if(!s||!terminalSession(s)||await closeAdmission(j,a)!==true)return fail;
   }
   if(!await queue.stillOwned(j))return fail;
   const base={...fail,checkoutFenceActive:true,checkoutInventoryComplete:true,storeBillingResolved:true,retentionReviewed:true};
   if(!customers.size){
    // Global absence is meaningful only when all subscription/checkout objects
    // are attributable. Unowned/manual/imported records require review.
    if(ownedSubs.length||ownedSessions.some(s=>s.status==='complete')||sessions.some(s=>!uuid.test(s.client_reference_id||''))||
       subs.some(s=>!uuid.test(s.metadata?.user_id||'')&&!sessions.some(x=>objId(x.subscription)===s.id&&uuid.test(x.client_reference_id||''))))return fail;
    return {...base,noStripeHistoryVerified:true,riskReconciled:true,pendingPaymentAttemptsResolved:true};
   }
   const customer=[...customers][0];
   if(!ownedSubs.some(s=>objId(s.customer)===customer)&&!ownedSessions.some(s=>objId(s.customer)===customer))return fail;
   if(sessions.some(s=>objId(s.customer)===customer&&(s.client_reference_id!==j.user_id||!terminalSession(s)))||
      subs.some(s=>objId(s.customer)===customer&&!ownedSubs.some(x=>x.id===s.id)))return fail;
   const [payments,charges,schedules]=await Promise.all([inventory.paymentIntents(customer),inventory.charges(customer),inventory.schedules(customer)]);
   if(payments.some(p=>!['succeeded','canceled'].includes(p.status))||charges.some(c=>!['succeeded','failed'].includes(c.status)||c.disputed!==false||c.amount_refunded!==0)||
      schedules.some(s=>!['completed','released','canceled'].includes(s.status)))return fail;
   if(!await queue.stillOwned(j))return fail;
   return {...base,customerId:customer,customerOwnershipVerified:true,riskReconciled:true,pendingPaymentAttemptsResolved:true};
  }catch{return fail;}
 };
}
