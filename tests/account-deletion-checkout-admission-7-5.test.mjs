import test from 'node:test';
import assert from 'node:assert/strict';
import {createCheckoutAdmission} from '../supabase/functions/_shared/account-deletion-checkout-admission.mjs';
const owner='00000000-0000-4000-8000-000000000001',operation='00000000-0000-4000-8000-000000000002';
const session={id:'cs_live_syntheticABC',object:'checkout.session',livemode:true,client_reference_id:owner,customer:null,url:'https://checkout.stripe.com/synthetic'};
test('checkout records durable admission before provider and exact receipt before releasing URL',async()=>{
 const events=[];
 const admit=createCheckoutAdmission({makeId:()=>operation,db:{rpc:async(n,a)=>{events.push([n,a]);return {data:true};}}});
 const answer=await admit({owner,kind:'checkout',create:async args=>{events.push(['provider',args]);return session;}});
 assert.equal(answer,session);
 assert.deepEqual(events,[['begin_deletion_checkout_admission_v1',{p_owner:owner,p_operation:operation,p_kind:'checkout'}],['provider',{operation,idempotencyKey:'nahtive-billing/'+operation}],['record_deletion_checkout_admission_v1',{p_owner:owner,p_operation:operation,p_provider:session.id}]]);
});
test('pending request, failed admission, mismatched provider or unpersisted receipt cannot release billing session',async()=>{
 let attempts=0,records=0;
 const create=async()=>{attempts++;return session;};
 const make=(gate,receipt=true)=>createCheckoutAdmission({makeId:()=>operation,db:{rpc:async(n)=>{if(n.startsWith('begin'))return gate;records++;return {data:receipt};}}});
 await assert.rejects(make({data:false})({owner,kind:'checkout',create}),/DELETION_PENDING/);
 await assert.rejects(make({error:true})({owner,kind:'checkout',create}),/ADMISSION_UNAVAILABLE/);
 assert.equal(attempts,0);
 await assert.rejects(make({data:true})({owner,kind:'checkout',create:async()=>({...session,client_reference_id:operation})}),/ADMISSION_UNAVAILABLE/);
 await assert.rejects(make({data:true})({owner,kind:'checkout',create:async()=>({...session,livemode:false})}),/ADMISSION_UNAVAILABLE/);
 assert.equal(records,0);
 await assert.rejects(make({data:true},false)({owner,kind:'checkout',create}),/ADMISSION_UNAVAILABLE/);
 assert.equal(records,1);
 const portal={id:'bps_syntheticABC',object:'billing_portal.session',livemode:true,customer:'cus_syntheticABC',url:'https://billing.stripe.com/p/session'};
 assert.equal(await make({data:true})({owner,kind:'portal',customer:portal.customer,create:async()=>portal}),portal);
 await assert.rejects(make({data:true})({owner,kind:'portal',customer:'cus_other',create:async()=>portal}),/ADMISSION_UNAVAILABLE/);
});
