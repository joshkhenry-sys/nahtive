import test from 'node:test';
import assert from 'node:assert/strict';
import {createPilotLeaseGuard,validatePilotLease} from '../supabase/functions/_shared/converse-live-pilot-guard.mjs';
const id='00000000-0000-4000-8000-000000000011',START=1000000;
const reservation={allowed:true,lease_id:id,session_seconds:180,reserved_seconds:195,stop_at:new Date(START+180000).toISOString(),user_remaining_seconds:3405,pilot_remaining_seconds:405};
function setup(overrides={}){
 let time=START,i=0;const trace=[],timers=new Map();
 const clock={now:()=>time,schedule(fn,ms){const key=++i;timers.set(key,{fn,at:time+ms});return key;},cancel(key){timers.delete(key);}};
 const g=createPilotLeaseGuard({reservation,leaseId:id,...clock,
  bind:async(l,p)=>{trace.push(['bind',l,p]);return{ok:true,may_stream:true,stop_at:reservation.stop_at};},
  finalize:async(l,p,seconds)=>{trace.push(['finalize',l,p,seconds]);return{ok:true,charged_seconds:Math.ceil(seconds)};},
  sendClose:reason=>trace.push(['close',reason]),abortTransport:()=>trace.push(['abort']),...overrides});
 function advance(ms,runTimers=true){time+=ms;if(runTimers){for(const [key,timer] of [...timers])if(timer.at<=time){timers.delete(key);timer.fn();}}}
 return{g,trace,advance,timers};
}
test('missing, malformed, misbound or expired budget never authorizes a provider session',()=>{
 for(const q of [null,{}, {...reservation,allowed:'true'},{...reservation,lease_id:'other'},{...reservation,reserved_seconds:180},{...reservation,session_seconds:181},{...reservation,stop_at:new Date(START+181001).toISOString()},{...reservation,stop_at:new Date(START).toISOString()}])assert.throws(()=>validatePilotLease(q,id,START));
 assert.equal(validatePilotLease(reservation,id,START).deadline,START+180000);
});
test('audio blocked before server bind; deadline closes and then forcibly disconnects',async()=>{
 const {g,trace,advance}=setup();assert.equal(g.canForwardAudio(),false);
 assert.equal(await g.providerStarted('provider-1'),true);assert.equal(g.canForwardAudio(),true);
 advance(180000);assert.equal(g.canForwardAudio(),false);assert.equal(g.state,'closing');
 assert.deepEqual(trace.filter(x=>x[0]==='close'),[['close','deadline']]);
 advance(5000);assert.equal(g.state,'unconfirmed');assert.deepEqual(trace.filter(x=>x[0]==='abort'),[['abort']]);
 assert.equal(trace.filter(x=>x[0]==='finalize').length,0);
});
test('a delayed timer never permits audio after the absolute deadline',async()=>{
 const {g,trace,advance}=setup();await g.providerStarted('provider-1');
 advance(180001,false);assert.equal(g.canForwardAudio(),false);assert.equal(g.state,'closing');assert.equal(trace.filter(x=>x[0]==='close').length,1);
});
test('valid provider final usage reconciles once and closes, including repeated event',async()=>{
 const {g,trace}=setup();await g.providerStarted('provider-1');g.stop();
 assert.equal(await g.providerClosed({id:'provider-1',seconds:61.3}),true);
 assert.equal(await g.providerClosed({id:'provider-1',seconds:61.3}),true);
 assert.equal(g.state,'closed');assert.equal(g.canForwardAudio(),false);
 assert.equal(await g.providerClosed({id:'provider-1',seconds:0}),false);
 assert.equal(await g.providerStarted('provider-1'),false);
 assert.deepEqual(trace.filter(x=>x[0]==='finalize'),[['finalize',id,'provider-1',61.3]]);
});
test('malformed or mismatched provider final event does not release reserve',async()=>{
 const {g,trace,advance}=setup();await g.providerStarted('provider-1');
 assert.equal(await g.providerClosed({id:'other',seconds:0}),false);
 assert.equal(await g.providerClosed({id:'provider-1',seconds:'0'}),false);
 advance(5000);assert.equal(g.state,'unconfirmed');assert.equal(trace.filter(x=>x[0]==='finalize').length,0);
});
test('client stop and transport loss close once without guessing usage',async()=>{
 const {g,trace,advance}=setup();await g.providerStarted('provider-1');g.stop();g.transportLost();g.stop();advance(5000);
 assert.equal(g.state,'unconfirmed');assert.equal(trace.filter(x=>x[0]==='close').length,1);assert.equal(trace.filter(x=>x[0]==='finalize').length,0);
});
test('late bind and lost entitlement prevent streaming; rejected reconciliation stays unconfirmed',async()=>{
 const a=setup();a.advance(180001);assert.equal(await a.g.providerStarted('provider-late'),false);assert.equal(a.g.canForwardAudio(),false);
 const b=setup({bind:async()=>({ok:true,may_stream:false,stop_at:reservation.stop_at}),finalize:async()=>({ok:false})});
 assert.equal(await b.g.providerStarted('provider-2'),false);assert.equal(b.g.canForwardAudio(),false);
 assert.equal(await b.g.providerClosed({id:'provider-2',seconds:2}),false);assert.equal(b.g.state,'unconfirmed');
});

test('provider-initiated closure reconciles without redundant close command',async()=>{
 const {g,trace}=setup();await g.providerStarted('provider-1');
 assert.equal(await g.providerClosed({id:'provider-1',seconds:12}),true);
 assert.equal(g.state,'closed');assert.equal(trace.filter(x=>x[0]==='close').length,0);
});
test('6.9 accepts uncapped subscriber reservations but preserves strict legacy and individual validation',()=>{
 const q={allowed:true,budget_scope:'subscriber',lease_id:id,session_seconds:90,reserved_seconds:105,stop_at:new Date(START+90000).toISOString(),user_remaining_seconds:3495,shared_cap_enforced:false,shared_remaining_seconds:null};
 assert.equal(validatePilotLease(q,id,START,'subscriber').reservedSeconds,105);
 assert.equal(validatePilotLease({...q,founder_unlimited:true,user_remaining_seconds:null},id,START,'subscriber').sessionSeconds,90);
 assert.equal(validatePilotLease({...q,shared_cap_enforced:true,shared_remaining_seconds:17895},id,START,'subscriber').sessionSeconds,90);
 for(const invalid of [{...q,shared_remaining_seconds:1},{...q,shared_cap_enforced:true},{...q,shared_cap_enforced:'false'},{...q,user_remaining_seconds:null},{...q,user_remaining_seconds:3600}])assert.throws(()=>validatePilotLease(invalid,id,START,'subscriber'));
 assert.throws(()=>validatePilotLease({...reservation,shared_cap_enforced:false},id,START,'pilot'));
});
