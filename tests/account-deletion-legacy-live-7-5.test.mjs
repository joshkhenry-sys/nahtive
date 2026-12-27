import test from 'node:test';
import assert from 'node:assert/strict';
import {createLegacyLiveAdmission} from '../supabase/functions/_shared/account-deletion-legacy-live.mjs';
test('provider admission is reserved before binding; closure requires exact terminal event',async()=>{
 const calls=[],rpc=async(n,a)=>{calls.push([n,a]);return true;};
 const a=createLegacyLiveAdmission({rpc,owner:'owner',operationId:'operation',mode:'assessment'});
 assert.equal(await a.bind('live_1'),false);
 assert.equal(await a.observeTerminal({type:'session.closed',session:{id:'live_1'}}),false);
 assert.equal(await a.reserve(),true);
 assert.equal(await a.reserve(),false);
 assert.equal(await a.bind('live_1'),true);
 assert.equal(await a.bind('live_wrong'),false);
 for(const e of [{type:'session.usage.updated',session:{id:'live_1'}},{type:'session.closed',session:{id:'wrong'}},{type:'session.closed'},null])assert.equal(await a.observeTerminal(e),false);
 assert.equal(await a.observeTerminal({type:'session.closed',session:{id:'live_1'}}),true);
 assert.deepEqual(calls.map(c=>c[0]),['begin_deletion_legacy_live_v1','bind_deletion_legacy_live_v1','finish_deletion_legacy_live_v1']);
 assert.deepEqual(calls[2][1],{p_owner:'owner',p_operation:'operation',p_provider:'live_1'});
});
test('RPC errors or ambiguous binding never produce closure evidence',async()=>{
 const a=createLegacyLiveAdmission({rpc:async n=>{if(n.includes('bind'))throw Error('network');return true;},owner:'owner',operationId:'operation',mode:'lesson'});
 assert.equal(await a.reserve(),true);assert.equal(await a.bind('live_1'),false);
 assert.equal(await a.observeTerminal({type:'session.closed',session:{id:'live_1'}}),false);
});
