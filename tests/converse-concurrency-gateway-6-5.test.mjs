import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {createSubscriberEdgeHandler,ROLLOUT_ACK,CONCURRENCY_ACK} from '../supabase/functions/converse-live-subscriber/edge.mjs';
import {createSupabaseAdapter,attachPilotClient,MODEL} from '../supabase/functions/_shared/converse-live-pilot-gateway.mjs';
import {validatePilotLease} from '../supabase/functions/_shared/converse-live-pilot-guard.mjs';
const USER='00000000-0000-4000-8000-000000000001',LEASE='00000000-0000-4000-8000-000000000002',TOKEN='fake.token.abcdefghijklmnop';
const tick=()=>new Promise(r=>setImmediate(r));
const request=(origin='capacitor://localhost')=>new Request('https://test.example.org/functions/v1/converse-live-subscriber',{headers:{Origin:origin,Upgrade:'websocket'}});
function fixture({reservation,denial,mayStream=true,scope='subscriber',reserveWait,markWait,markError=false,monitoring=false}={}){
 let now=Date.now(),t=0;const trace=[],events=[],timers=new Map();
 class Socket extends EventEmitter{constructor(){super();this.readyState=1;this.bufferedAmount=0;this.sent=[];}send(x){this.sent.push(typeof x==='string'?JSON.parse(x):x);}terminate(){if(this.readyState===3)return;this.readyState=3;this.emit('close');}event(m){this.emit('message',Buffer.from(JSON.stringify(m)),false);}}
 const client=new Socket(),provider=new Socket();provider.readyState=0;
 const stopAt=new Date(now+90000).toISOString();
 const q={allowed:true,budget_scope:'subscriber',lease_id:LEASE,session_seconds:90,reserved_seconds:105,stop_at:stopAt,user_remaining_seconds:3495,shared_remaining_seconds:495,...reservation};
 const db={authenticate:async token=>{trace.push('auth');return token===TOKEN?USER:null;},reserve:async(u,id)=>{trace.push('reserve');assert.equal(u,USER);assert.equal(id,LEASE);if(reserveWait)await reserveWait;return denial?{allowed:false,code:denial}:q;},bind:async(l,p)=>{trace.push('bind');assert.equal(l,LEASE);assert.equal(p,'provider1');return{ok:true,may_stream:mayStream,stop_at:stopAt};},finalize:async(l,p,s)=>{trace.push('finalize');assert.equal(l,LEASE);assert.equal(p,'provider1');return{ok:true,charged_seconds:Math.ceil(s)};}};
 db.markUnconfirmed=async l=>{trace.push('mark');assert.equal(l,LEASE);if(markWait)await markWait;if(markError)throw Error('failed');return {ok:true};};
 function advance(ms){now+=ms;for(const [key,timer] of [...timers])if(timer.at<=now){timers.delete(key);timer.fn();}}
 const controller=attachPilotClient(client,{enabled:true,budgetScope:scope,concurrentRollout:true,monitoring,telemetrySink:e=>events.push(e),db,onFinished:()=>trace.push('finished'),openProvider:()=>{trace.push('dial');return provider;},makeId:()=>LEASE,now:()=>now,schedule:(fn,ms)=>{timers.set(++t,{fn,at:now+ms});return t;},cancel:k=>timers.delete(k)});
 async function auth(extra={}){client.event({type:'authenticate',token:TOKEN,level:'A2',...extra});await tick();}
 async function ready(){await auth();provider.readyState=1;provider.emit('open');provider.event({type:'session.started',session:{id:'provider1',model:MODEL}});await tick();}
 async function finish(seconds){provider.event({type:'session.closed',session:{id:'provider1'},usage:{seconds},reason:'close_requested',private_metadata:'do not leak'});await tick();}
 return{client,provider,controller,trace,auth,ready,finish,q,advance,events};
}
test('concurrency needs both explicit opt-in flags and never accepts a mismatched configuration',()=>{
 const never=()=>{throw Error('must not upgrade')};
 const base={enabled:true,rolloutAck:ROLLOUT_ACK,db:{},upgrade:never};
 for(const opts of [{concurrencyEnabled:true},{concurrencyAck:CONCURRENCY_ACK},{concurrencyEnabled:true,concurrencyAck:'wrong'},{enabled:false,concurrencyEnabled:true,concurrencyAck:CONCURRENCY_ACK}]){
  assert.equal(createSubscriberEdgeHandler({...base,...opts})(request()).status,403);
 }
 for(const opts of [{},{concurrencyEnabled:true,concurrencyAck:CONCURRENCY_ACK}]){
  let upgrades=0;
  const h=createSubscriberEdgeHandler({...base,...opts,upgrade:()=>{upgrades++;throw Error('mock')}});
  assert.equal(h(request()).status,400);assert.equal(upgrades,1);
 }
 assert.throws(()=>createSupabaseAdapter({budgetScope:'pilot',concurrentRollout:true}),/invalid_concurrency_scope/);
});
test('v4 uses versioned reserve, bind and uncertainty RPCs, preserving trusted finalization',async()=>{
 const paths=[];
 const adapter=createSupabaseAdapter({budgetScope:'subscriber',concurrentRollout:true,url:'https://test.example.org/',anonKey:'anon',serviceKey:'service',fetcher:async(url,req)=>{
  paths.push(url.pathname);assert.equal(req.headers.Authorization,'Bearer service');return {ok:true,json:async()=>({ok:true})};
 }});
 await adapter.reserve(USER,LEASE);await adapter.bind(LEASE,'p');await adapter.markUnconfirmed(LEASE);await adapter.finalize(LEASE,'p',20);
 assert.deepEqual(paths,['/rest/v1/rpc/converse_live_reserve_v4','/rest/v1/rpc/converse_live_bind_v4','/rest/v1/rpc/converse_live_mark_unconfirmed_v4','/rest/v1/rpc/converse_live_finalize_v1']);
});
test('same-account and capacity denials never dial or record uncertainty',async()=>{
 for(const code of ['subscriber_session_active','subscriber_capacity_reached']){
  const f=fixture({denial:code});await f.auth();assert.deepEqual(f.trace,['auth','reserve','finished']);assert.equal(f.client.sent.at(-1).code,code);
 }
});
test('confirmed v4 closure settles normally without an uncertainty mark',async()=>{
 const f=fixture();await f.ready();f.client.event({type:'stop'});await f.finish(44.5);
 assert.deepEqual(f.trace,['auth','reserve','dial','bind','finalize','finished']);assert.equal(f.controller.state,'closed');
});
test('unconfirmed transport closure holds worker lifetime until mark succeeds',async()=>{
 let release;const markWait=new Promise(r=>{release=r;});
 const f=fixture({markWait});await f.ready();f.client.event({type:'stop'});f.advance(5000);await tick();
 assert.equal(f.controller.state,'unconfirmed');assert.equal(f.trace.at(-1),'mark');assert(!f.trace.includes('finished'));
 release();await tick();assert.equal(f.trace.at(-1),'finished');assert(!f.trace.includes('finalize'));
});
test('disconnect during reservation waits to mark the committed lease and never dials',async()=>{
 let release;const reserveWait=new Promise(r=>{release=r;});
 const f=fixture({reserveWait});await f.auth();f.client.terminate();await tick();
 assert.deepEqual(f.trace,['auth','reserve']);
 release();await tick();assert.deepEqual(f.trace,['auth','reserve','mark','finished']);
});
test('failed uncertainty mark never releases or guesses provider usage',async()=>{
 const f=fixture({markError:true});await f.ready();f.client.event({type:'stop'});f.advance(5000);await tick();
 assert.equal(f.controller.state,'unconfirmed');assert.deepEqual(f.trace,['auth','reserve','dial','bind','mark','finished']);
});

test('v4 gateway emits only one private terminal telemetry record for confirmed or uncertain sessions',async()=>{
 const f=fixture({monitoring:true});await f.ready();f.client.event({type:'stop'});await f.finish(44.5);
 assert.equal(f.events.length,1);assert.equal(f.events[0].outcome,'confirmed');assert.equal(f.events[0].charged_seconds,45);assert.equal(f.events[0].ready,true);
 assert(!JSON.stringify(f.events).includes(USER));assert(!JSON.stringify(f.events).includes(LEASE));assert(!JSON.stringify(f.events).includes('provider1'));
 const g=fixture({monitoring:true,markError:true});await g.ready();g.client.event({type:'stop'});g.advance(5000);await tick();
 assert.equal(g.events.length,1);assert.equal(g.events[0].outcome,'unconfirmed');assert.equal(g.events[0].uncertainty_marked,false);assert.equal(g.events[0].charged_seconds,null);
 const d=fixture({monitoring:true,denial:'subscriber_capacity_reached'});await d.auth();assert.equal(d.events.length,1);assert.equal(d.events[0].outcome,'denied');assert.equal(d.events[0].dialed,false);
});
