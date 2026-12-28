import test from 'node:test';
import assert from 'node:assert/strict';
import {createAccountDeletionWorker} from '../supabase/functions/_shared/account-deletion-worker-core.mjs';
const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002',J='00000000-0000-4000-8000-000000000003',C='00000000-0000-4000-8000-000000000004';
const proof={owner:A,requestVerified:true,billingResolved:true,sessionsQuiescent:true,writeBarrierActive:true,storageCleared:true,nonCascadeCleared:true,providersReviewed:true,retentionReviewed:true,completionEmail:'test@example.invalid'};
function fixture(){
 let job={job_id:J,user_id:A,claim_token:C,lease_until:new Date(Date.now()+60000).toISOString(),phase:'preflight',completion_email:null};
 const calls=[];let owner=true;
 const queue={
  claim:async()=>job&&{...job},stillOwned:async()=>owner,
  async advance(j,phase,email){calls.push(['checkpoint',phase]);job.phase=phase;if(email)job.completion_email=email;return true;},
  async defer(j,code,review){calls.push(['defer',code,review]);return true;},
  async finish(){calls.push(['finish']);job=null;return true;}
 };
 const adapters={
  prepare:async j=>{calls.push(['prepare',j.user_id]);return proof;},
  revalidate:async j=>{calls.push(['revalidate',j.user_id]);return proof;},
  removeIdentity:async j=>{calls.push(['remove',j.user_id]);return {owner:A,absent:true};},
  verifyErasure:async j=>{calls.push(['verify',j.user_id]);return {owner:A,identityAbsent:true,associatedDataRemoved:true,retentionDisclosed:true};},
  sendCompletion:async(j,opt)=>{calls.push(['send',j.completion_email,opt.idempotencyKey]);return {owner:A,delivered:true};}
 };
 const run=createAccountDeletionWorker({enabled:true,queue,adapters});
 return {queue,adapters,calls,run,get job(){return job;}, lose(){owner=false;}};
}
test('disabled worker never claims anything; missing adapters fail closed',async()=>{
 let claims=0;
 const run=createAccountDeletionWorker({queue:{claim(){claims++;}}});
 assert.deepEqual(await run(),{status:'disabled'});assert.equal(claims,0);
 assert.throws(()=>createAccountDeletionWorker({enabled:true}),/verified_adapters_required/);
});
test('routine verified request processes automatically; notification only after verified erasure',async()=>{
 const f=fixture();for(let k=0;k<3;k++)assert.equal((await f.run()).status,'advanced');
 assert.equal(f.job.phase,'verified');assert.equal((await f.run()).status,'complete');assert.equal((await f.run()).status,'idle');
 assert.deepEqual(f.calls.map(x=>x[0]),['prepare','checkpoint','revalidate','remove','checkpoint','verify','checkpoint','send','finish']);
 assert.equal(f.calls.find(x=>x[0]==='send')[2],J);
});
test('billing or provider uncertainty never deletes the account',async()=>{
 const f=fixture();f.adapters.prepare=async()=>({...proof,billingResolved:false,needsReview:true});
 assert.equal((await f.run()).status,'needs_review');assert.deepEqual(f.calls,[['defer','preflight_unverified',true]]);
 const g=fixture();await g.run();g.adapters.revalidate=async()=>({...proof,writeBarrierActive:false});
 assert.equal((await g.run()).status,'retry');assert(!g.calls.some(x=>x[0]==='remove'));
});
test('wrong account proof and expired lease fail closed',async()=>{
 const f=fixture();f.adapters.prepare=async()=>({...proof,owner:B});
 assert.equal((await f.run()).status,'retry');assert(!f.calls.some(x=>x[0]==='remove'));
 const g=fixture();g.lose();assert.equal((await g.run()).status,'lease_lost');assert.equal(g.calls.length,0);
});
test('unconfirmed deletion or associated data retention never sends a completion email',async()=>{
 const f=fixture();await f.run();f.adapters.removeIdentity=async()=>({owner:A,absent:false});
 assert.equal((await f.run()).status,'retry');assert.equal(f.job.phase,'ready_to_delete');
 const g=fixture();await g.run();await g.run();g.adapters.verifyErasure=async()=>({owner:A,identityAbsent:true,associatedDataRemoved:false,retentionDisclosed:true});
 assert.equal((await g.run()).status,'retry');assert(!g.calls.some(x=>x[0]==='send'));
});
test('notification retry preserves durable job and reuses idempotency key',async()=>{
 const f=fixture();await f.run();await f.run();await f.run();
 let deliveries=0;const keys=[];
 f.adapters.sendCompletion=async(j,opt)=>{keys.push(opt.idempotencyKey);deliveries++;return {owner:A,delivered:deliveries===2};};
 assert.equal((await f.run()).status,'retry');assert.equal(f.job.phase,'verified');
 assert.equal((await f.run()).status,'complete');assert.deepEqual(keys,[J,J]);assert.equal(f.job,null);
});
