// Read-only Stripe preflight. Never cancel, charge, refund, delete, or match by
// email. This is not proof that checkout/session fences are installed.
// The caller must independently derive the durable job-bound evidence.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const id=(v,p)=>typeof v==='string'&&v.startsWith(p)&&/^[A-Za-z0-9_]{5,255}$/.test(v);
// Concrete data adapter: a service-role connection only, no browser input.
export function createDeletionLocalBillingReader(db){
 if(typeof db?.from!=='function')throw Error('billing_database_required');
 return async job=>{
  const sources=[['billing_entitlements','user_id,founder,stripe_customer_id,stripe_subscription_id,subscription_status'],['learner_memberships','user_id,plan,stripe_customer_id,stripe_subscription_id,status']];
  const results=await Promise.all(sources.map(([table,fields])=>db.from(table).select(fields).eq('user_id',job.user_id).maybeSingle()));
  if(results.some(r=>r.error||r.data&&r.data.user_id!==job.user_id))throw Error('local_billing_unverified');
  return {owner:job.user_id,records:results.flatMap(r=>r.data?[r.data]:[])};
 };
}
const terminal=new Set(['canceled','incomplete_expired']);
const settled=new Set(['paid','void','uncollectible']);
const objectId=v=>typeof v==='string'?v:v?.id;
const version='2026-12-16.endive';

export function createStripeDeletionReader({apiKey,liveMode,fetchImpl=fetch,maxPages=20}={}){
 if(typeof apiKey!=='string'||typeof liveMode!=='boolean'||!apiKey.startsWith(liveMode?'rk_live_':'rk_test_')||!Number.isInteger(maxPages)||maxPages<1||maxPages>50)throw Error('restricted_stripe_reader_required');
 async function list(path,customer,params,resourcePrefix){
  if(!id(customer,'cus_'))throw Error('billing_customer_invalid');
  const items=[],seen=new Set();
  let cursor;
  for(let page=0;page<maxPages;page++){
   const url=new URL('https://api.stripe.com/v1/'+path);
   url.search=new URLSearchParams({customer,limit:'100',...params,...(cursor?{starting_after:cursor}:{})}).toString();
   const r=await fetchImpl(url,{method:'GET',redirect:'error',signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+apiKey,'Stripe-Version':version}});
   if(!r.ok)throw Error('billing_provider_unavailable');
   const data=await r.json();
   if(data?.object!=='list'||!Array.isArray(data.data)||data.data.length>100||typeof data.has_more!=='boolean')throw Error('billing_provider_invalid');
   for(const record of data.data){
    if(!id(record?.id,resourcePrefix)||seen.has(record.id)||objectId(record.customer)!==customer||record.livemode!==liveMode)throw Error('billing_object_unbound');
    seen.add(record.id);items.push(record);
   }
   if(!data.has_more)return items;
   if(!data.data.length)throw Error('billing_pagination_invalid');
   cursor=data.data.at(-1).id;
  }
  throw Error('billing_inventory_incomplete');
 }
 return {
  subscriptions:customer=>list('subscriptions',customer,{status:'all'},'sub_'),
  checkoutSessions:customer=>list('checkout/sessions',customer,{},'cs_'),
  invoices:customer=>list('invoices',customer,{},'in_'),
  pendingInvoiceItems:customer=>list('invoiceitems',customer,{pending:'true'},'ii_')
 };
}

