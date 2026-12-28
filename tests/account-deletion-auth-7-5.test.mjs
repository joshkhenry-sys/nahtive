import test from 'node:test';
import assert from 'node:assert/strict';
import {createDeletionAuthAdapter} from '../supabase/functions/_shared/account-deletion-auth.mjs';
import {createAccountDeletionScheduler} from '../supabase/functions/_shared/account-deletion-scheduler.mjs';
const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002',email='synthetic@example.invalid';
const job={user_id:A,phase:'ready_to_delete',completion_email:email};
const proof={owner:A,requestVerified:true,billingResolved:true,sessionsQuiescent:true,writeBarrierActive:true,storageCleared:true,nonCascadeCleared:true,providersReviewed:true,retentionReviewed:true};
function fixture(){
 let user={id:A,email,email_confirmed_at:'2026-12-20T00:00:00Z'},calls=[],owned=true;
 const admin={getUserById:async id=>{assert.equal(id,A);return user?{data:{user}}:{error:{status:404,code:'user_not_found'}};},deleteUser:async(id,soft)=>{calls.push([id,soft]);user=null;return {error:null};}};
 const checks={prepare:async()=>proof,revalidate:async()=>proof,verifyErasure:async()=>({owner:A,associatedDataRemoved:true,retentionDisclosed:true})};
 const adapter=createDeletionAuthAdapter({admin,checks,queue:{stillOwned:async()=>owned},sendCompletion:async()=>({owner:A,delivered:false})});
 return {adapter,admin,checks,calls,setUser:u=>{user=u;},lose:()=>{owned=false;}};
}
test('only verified identity and independently proven preparation permit hard removal',async()=>{
 const f=fixture();assert.equal((await f.adapter.prepare({...job,phase:'preflight'})).completionEmail,email);
 assert.equal((await f.adapter.removeIdentity(job)).absent,true);
 assert.deepEqual(f.calls,[[A,false]]);
 assert.equal((await f.adapter.verifyErasure({...job,phase:'identity_removed'})).associatedDataRemoved,true);
});
test('wrong account, unresolved billing, changed email, or lost lease never delete',async()=>{
 const f=fixture();f.checks.revalidate=async()=>({...proof,billingResolved:false});assert.equal((await f.adapter.removeIdentity(job)).absent,false);
 f.checks.revalidate=async()=>({...proof,owner:B});assert.equal((await f.adapter.removeIdentity(job)).absent,false);
 f.checks.revalidate=async()=>proof;f.setUser({id:A,email:'other@example.invalid',email_confirmed_at:'2026-12-20T00:00:00Z'});assert.equal((await f.adapter.removeIdentity(job)).absent,false);
 f.lose();assert.equal((await f.adapter.removeIdentity(job)).absent,false);assert.equal(f.calls.length,0);
});
test('absence on retry requires independent durable checkpoint proof; unknown 404 never counts',async()=>{
 const f=fixture();f.setUser(null);assert.equal((await f.adapter.removeIdentity(job)).absent,false);
 f.checks.revalidate=async()=>({...proof,priorCheckpointVerified:true});assert.equal((await f.adapter.removeIdentity(job)).absent,true);assert.equal(f.calls.length,0);
 f.admin.getUserById=async()=>({error:{status:404}});await assert.rejects(f.adapter.removeIdentity(job),/unverified/);
});
test('scheduler disabled by default; only authenticated empty POST runs once and outputs sanitized status',async()=>{
 let count=0;
 const url='https://example.invalid',token='synthetic-token-which-is-not-a-real-secret';
 const disabled=createAccountDeletionScheduler({runOne:async()=>{count++;}});
 assert.equal((await disabled(new Request(url,{method:'POST'}))).status,503);
 const serve=createAccountDeletionScheduler({enabled:true,token,runOne:async()=>{count++;return {status:'advanced',user_id:A};}});
 assert.equal((await serve(new Request(url,{method:'POST'}))).status,401);
 assert.equal((await serve(new Request(url,{method:'POST',headers:{Authorization:'Bearer '+token},body:'{}'}))).status,400);
 const res=await serve(new Request(url,{method:'POST',headers:{Authorization:'Bearer '+token}}));assert.equal(res.status,200);assert.deepEqual(await res.json(),{status:'advanced'});assert.equal(count,1);
});
