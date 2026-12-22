import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {createSubscriberEdgeHandler,ROLLOUT_ACK} from '../supabase/functions/converse-live-subscriber/edge.mjs';
import {createSupabaseAdapter,attachPilotClient,MODEL} from '../supabase/functions/_shared/converse-live-pilot-gateway.mjs';
import {validatePilotLease} from '../supabase/functions/_shared/converse-live-pilot-guard.mjs';
const USER='00000000-0000-4000-8000-000000000001',LEASE='00000000-0000-4000-8000-000000000002',TOKEN='fake.token.abcdefghijklmnop';
const tick=()=>new Promise(r=>setImmediate(r));
const request=(origin='capacitor://localhost')=>new Request('https://test.example.org/functions/v1/converse-live-subscriber',{headers:{Origin:origin,Upgrade:'websocket'}});
test('separate subscriber endpoint requires both explicit flags; no auth, upgrade or provider traffic when disabled',()=>{
 const never=()=>{throw Error('Must not initiate a connection');};
 for(const opts of [{},{enabled:true},{rolloutAck:ROLLOUT_ACK},{enabled:true,rolloutAck:'incorrect'}]){
  const handler=createSubscriberEdgeHandler({...opts,db:{authenticate:never,reserve:never,bind:never,finalize:never},upgrade:never,keepAlive:never,openProvider:never});
  assert.equal(handler(request()).status,403);
 }
 const enabled=createSubscriberEdgeHandler({enabled:true,rolloutAck:ROLLOUT_ACK,db:{},upgrade:never});
 for(const origin of ['null','https://www.nahtive.com.evil','https://example.org','http://localhost'])assert.equal(enabled(request(origin)).status,403);
});
test('subscriber adapter uses only v3 reserve and bind and trusted v1 finalization, with correct Auth and RPC credentials',async()=>{
 const seen=[];
 const adapter=createSupabaseAdapter({budgetScope:'subscriber',url:'https://test.example.org/',anonKey:'anon',serviceKey:'service',fetcher:async(url,req)=>{
  seen.push({path:url.pathname,auth:req.headers.Authorization,body:req.body&&JSON.parse(req.body)});
  return {ok:true,json:async()=>url.pathname==='/auth/v1/user'?{id:USER}:{ok:true}};
 }});
 assert.equal(await adapter.authenticate(TOKEN),USER);await adapter.reserve(USER,LEASE);await adapter.bind(LEASE,'provider');await adapter.finalize(LEASE,'provider',10);
 assert.deepEqual(seen.map(x=>x.path),['/auth/v1/user','/rest/v1/rpc/converse_live_reserve_v3','/rest/v1/rpc/converse_live_bind_v3','/rest/v1/rpc/converse_live_finalize_v1']);
 assert.equal(seen[0].auth,'Bearer '+TOKEN);assert(seen.slice(1).every(x=>x.auth==='Bearer service'));
 assert.deepEqual(seen[1].body,{p_user:USER,p_lease:LEASE});
 assert.throws(()=>createSupabaseAdapter({budgetScope:'anything'}),/invalid_budget_scope/);
});
function fixture({reservation,denial,mayStream=true,scope='subscriber'}={}){
 let now=Date.now(),t=0;const trace=[],timers=new Map();
 class Socket extends EventEmitter{constructor(){super();this.readyState=1;this.bufferedAmount=0;this.sent=[];}send(x){this.sent.push(typeof x==='string'?JSON.parse(x):x);}terminate(){if(this.readyState===3)return;this.readyState=3;this.emit('close');}event(m){this.emit('message',Buffer.from(JSON.stringify(m)),false);}}
 const client=new Socket(),provider=new Socket();provider.readyState=0;
 const stopAt=new Date(now+90000).toISOString();
 const q={allowed:true,budget_scope:'subscriber',lease_id:LEASE,session_seconds:90,reserved_seconds:105,stop_at:stopAt,user_remaining_seconds:3495,shared_remaining_seconds:495,...reservation};
 const db={authenticate:async token=>{trace.push('auth');return token===TOKEN?USER:null;},reserve:async(u,id)=>{trace.push('reserve');assert.equal(u,USER);assert.equal(id,LEASE);return denial?{allowed:false,code:denial}:q;},bind:async(l,p)=>{trace.push('bind');assert.equal(l,LEASE);assert.equal(p,'provider1');return{ok:true,may_stream:mayStream,stop_at:stopAt};},finalize:async(l,p,s)=>{trace.push('finalize');assert.equal(l,LEASE);assert.equal(p,'provider1');return{ok:true,charged_seconds:Math.ceil(s)};}};
 const controller=attachPilotClient(client,{enabled:true,budgetScope:scope,db,openProvider:()=>{trace.push('dial');return provider;},makeId:()=>LEASE,now:()=>now,schedule:(fn,ms)=>{timers.set(++t,{fn,at:now+ms});return t;},cancel:k=>timers.delete(k)});
 async function auth(extra={}){client.event({type:'authenticate',token:TOKEN,level:'A2',...extra});await tick();}
 async function ready(){await auth();provider.readyState=1;provider.emit('open');provider.event({type:'session.started',session:{id:'provider1',model:MODEL}});await tick();}
 async function finish(seconds){provider.event({type:'session.closed',session:{id:'provider1'},usage:{seconds},reason:'close_requested',private_metadata:'do not leak'});await tick();}
 return{client,provider,controller,trace,auth,ready,finish,q};
}
test('subscriber and pilot leases are not interchangeable; malformed or excessive caps never dial',async()=>{
 for(const reservation of [{budget_scope:undefined},{lease_id:'wrong'},{session_seconds:180,reserved_seconds:195},{shared_remaining_seconds:180000},{user_remaining_seconds:3600},{pilot_remaining_seconds:495}]){
  const f=fixture({reservation});await f.auth();assert(!f.trace.includes('dial'));assert.equal(f.client.readyState,3);
 }
 const f=fixture({scope:'pilot'});await f.auth();assert(!f.trace.includes('dial'));
});
test('denied rollout, free/uninvited user or exhausted budget cannot dial; scope injection rejected before auth',async()=>{
 for(const code of ['subscriber_rollout_disabled','subscriber_not_enabled','live_allowance_reached','pilot_session_unconfirmed','pilot_overrun_review']){
  const f=fixture({denial:code});await f.auth();assert.deepEqual(f.trace,['auth','reserve']);assert.equal(f.client.sent.at(-1).code,code);
 }
 const g=fixture();await g.auth({budgetScope:'pilot'});assert.deepEqual(g.trace,[]);
});
test('valid subscriber flow uses same model, reconciles provider closure and sends only own confirmed balance',async()=>{
 const f=fixture();await f.ready();assert.deepEqual(f.trace,['auth','reserve','dial','bind']);assert(f.client.sent.some(x=>x.type==='ready'));assert.equal(f.provider.sent[0].session.model,MODEL);
 f.client.emit('message',Buffer.alloc(960),true);assert.equal(f.provider.sent.at(-1).type,'session.input_audio.append');
 f.client.event({type:'stop'});assert.equal(f.provider.sent.at(-1).type,'session.close');await f.finish(57.2);
 assert.equal(f.controller.state,'closed');assert.deepEqual(f.client.sent.at(-1).usage,{scope:'subscriber',chargedSeconds:58,overrun:false,userRemainingSeconds:3542});
 assert(!JSON.stringify(f.client.sent).includes('shared_remaining_seconds'));assert(!JSON.stringify(f.client.sent).includes('pilotRemainingSeconds'));assert(!JSON.stringify(f.client.sent).includes('provider1'));assert(!JSON.stringify(f.client.sent).includes('private_metadata'));
});
test('revoked subscriber before provider bind receives no ready or audio; overrun preserves actual charge and zero display balance',async()=>{
 const f=fixture({mayStream:false});await f.ready();assert(!f.client.sent.some(x=>x.type==='ready'));assert.equal(f.provider.sent.at(-1).type,'session.close');await f.finish(1);assert.equal(f.controller.state,'closed');
 const g=fixture();await g.ready();g.client.event({type:'stop'});await g.finish(106.2);assert.deepEqual(g.client.sent.at(-1).usage,{scope:'subscriber',chargedSeconds:107,overrun:true,userRemainingSeconds:0});
});
test('v3 validation uses 90-second ceiling and 60-minute account cap',()=>{
 const f=fixture();assert.equal(validatePilotLease(f.q,LEASE,Date.now(),'subscriber').sessionSeconds,90);
 assert.throws(()=>validatePilotLease(f.q,LEASE,Date.now(),'pilot'));
 f.controller.stop();
});