// The evidence is server-only and must be tied to this exact lease/job. A
// missing local row, absent metadata search hit, or email match cannot establish
// that a Stripe customer/subscription never existed. A known active or scheduled
// subscription is unresolved (cancellation can be reversed until terminal).
export function createDeletionBillingReconciler({queue,readLocal,readEvidence,stripe}={}){
 if(typeof queue?.stillOwned!=='function'||typeof readLocal!=='function'||typeof readEvidence!=='function'||!['subscriptions','checkoutSessions','invoices'].every(k=>typeof stripe?.[k]==='function'))throw Error('verified_billing_dependencies_required');
 return async function reconcile(job){
  const fail=(code,needsReview=false)=>({owner:job?.user_id,billingResolved:false,code,needsReview});
  const success=()=>({owner:job.user_id,billingResolved:true});
  if(!uuid.test(job?.user_id||'')||!uuid.test(job?.job_id||'')||!['preflight','ready_to_delete'].includes(job.phase))return fail('job_invalid',true);
  try{
   if(!await queue.stillOwned(job))return fail('lease_lost');
   const local=await readLocal(job),evidence=await readEvidence(job);
   if(local?.owner!==job.user_id||!Array.isArray(local.records)||local.records.length>2||evidence?.owner!==job.user_id||evidence.jobId!==job.job_id)return fail('ownership_unverified',true);
   if(local.records.some(r=>r?.user_id!==job.user_id||r.founder===true))return fail('protected_or_unbound',true);
   if(evidence.checkoutFenceActive!==true||evidence.checkoutInventoryComplete!==true||evidence.storeBillingResolved!==true||evidence.riskReconciled!==true)return fail('billing_evidence_incomplete');
   // Reject contradictory local owner mappings, even though each table has unique IDs.
   const customers=new Set(),subs=new Set();
   for(const r of local.records){
    if(r.stripe_customer_id!=null){if(!id(r.stripe_customer_id,'cus_'))return fail('billing_mapping_invalid',true);customers.add(r.stripe_customer_id);}
    if(r.stripe_subscription_id!=null){if(!id(r.stripe_subscription_id,'sub_'))return fail('billing_mapping_invalid',true);subs.add(r.stripe_subscription_id);}
   }
   if(customers.size>1||subs.size>1||(subs.size&&!customers.size))return fail('billing_mapping_conflict',true);
   if(!customers.size){
    if(evidence.noStripeHistoryVerified!==true||local.records.some(r=>r.plan==='premium'||(r.subscription_status!=null&&!terminal.has(r.subscription_status)&&!['free','none'].includes(r.subscription_status))||(r.status!=null&&!terminal.has(r.status)&&!['free','none'].includes(r.status))))return fail('unlinked_billing_history',true);
    const fresh=await readEvidence(job);
    return fresh?.owner===job.user_id&&fresh.jobId===job.job_id&&fresh.checkoutFenceActive===true&&fresh.checkoutInventoryComplete===true&&fresh.storeBillingResolved===true&&fresh.riskReconciled===true&&fresh.noStripeHistoryVerified===true&&await queue.stillOwned(job)?success():fail('billing_evidence_changed');
   }
   const customer=[...customers][0];
   if(evidence.customerId!==customer||evidence.customerOwnershipVerified!==true)return fail('stripe_customer_unverified',true);
   const [subscriptions,sessions,invoices]=await Promise.all([stripe.subscriptions(customer),stripe.checkoutSessions(customer),stripe.invoices(customer)]);
   if(![subscriptions,sessions,invoices].every(Array.isArray))return fail('billing_provider_invalid');
   if(![...subs].every(s=>subscriptions.some(x=>x.id===s)))return fail('stripe_subscription_missing',true);
   if(subscriptions.some(s=>objectId(s.customer)!==customer||(s.metadata?.user_id&&s.metadata.user_id!==job.user_id)))return fail('stripe_subscription_mismatch',true);
   if(subscriptions.some(s=>!terminal.has(s.status)||s.schedule!=null))return fail('subscription_not_terminal');
   if(sessions.some(s=>objectId(s.customer)!==customer||(s.client_reference_id&&s.client_reference_id!==job.user_id)))return fail('stripe_checkout_mismatch',true);
   if(sessions.some(s=>!['expired','complete'].includes(s.status)||(s.status==='complete'&&!['paid','no_payment_required'].includes(s.payment_status))))return fail('checkout_unsettled');
   if(invoices.some(i=>objectId(i.customer)!==customer))return fail('stripe_invoice_mismatch',true);
   if(invoices.some(i=>!settled.has(i.status)||i.amount_remaining!==0||i.auto_advance===true))return fail('invoice_unsettled');
   const fresh=await readEvidence(job);
   if(fresh?.owner!==job.user_id||fresh.jobId!==job.job_id||fresh.customerId!==customer||fresh.customerOwnershipVerified!==true||fresh.checkoutFenceActive!==true||fresh.checkoutInventoryComplete!==true||fresh.storeBillingResolved!==true||fresh.riskReconciled!==true||!await queue.stillOwned(job))return fail('billing_evidence_changed');
   return success();
  }catch{return fail('billing_provider_unavailable');}
 };
}
