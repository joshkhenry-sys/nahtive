import test from 'node:test';
import assert from 'node:assert/strict';
import {createDeletionStripeEvidence,createStripeAccountInventory} from '../supabase/functions/_shared/account-deletion-stripe-evidence.mjs';
const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002',J='00000000-0000-4000-8000-000000000003',O='00000000-0000-4000-8000-000000000004';
const job={user_id:A,job_id:J},owner={owner:A,jobId:J};
const state={...owner,requestExists:true,billingAdmissionVerified:true,nativeStoreDisabled:true,retentionReviewed:true};
test('historical billing evidence refuses unowned history and active/ambiguous portal, proves exact customer and risk only on complete inventory',async()=>{
 let records=[],sessions=[],subs=[],admissions=[],charges=[],closed=0;
 const read=createDeletionStripeEvidence({queue:{stillOwned:async()=>true},readState:async()=>state,readLocal:async()=>({owner:A,records}),
 readAdmissions:async()=>({...owner,requestExists:true,admissions}),closeAdmission:async()=>{closed++;return true;},
 inventory:{allCheckout:async()=>sessions,allSubscriptions:async()=>subs,paymentIntents:async()=>[],charges:async()=>charges,schedules:async()=>[]}});
 assert.equal((await read(job)).noStripeHistoryVerified,true);
 sessions=[{id:'cs_live_unknown',client_reference_id:null,status:'expired'}];assert.equal((await read(job)).checkoutInventoryComplete,undefined);
 sessions=[{id:'cs_live_other',client_reference_id:B,status:'expired'}];assert.equal((await read(job)).noStripeHistoryVerified,true);
 const customer='cus_synthetic',subscription='sub_synthetic',sid='cs_live_synthetic';
 records=[{user_id:A,stripe_customer_id:customer,stripe_subscription_id:subscription}];
 sessions=[{id:sid,client_reference_id:A,customer,subscription,status:'complete',payment_status:'paid',metadata:{nahtive_operation_id:O}}];
 subs=[{id:subscription,customer,metadata:{user_id:A}}];
 admissions=[{kind:'portal',providerId:'bps_synthetic',operationId:O}];assert.equal((await read(job)).customerOwnershipVerified,undefined);
 admissions=[{kind:'checkout',providerId:sid,operationId:O}];assert.equal((await read(job)).customerOwnershipVerified,true);assert.equal(closed,1);
 charges=[{status:'succeeded',disputed:true,amount_refunded:0}];assert.equal((await read(job)).riskReconciled,undefined);
});
test('global inventory rejects partial pagination, wrong provider mode and customer',async()=>{
 let response={object:'list',has_more:true,data:[{id:'cs_live_synthetic',livemode:true}]};
 const inventory=createStripeAccountInventory({apiKey:'rk_live_fixture_not_real',liveMode:true,maxPages:1,fetchImpl:async()=>Response.json(response)});
 await assert.rejects(inventory.allCheckout(),/inventory_limit/);
 response={object:'list',has_more:false,data:[{id:'cs_test_synthetic',livemode:false}]};await assert.rejects(inventory.allCheckout(),/inventory_mismatch/);
 response={object:'list',has_more:false,data:[{id:'pi_synthetic',livemode:true,customer:'cus_other'}]};await assert.rejects(inventory.paymentIntents('cus_right'),/inventory_mismatch/);
});
