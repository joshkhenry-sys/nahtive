import test from 'node:test';
import assert from 'node:assert/strict';
import {createStripeDeletionReader,createDeletionBillingReconciler,createDeletionLocalBillingReader} from '../supabase/functions/_shared/account-deletion-billing.mjs';
import {createDeletionQuiescenceReader} from '../supabase/functions/_shared/account-deletion-quiescence.mjs';
const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002',J='00000000-0000-4000-8000-000000000003',C='cus_synthetic',S='sub_synthetic';
const job={user_id:A,job_id:J,phase:'preflight'};
const evidence={owner:A,jobId:J,customerId:C,customerOwnershipVerified:true,checkoutFenceActive:true,checkoutInventoryComplete:true,storeBillingResolved:true,riskReconciled:true,noStripeHistoryVerified:true};
const local={owner:A,records:[{user_id:A,stripe_customer_id:C,stripe_subscription_id:S,subscription_status:'canceled'}]};
const sub={id:S,customer:C,status:'canceled',schedule:null,metadata:{user_id:A}};
const fixture=(extra={})=>createDeletionBillingReconciler({queue:{stillOwned:async()=>true},readLocal:async()=>local,readEvidence:async()=>evidence,stripe:{subscriptions:async()=>[sub],checkoutSessions:async()=>[],invoices:async()=>[]},...extra});
const stripe=(s=[sub],sessions=[],invoices=[])=>({subscriptions:async()=>s,checkoutSessions:async()=>sessions,invoices:async()=>invoices});
test('Stripe read-only inventory paginates, scopes by customer and pins API mode',async()=>{
 const calls=[];
 const reader=createStripeDeletionReader({apiKey:'rk_test_fixture',liveMode:false,fetchImpl:async(url,opt)=>{
  calls.push([url,opt]);const second=url.searchParams.has('starting_after');
  return Response.json({object:'list',has_more:!second,data:[{id:second?'sub_two':'sub_one',customer:C,livemode:false}]});
 }});
 assert.equal((await reader.subscriptions(C)).length,2);
 assert.equal(calls[0][0].searchParams.get('status'),'all');
 assert.equal(calls[1][0].searchParams.get('starting_after'),'sub_one');
 for(const [url,opt] of calls){assert.equal(url.origin,'https://api.stripe.com');assert.equal(url.searchParams.get('customer'),C);assert.equal(opt.method,'GET');assert.equal(opt.headers['Stripe-Version'],'2026-12-16.endive');}
 assert.throws(()=>createStripeDeletionReader({apiKey:'rk_live_fixture',liveMode:false}),/restricted/);
});
test('Stripe cross-customer, wrong mode, repeated pages and partial inventories fail closed',async()=>{
 for(const opts of [
  {data:[{id:'sub_one',customer:'cus_other',livemode:false}],has_more:false},
  {data:[{id:'sub_one',customer:C,livemode:true}],has_more:false},
  {data:[{id:'sub_one',customer:C,livemode:false}],has_more:true},
  {data:[],has_more:true}
 ]){
  const r=createStripeDeletionReader({apiKey:'rk_test_fixture',liveMode:false,maxPages:2,fetchImpl:async()=>Response.json({object:'list',...opts})});
  await assert.rejects(r.subscriptions(C));
 }
});
test('only terminal subscriptions and clean checkout, invoice and risk inventory prove billing',async()=>{
 assert.equal((await fixture()(job)).billingResolved,true);
 for(const status of ['active','trialing','past_due','unpaid','paused','incomplete','unknown']){
  assert.equal((await fixture({stripe:stripe([{...sub,status,cancel_at_period_end:true}])})(job)).billingResolved,false);
 }
 assert.equal((await fixture({stripe:stripe([{...sub,schedule:'sub_sched_future'}])})(job)).billingResolved,false);
 assert.equal((await fixture({stripe:stripe([])})(job)).code,'stripe_subscription_missing');
 assert.equal((await fixture({stripe:stripe([{...sub,metadata:{user_id:B}}])})(job)).code,'stripe_subscription_mismatch');
 assert.equal((await fixture({stripe:stripe([sub],[{customer:C,status:'open'}])})(job)).code,'checkout_unsettled');
 assert.equal((await fixture({stripe:stripe([sub],[{customer:C,status:'complete',payment_status:'unpaid'}])})(job)).code,'checkout_unsettled');
 assert.equal((await fixture({stripe:stripe([sub],[],[{customer:C,status:'open',amount_remaining:500}])})(job)).code,'invoice_unsettled');
 assert.equal((await fixture({readEvidence:async()=>({...evidence,riskReconciled:false})})(job)).billingResolved,false);
});
test('no local billing row is not proof of no Stripe history; founder or conflicting mappings stop',async()=>{
 const free={owner:A,records:[{user_id:A,subscription_status:'none'}]};
 assert.equal((await fixture({readLocal:async()=>free,readEvidence:async()=>({...evidence,noStripeHistoryVerified:false})})(job)).billingResolved,false);
 assert.equal((await fixture({readLocal:async()=>free})(job)).billingResolved,true);
 assert.equal((await fixture({readLocal:async()=>({owner:A,records:[{user_id:A,founder:true}]})})(job)).billingResolved,false);
 assert.equal((await fixture({readLocal:async()=>({owner:A,records:[...local.records,{user_id:A,stripe_customer_id:'cus_other'}]})})(job)).code,'billing_mapping_conflict');
 assert.equal((await fixture({readEvidence:async()=>({...evidence,jobId:B})})(job)).billingResolved,false);
 let calls=0;
 assert.equal((await fixture({readEvidence:async()=>({...evidence,checkoutFenceActive:++calls===1})})(job)).billingResolved,false);
});
test('both local mappings are read only for the selected identity',async()=>{
 const seen=[];
 const read=createDeletionLocalBillingReader({from(table){return {select(){return this},eq(field,value){seen.push([table,field,value]);return this},maybeSingle:async()=>({data:null,error:null})}}});
 assert.deepEqual(await read(job),{owner:A,records:[]});
 assert.deepEqual(seen,[['billing_entitlements','user_id',A],['learner_memberships','user_id',A]]);
});
test('quiescence refuses outstanding or uncertain work; snapshot itself never proves write barrier',async()=>{
 const seen=[];
 function db(counts){return {from(table){return {select(_field,options){assert.deepEqual(options,{count:'exact',head:true});return this},eq(k,v){seen.push([table,k,v]);return this},gt(){return this},neq(){return this},not(){return this},then(resolve){resolve({count:counts.shift(),error:null})}}}}}
 const queue={stillOwned:async()=>true};
 const read=createDeletionQuiescenceReader({db:db([0,0,0,0]),queue});
 const result=await read(job);
 assert.deepEqual(result,{owner:A,known:true,localQuiescent:true});assert.equal(result.writeBarrierActive,undefined);
 assert.equal((await createDeletionQuiescenceReader({db:db([0,0,1,0]),queue})(job)).localQuiescent,false);
 assert.equal((await createDeletionQuiescenceReader({db:db([0,0,null,0]),queue})(job)).known,false);
 assert.ok(seen.some(([table])=>table==='converse_live_leases_v1'));
});
