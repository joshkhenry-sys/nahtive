import test from 'node:test';
import assert from 'node:assert/strict';
import {createStripeCancellationTransport,createDeletionSubscriptionCanceller,createDeletionConsentReader,BILLING_CONSENT_VERSION} from '../supabase/functions/_shared/account-deletion-stripe-cancel.mjs';
const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002',J='00000000-0000-4000-8000-000000000003';
const C='cus_synthetic',S='sub_synthetic',time='2026-12-26T21:00:00Z';
const job={user_id:A,job_id:J,requested_at:time,phase:'preflight'};
const consent={user_id:A,requested_at:time,billing_consent_version:BILLING_CONSENT_VERSION};
const evidence={owner:A,jobId:J,checkoutFenceActive:true,checkoutInventoryComplete:true,storeBillingResolved:true,riskReconciled:true,pendingPaymentAttemptsResolved:true,retentionReviewed:true,customerId:C,customerOwnershipVerified:true};
const local={owner:A,records:[{user_id:A,stripe_customer_id:C,stripe_subscription_id:S,founder:false}]};
const sub={object:'subscription',id:S,customer:C,status:'active',schedule:null,metadata:{user_id:A},livemode:false};
const inventory=(subs=[sub],sessions=[],invoices=[],items=[])=>({subscriptions:async()=>subs,checkoutSessions:async()=>sessions,invoices:async()=>invoices,pendingInvoiceItems:async()=>items});
test('direct transport re-reads exact subscription, suppresses invoice and proration, confirms canceled',async()=>{
 let state=sub,calls=[];
 const transport=createStripeCancellationTransport({enabled:true,apiKey:'rk_test_fixture',liveMode:false,fetchImpl:async(url,opt)=>{
  calls.push([url.toString(),opt.method]);if(opt.method==='DELETE'){state={...state,status:'canceled'};}
  return Response.json(state);
 }});
 assert.deepEqual(await transport.cancel({customer:C,subscription:S,owner:A,stillAuthorized:async()=>true}),{terminal:true,changed:true});
 assert.deepEqual(calls.map(x=>x[1]),['GET','DELETE','GET']);
 const cancel=new URL(calls[1][0]);assert.equal(cancel.pathname,'/v1/subscriptions/'+S);assert.equal(cancel.searchParams.get('invoice_now'),'false');assert.equal(cancel.searchParams.get('prorate'),'false');
 assert.deepEqual(await transport.cancel({customer:C,subscription:S,owner:A,stillAuthorized:async()=>true}),{terminal:true,changed:false});
 assert.equal(calls.filter(x=>x[1]==='DELETE').length,1);
});
test('direct transport blocks wrong customer, mode, metadata, schedule, disabled flag and revoked authorization',async()=>{
 let deletes=0;
 for(const s of [{...sub,customer:'cus_other'},{...sub,livemode:true},{...sub,metadata:{user_id:B}},{...sub,schedule:'sub_sched_other'},sub]){
  const transport=createStripeCancellationTransport({enabled:true,apiKey:'rk_test_fixture',liveMode:false,fetchImpl:async(_url,opt)=>{if(opt.method==='DELETE')deletes++;return Response.json(s);}});
  await assert.rejects(transport.cancel({customer:C,subscription:S,owner:A,stillAuthorized:async()=>false}));
 }
 await assert.rejects(createStripeCancellationTransport().cancel({}));
 assert.throws(()=>createStripeCancellationTransport({enabled:true,apiKey:'rk_live_fixture',liveMode:false}));
 assert.equal(deletes,0);
});
test('an accepted cancellation that cannot be independently verified fails closed',async()=>{
 let calls=0;
 const transport=createStripeCancellationTransport({enabled:true,apiKey:'rk_test_fixture',liveMode:false,fetchImpl:async(_url,opt)=>{
  calls++;
  return Response.json(opt.method==='DELETE'?{...sub,status:'canceled'}:sub);
 }});
 await assert.rejects(transport.cancel({customer:C,subscription:S,owner:A,stillAuthorized:async()=>true}));assert.equal(calls,3);
});
test('canceller demands versioned consent, exact mapping, complete and settled checkout and no outstanding invoice items',async()=>{
 let calls=0;
 const transport={cancel:async({customer,subscription,owner,stillAuthorized})=>{assert.equal(customer,C);assert.equal(subscription,S);assert.equal(owner,A);assert.equal(await stillAuthorized(),true);calls++;return {terminal:true,changed:true};}};
 const fixture=(overrides={})=>createDeletionSubscriptionCanceller({enabled:true,queue:{stillOwned:async()=>true},readLocal:async()=>local,readConsent:async()=>consent,readEvidence:async()=>evidence,stripe:inventory(),transport,...overrides});
 assert.equal((await fixture()(job)).cancellationVerified,true);
 for(const overrides of [
  {readConsent:async()=>({...consent,billing_consent_version:'legacy'})},
  {readConsent:async()=>({...consent,requested_at:'2026-12-25T21:00:00Z'})},
  {readLocal:async()=>({...local,records:[{...local.records[0],founder:true}]})},
  {readLocal:async()=>({...local,records:[]})},
  {readEvidence:async()=>({...evidence,pendingPaymentAttemptsResolved:false})},
  {readEvidence:async()=>({...evidence,checkoutFenceActive:false})},
  {stripe:inventory([sub,{...sub,id:'sub_other'}])},
  {stripe:inventory([{...sub,schedule:'sub_sched_future'}])},
  {stripe:inventory([sub],[{customer:C,status:'open'}])},
  {stripe:inventory([sub],[],[{customer:C,status:'open',amount_remaining:100}])},
  {stripe:inventory([sub],[],[],[{id:'ii_pending'}])}
 ])assert.equal((await fixture(overrides)(job)).cancellationVerified,false);
 assert.equal((await fixture()({...job,phase:'ready_to_delete'})).cancellationVerified,false);
 assert.equal((await fixture({stripe:inventory([{...sub,status:'canceled'}])})(job)).changed,false);
 assert.equal(calls,1);
});
test('re-read consent and evidence before mutation, and no mutation on lease loss',async()=>{
 let reads=0,calls=0;
 const cancel=createDeletionSubscriptionCanceller({enabled:true,queue:{stillOwned:async()=>true},readLocal:async()=>local,readConsent:async()=>++reads===1?consent:null,readEvidence:async()=>evidence,stripe:inventory(),transport:{cancel:async()=>{calls++;return {terminal:true}}}});
 assert.equal((await cancel(job)).cancellationVerified,false);assert.equal(calls,0);
 const read=createDeletionConsentReader({from(table){assert.equal(table,'account_deletion_requests_v1');return {select(){return this},eq(field,owner){assert.equal(field,'user_id');assert.equal(owner,A);return this},maybeSingle:async()=>({data:consent,error:null})}}});
 assert.deepEqual(await read(job),consent);
});
