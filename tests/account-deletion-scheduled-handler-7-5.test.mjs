import test from 'node:test';
import assert from 'node:assert/strict';
import {createScheduledDeletionHandler} from '../supabase/functions/_shared/account-deletion-scheduled-handler.mjs';
const token='a'.repeat(64);
test('scheduled production endpoint authenticates, checks policy before constructing provider adapters, rejects user-selected jobs',async()=>{
 let checked=0,active=false,built=0;
 const h=createScheduledDeletionHandler({verify:async t=>{checked++;return t===token;},ready:async()=>active,build:async()=>{built++;return async()=>({status:'advanced',private:'not returned'});}});
 const req=(t,body='{}')=>new Request('https://fixture.invalid',{method:'POST',headers:{'x-nahtive-worker-token':t},body});
 assert.equal((await h(req('bad'))).status,401);assert.equal(checked,0);
 assert.equal((await h(req('b'.repeat(64)))).status,401);assert.equal(built,0);
 assert.deepEqual(await (await h(req(token))).json(),{status:'disabled'});assert.equal(built,0);
 active=true;assert.equal((await h(req(token,'{"user_id":"x"}'))).status,400);assert.equal(built,0);
 assert.deepEqual(await (await h(req(token))).json(),{status:'advanced'});assert.equal(built,1);
});
