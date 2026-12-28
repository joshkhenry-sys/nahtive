import test from 'node:test';
import assert from 'node:assert/strict';
import {createAccountDeletionRequest} from '../supabase/functions/_shared/account-deletion-request.mjs';
const receipt={available:true,pending:true,requested_at:'2026-12-26T00:00:00Z'};
const valid={p_confirmation:'DELETE',p_billing_consent:'delete-web-cancel-now-v1'};
const req=(body=valid,token='synthetic-user-jwt')=>new Request('https://fixture.invalid',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify(body)});
test('session revocation happens only after explicit authorized committed intake',async()=>{
 const calls=[];let revoke=true;
 const handler=createAccountDeletionRequest({identify:async t=>{calls.push('auth');return t==='synthetic-user-jwt'?{id:'owner'}:null;},submit:async()=>{calls.push('submit');return receipt;},revoke:async()=>{calls.push('revoke');return revoke;}});
 assert.equal((await handler(req({...valid,p_confirmation:'delete'}))).status,400);assert.deepEqual(calls,[]);
 assert.equal((await handler(req(valid,'other'))).status,401);assert.deepEqual(calls,['auth']);calls.length=0;
 assert.deepEqual(await (await handler(req())).json(),{...receipt,sessionsRevoked:true});assert.deepEqual(calls,['auth','submit','revoke']);calls.length=0;
 revoke=false;assert.deepEqual(await (await handler(req())).json(),{...receipt,sessionsRevoked:false});
 const disabled=createAccountDeletionRequest({identify:async()=>({id:'owner'}),submit:async()=>null,revoke:async()=>{throw Error('unexpected');}});
 assert.equal((await disabled(req())).status,503);
});
