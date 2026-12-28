// Server-only staged cancellation adapter. Never register a public endpoint.
// Explicit versioned deletion consent, exact owner, a durable job lease and
// independent reconciliation evidence are all mandatory.
const POLICY='delete-web-cancel-now-v1';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const id=(v,p)=>typeof v==='string'&&v.startsWith(p)&&/^[A-Za-z0-9_]{5,255}$/.test(v);
const objId=v=>typeof v==='string'?v:v?.id;
const terminal=new Set(['canceled','incomplete_expired']);
const actionable=new Set(['active','trialing','past_due','unpaid','paused','incomplete']);
const version='2026-12-16.endive';
export const BILLING_CONSENT_VERSION=POLICY;
export function createDeletionConsentReader(db){
 if(typeof db?.from!=='function')throw Error('consent_database_required');
 return async j=>{
  const {data,error}=await db.from('account_deletion_requests_v1').select('user_id,requested_at,billing_consent_version').eq('user_id',j.user_id).maybeSingle();
  if(error)throw Error('consent_unavailable');
  return data;
 };
}

// Deliberately requires a separate restricted cancellation key and opt-in.
// An API error or ambiguous response never becomes a successful cancellation.
export function createStripeCancellationTransport({enabled=false,apiKey,liveMode,fetchImpl=fetch}={}){
 if(!enabled)return {cancel:async()=>{throw Error('cancellation_disabled')}};
 if(typeof liveMode!=='boolean'||typeof apiKey!=='string'||!apiKey.startsWith(liveMode?'rk_live_':'rk_test_'))throw Error('restricted_cancellation_key_required');
 async function get(customer,subscription){
  if(!id(customer,'cus_')||!id(subscription,'sub_'))throw Error('stripe_mapping_invalid');
  const url=new URL('https://api.stripe.com/v1/subscriptions/'+encodeURIComponent(subscription));
  const headers={Authorization:'Bearer '+apiKey,'Stripe-Version':version};
  const r=await fetchImpl(url,{method:'GET',headers,redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error('stripe_subscription_unavailable');
  const s=await r.json();
  if(s?.object!=='subscription'||s.id!==subscription||objId(s.customer)!==customer||s.livemode!==liveMode)throw Error('stripe_subscription_unbound');
  return {s,url,headers};
 }
 return {async cancel({customer,subscription,owner,stillAuthorized}){
  if(!uuid.test(owner||'')||typeof stillAuthorized!=='function')throw Error('cancellation_authorization_missing');
  const {s,url,headers}=await get(customer,subscription);
  if(s.metadata?.user_id&&s.metadata.user_id!==owner)throw Error('stripe_subscription_unbound');
  if(s.schedule!=null)throw Error('stripe_schedule_unresolved');
  if(terminal.has(s.status))return {terminal:true,changed:false};
  if(!actionable.has(s.status)||!await stillAuthorized())throw Error('cancellation_authorization_lost');
  // No new final invoice, no proration credit and no refund API call.
  url.search=new URLSearchParams({invoice_now:'false',prorate:'false'}).toString();
  const res=await fetchImpl(url,{method:'DELETE',headers,redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!res.ok)throw Error('stripe_cancel_unverified');
  const result=await res.json();
  if(result?.object!=='subscription'||result.id!==subscription||objId(result.customer)!==customer||result.livemode!==liveMode||result.status!=='canceled')throw Error('stripe_cancel_unverified');
  const verified=(await get(customer,subscription)).s;
  if(verified.status!=='canceled'||(verified.metadata?.user_id&&verified.metadata.user_id!==owner))throw Error('stripe_cancel_unverified');
  return {terminal:true,changed:true};
 }};
}

// Only cancels the single locally bound web subscription. No cancel-by-email,
// bulk cancellations, schedule cancellation, invoice mutation or refund. The
// normal billing reconciliation is rerun after this separate operation.
export function createDeletionSubscriptionCanceller({enabled=false,queue,readLocal,readConsent,readEvidence,stripe,transport}={}){
 if(enabled&&(!['stillOwned'].every(k=>typeof queue?.[k]==='function')||![readLocal,readConsent,readEvidence].every(v=>typeof v==='function')||!['subscriptions','checkoutSessions','invoices','pendingInvoiceItems'].every(k=>typeof stripe?.[k]==='function')||typeof transport?.cancel!=='function'))throw Error('verified_cancellation_dependencies_required');
 return async job=>{
  const fail=(code,needsReview=false)=>({owner:job?.user_id,cancellationVerified:false,code,needsReview});
  const ok=(changed=false)=>({owner:job.user_id,cancellationVerified:true,changed});
  if(!enabled)return fail('cancellation_disabled');
  if(!uuid.test(job?.user_id||'')||!uuid.test(job?.job_id||'')||job.phase!=='preflight'||!Number.isFinite(Date.parse(job.requested_at)))return fail('invalid_job',true);
  try{
   const consentOk=c=>c?.user_id===job.user_id&&c.billing_consent_version===POLICY&&Date.parse(c.requested_at)===Date.parse(job.requested_at);
   const evidenceOk=e=>e?.owner===job.user_id&&e.jobId===job.job_id&&e.checkoutFenceActive===true&&e.checkoutInventoryComplete===true&&e.storeBillingResolved===true&&e.riskReconciled===true&&e.pendingPaymentAttemptsResolved===true&&e.retentionReviewed===true;
   if(!await queue.stillOwned(job)||!consentOk(await readConsent(job)))return fail('deletion_consent_unverified',true);
   const local=await readLocal(job),e=await readEvidence(job);
   if(local?.owner!==job.user_id||!Array.isArray(local.records)||local.records.length>2||local.records.some(r=>r?.user_id!==job.user_id||r.founder===true))return fail('protected_or_unbound',true);
   if(!evidenceOk(e))return fail('cancellation_preflight_incomplete');
   const customerIds=new Set(local.records.map(r=>r.stripe_customer_id).filter(x=>x!=null)),subIds=new Set(local.records.map(r=>r.stripe_subscription_id).filter(x=>x!=null));
   if(customerIds.size===0&&subIds.size===0)return fail('no_linked_subscription'); // regular read-only reconciliation handles free accounts
   if(customerIds.size!==1||subIds.size!==1)return fail('billing_mapping_conflict',true);
   const customer=[...customerIds][0],subscription=[...subIds][0];
   if(!id(customer,'cus_')||!id(subscription,'sub_')||e.customerId!==customer||e.customerOwnershipVerified!==true)return fail('customer_ownership_unverified',true);
   const [subs,sessions,invoices,items]=await Promise.all([stripe.subscriptions(customer),stripe.checkoutSessions(customer),stripe.invoices(customer),stripe.pendingInvoiceItems(customer)]);
   if(![subs,sessions,invoices,items].every(Array.isArray))return fail('billing_inventory_invalid');
   const target=subs.find(s=>s.id===subscription);
   if(!target||subs.some(s=>objId(s.customer)!==customer||(s.metadata?.user_id&&s.metadata.user_id!==job.user_id)))return fail('subscription_unbound',true);
   // Stripe cancellation can affect collection of the customer's other invoices.
   // Do not cancel if another subscription, open checkout, pending item or
   // outstanding invoice needs reconciliation.
   if(subs.some(s=>s.schedule!=null||(s.id!==subscription&&!terminal.has(s.status))))return fail('multiple_or_scheduled_subscriptions',true);
   if(sessions.some(s=>objId(s.customer)!==customer||(s.client_reference_id&&s.client_reference_id!==job.user_id)||!['expired','complete'].includes(s.status)||(s.status==='complete'&&!['paid','no_payment_required'].includes(s.payment_status))))return fail('checkout_unsettled');
   if(invoices.some(i=>objId(i.customer)!==customer||!['paid','void','uncollectible'].includes(i.status)||i.amount_remaining!==0))return fail('invoice_unsettled');
   if(items.length)return fail('pending_invoice_items');
   const stillAuthorized=async()=>{
    if(!await queue.stillOwned(job)||!consentOk(await readConsent(job)))return false;
    const fresh=await readEvidence(job),next=await readLocal(job);
    return evidenceOk(fresh)&&fresh.customerId===customer&&fresh.customerOwnershipVerified===true&&next?.owner===job.user_id&&Array.isArray(next.records)&&next.records.length===local.records.length&&next.records.every(r=>r.user_id===job.user_id&&r.founder!==true&&(r.stripe_customer_id==null||r.stripe_customer_id===customer)&&(r.stripe_subscription_id==null||r.stripe_subscription_id===subscription))&&next.records.some(r=>r.stripe_subscription_id===subscription)&&next.records.some(r=>r.stripe_customer_id===customer);
   };
   if(!await stillAuthorized())return fail('cancellation_authorization_lost');
   if(terminal.has(target.status))return ok(false);
   if(!actionable.has(target.status))return fail('subscription_status_unknown',true);
   const result=await transport.cancel({customer,subscription,owner:job.user_id,stillAuthorized});
   return result?.terminal===true&&await queue.stillOwned(job)?ok(result.changed===true):fail('stripe_cancel_unverified');
  }catch{return fail('stripe_cancel_unverified');}
 };
}
