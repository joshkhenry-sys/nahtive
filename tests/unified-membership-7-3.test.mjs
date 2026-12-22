import test from 'node:test';
import assert from 'node:assert/strict';
import {createMembershipHandler} from '../supabase/functions/billing-membership/handler.mjs';
import {createStoreRestoreCore} from '../supabase/functions/_shared/native-store-restore-core.mjs';
const owner='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002';
const membership={founder:false,premium:true,subscription_status:'active',has_stripe_customer:false,stripe_active:false,stripe_trialing:false,apple_active:true,google_active:false};
const verified={userId:owner,provider:'apple',environment:'production',productId:'premium.monthly',purchaseKey:'a'.repeat(64),status:'active',accessUntil:'2027-01-22T00:00:00Z'};
const request=(body={userId:other},token='abc.def.abcdefghijklmnopqrstuvwxyz',origin='https://localhost')=>new Request('https://fixture/membership',{method:'POST',headers:{Authorization:'Bearer '+token,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
test('membership endpoint uses validated identity, ignores spoofed owner and never returns provider identifiers',async()=>{
 let seen=[];
 const h=createMembershipHandler({authenticate:async()=>({id:owner}),readMembership:async u=>{seen.push(u);return {...membership,stripe_customer_id:'private',purchaseKey:'private'};}});
 const r=await h(request());assert.equal(r.status,200);assert.equal(r.headers.get('Cache-Control'),'no-store');assert.deepEqual(seen,[owner]);assert.deepEqual(await r.json(),{owner,membership});
 assert.equal((await h(request({},'invalid'))).status,401);assert.equal((await h(request({},undefined,'https://untrusted.example'))).status,403);
});
test('membership endpoint denies unauthenticated or malformed membership response',async()=>{
 const h=createMembershipHandler({authenticate:async()=>null,readMembership:async()=>{throw Error('should not call');}});
 assert.equal((await h(request())).status,401);
 const bad=createMembershipHandler({authenticate:async()=>({id:owner}),readMembership:async()=>({...membership,premium:false})});
 assert.equal((await bad(request())).status,503);
});
test('restore accepts only normalized verified production evidence for the authenticated account',async()=>{
 const calls=[];let clock=Date.parse('2026-12-22T21:00:00Z');
 const restore=createStoreRestoreCore({now:()=>clock,verify:async({proof})=>{clock+=1000;return proof==='wrong'?{...verified,userId:other}:proof==='sandbox'?{...verified,environment:'sandbox'}:verified;},record:async p=>{calls.push(p);return {ok:true};},readMembership:async()=>membership});
 const r=await restore({userId:owner,provider:'apple',proofs:['legit','legit','wrong','sandbox']});
 assert.deepEqual(r,{ok:false,code:'restore_incomplete',restored:1,unavailable:2,premium:true});
 assert.equal(calls.length,1);assert.equal(calls[0].p_user,owner);assert.equal(calls[0].p_observed_at,'2026-12-22T21:00:00.000Z');
 assert.equal(JSON.stringify(r).includes('legit'),false);
});
test('expired or revoked verification does not independently grant Premium and conflicting ownership does not pass',async()=>{
 const restore=createStoreRestoreCore({verify:async()=>({...verified,status:'revoked'}),record:async()=>({ok:true}),readMembership:async()=>({premium:false})});
 assert.deepEqual(await restore({userId:owner,provider:'apple',proofs:['receipt']}),{ok:true,code:'restore_verified',restored:1,unavailable:0,premium:false});
 const conflict=createStoreRestoreCore({verify:async()=>verified,record:async()=>({ok:false,code:'store_ownership_conflict'}),readMembership:async()=>({premium:false})});
 assert.equal((await conflict({userId:owner,provider:'apple',proofs:['receipt']})).ok,false);
});
test('staged UI patch is narrow, idempotent and rejects late or wrong-account membership responses',async()=>{
 const {createRequire}=await import('node:module');const {readFile}=await import('node:fs/promises');const vm=await import('node:vm');
 const require=createRequire(import.meta.url),{patch,before,after}=require('../scripts/billing/prepare-membership-client-7-3.cjs');
 const input=await readFile(new URL('../index.html',import.meta.url),'utf8'),out=patch(input);
 assert.equal(patch(out),out);assert.equal(out.replace(after,before),input);
 const pending=[];const c={state:{user:{id:owner},plan:'free'},sbClient:{functions:{invoke:()=>new Promise(resolve=>pending.push(resolve))}},refreshDailyQuota(){},renderPlanUi(){},renderAccountMembership(){},document:{getElementById:()=>null}};
 vm.createContext(c);vm.runInContext(after+';globalThis.refresh=refreshBillingEntitlement;',c);
 const a=c.refresh(),b=c.refresh();
 pending[1]({data:{owner,membership:{...membership,premium:false,subscription_status:'none'}},error:null});await b;
 pending[0]({data:{owner,membership},error:null});await a;assert.equal(c.state.plan,'free');
 const q=c.refresh();pending[2]({data:{owner:other,membership},error:null});await q;assert.equal(c.state.plan,'free');
 const good=c.refresh();pending[3]({data:{owner,membership},error:null});await good;assert.equal(c.state.plan,'pro');
});
