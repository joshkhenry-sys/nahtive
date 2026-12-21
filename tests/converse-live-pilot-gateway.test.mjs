import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {attachPilotClient,createSupabaseAdapter,MODEL,VOICE} from '../services/converse-live-pilot/gateway.mjs';
const ID='00000000-0000-4000-8000-000000000011',USER='00000000-0000-4000-8000-000000000012',TOKEN='test.jwt.abcdefghijklmnop';
class Socket extends EventEmitter{
 constructor(readyState=1){super();this.readyState=readyState;this.bufferedAmount=0;this.sent=[];}
 send(data){assert.equal(this.readyState,1);this.sent.push(typeof data==='string'?JSON.parse(data):data);}
 terminate(){if(this.readyState!==3){this.readyState=3;this.emit('close');}}
 open(){this.readyState=1;this.emit('open');}
 event(obj){this.emit('message',Buffer.from(JSON.stringify(obj)),false);}
 pcm(n){this.emit('message',Buffer.alloc(n),true);}
}
const flush=()=>new Promise(r=>setImmediate(r));
function fixture(opts={}){
 let time=1000000,id=0;const timers=new Map(),trace=[],client=new Socket(),up=new Socket(0);
 const clock={now:()=>time,schedule(fn,ms){timers.set(++id,{fn,at:time+ms});return id;},cancel(id){timers.delete(id);}};
 const reservation={allowed:true,lease_id:ID,session_seconds:180,reserved_seconds:195,stop_at:new Date(time+180000).toISOString(),user_remaining_seconds:3405,pilot_remaining_seconds:405};
 const db={
  authenticate:async(token)=>{trace.push(['auth',token]);return USER;},
  reserve:async(u,l)=>{trace.push(['reserve',u,l]);return reservation;},
  bind:async(l,p)=>{trace.push(['bind',l,p]);return{ok:true,may_stream:true,stop_at:reservation.stop_at};},
  finalize:async(l,p,s)=>{trace.push(['finalize',l,p,s]);return{ok:true,charged_seconds:Math.ceil(s)};},
  ...opts.db
 };
 const c=attachPilotClient(client,{enabled:true,db,openProvider:({user})=>{trace.push(['dial',user]);return up;},makeId:()=>ID,...clock,...opts.options});
 const auth=async(level='A2')=>{client.event({type:'authenticate',token:TOKEN,level});await flush();};
 const started=async()=>{up.open();up.event({type:'session.started',session:{id:'p1',model:MODEL}});await flush();};
 const ready=async()=>{await auth();await started();};
 const finish=async(seconds=30)=>{up.event({type:'session.closed',session:{id:'p1'},usage:{seconds},reason:'close_requested'});await flush();};
 function advance(ms,run=true){time+=ms;if(run)for(const [k,v] of [...timers])if(v.at<=time&&timers.delete(k))v.fn();}
 return{client,up,trace,c,auth,started,ready,finish,advance,reservation};
}
test('default deny never authenticates, reserves or dials',async()=>{const f=fixture({options:{enabled:false}});await f.auth();assert.deepEqual(f.trace,[]);assert.equal(f.client.readyState,3);});
test('invalid bearer, denied reservation, and failed reserve cannot dial',async()=>{
 for(const db of [{authenticate:async()=>null},{reserve:async()=>({allowed:false,code:'pilot_not_enabled'})},{reserve:async()=>{throw Error('rpc');}},{reserve:async()=>({allowed:true})}]){
  const f=fixture({db});await f.auth();assert(!f.trace.some(x=>x[0]==='dial'));assert.equal(f.client.readyState,3);
 }
});
test('reserves before provider and uses fixed natural voice and no tools',async()=>{
 const f=fixture();await f.auth();assert.deepEqual(f.trace.map(x=>x[0]),['auth','reserve','dial']);await f.started();
 const s=f.up.sent[0].session;assert.equal(s.model,MODEL);assert.equal(s.audio.output.voice,VOICE);assert.equal(s.store,false);assert.deepEqual(s.delegation,{type:'client'});assert.equal(s.speech_eagerness,'medium');assert.match(s.instructions,/Backchannel policy:.*DURING/);assert.match(s.instructions,/Interruption policy:.*yield promptly/);assert.match(s.instructions,/Delegation policy:.*Do not delegate/);
 assert.equal(f.c.state,'active');assert.equal(f.client.sent.at(-1).type,'ready');
 f.client.pcm(960);assert.deepEqual(f.up.sent.at(-1),{type:'session.input_audio.append',audio:Buffer.alloc(960).toString('base64')});
 f.up.event({type:'session.output_audio.delta',delta:Buffer.alloc(960).toString('base64')});
 assert.deepEqual(f.client.sent.at(-1),Buffer.alloc(960));
 f.up.event({type:'session.output_transcript.delta',delta:'Hola'});assert.deepEqual(f.client.sent.at(-1),{type:'transcript',speaker:'partner',delta:'Hola'});
 f.client.event({type:'stop'});assert.equal(f.up.sent.at(-1).type,'session.close');await f.finish(10.2);assert.deepEqual(f.trace.at(-1),['finalize',ID,'p1',10.2]);assert.equal(f.c.state,'closed');
});
test('client command injection and forged usage never reach provider or finalize',async()=>{
 for(const command of [{type:'session.closed',usage:{seconds:0}},{type:'session.start',model:'other'},{type:'session.update'},{type:'authenticate',token:TOKEN,level:'A2'},{type:'stop',seconds:0}]){
  const f=fixture();await f.ready();f.client.event(command);assert.equal(f.up.sent.at(-1).type,'session.close');assert(!f.trace.some(x=>x[0]==='finalize'));
 }
});
test('bad and excessive PCM frames stop without forwarding',async()=>{
 for(const n of [0,1,4802]){const f=fixture();await f.ready();f.client.pcm(n);assert.equal(f.up.sent.at(-1).type,'session.close');}
 const f=fixture();await f.ready();for(let i=0;i<6;i++)f.client.pcm(4800);assert.equal(f.up.sent.filter(x=>x.type==='session.input_audio.append').length,5);assert.equal(f.up.sent.at(-1).type,'session.close');
});
test('disconnect during auth, reserve or startup never opens a late provider session',async()=>{
 let release;const f=fixture({db:{reserve:()=>new Promise(r=>release=r)}});await f.auth();f.client.terminate();release(f.reservation);await flush();assert(!f.trace.some(x=>x[0]==='dial'));
 const g=fixture();await g.auth();g.client.terminate();assert.equal(g.up.readyState,3);g.up.open();assert.equal(g.up.sent.length,0);assert.equal(g.up.readyState,3);
});
test('close requested before session.started binds late provider only for settlement',async()=>{
 const f=fixture();await f.auth();f.up.open();f.client.event({type:'stop'});assert.equal(f.up.sent.length,1);
 f.up.event({type:'session.started',session:{id:'p1',model:MODEL}});await flush();
 assert.equal(f.up.sent.at(-1).type,'session.close');assert(!f.client.sent.some(x=>x.type==='ready'));await f.finish(2);assert.equal(f.c.state,'closed');
});
test('deadline applies even with delayed timers; missing final event is unconfirmed',async()=>{
 const f=fixture();await f.ready();f.advance(180001,false);f.client.pcm(960);assert.equal(f.up.sent.at(-1).type,'session.close');f.advance(5000);assert.equal(f.c.state,'unconfirmed');assert.equal(f.up.readyState,3);assert(!f.trace.some(x=>x[0]==='finalize'));
});
test('input inactivity and provider backpressure stop',async()=>{
 const f=fixture();await f.ready();f.advance(20001);assert.equal(f.up.sent.at(-1).type,'session.close');
 const g=fixture();await g.ready();g.up.bufferedAmount=100000;g.client.pcm(960);assert.equal(g.c.state,'closing');
});
test('usage cap stops, final usage cannot fall below provider snapshot',async()=>{
 const f=fixture();await f.ready();f.up.event({type:'session.usage.updated',usage:{seconds:180}});assert.equal(f.up.sent.at(-1).type,'session.close');await f.finish(0);assert(!f.trace.some(x=>x[0]==='finalize'));f.advance(5000);assert.equal(f.c.state,'unconfirmed');
 const g=fixture();await g.ready();g.up.event({type:'session.usage.updated',usage:{seconds:180}});await g.finish(197);assert.equal(g.c.state,'closed');assert.deepEqual(g.trace.at(-1),['finalize',ID,'p1',197]);
});
test('wrong provider identity or model and rejected bind never allow stream',async()=>{
 const f=fixture();await f.auth();f.up.open();f.up.event({type:'session.started',session:{id:'p1',model:'other'}});await flush();assert(!f.client.sent.some(x=>x.type==='ready'));
 const g=fixture({db:{bind:async()=>({ok:false})}});await g.ready();assert(!g.client.sent.some(x=>x.type==='ready'));assert.equal(g.c.state,'closing');
 const h=fixture();await h.ready();h.up.event({type:'session.closed',session:{id:'wrong'},usage:{seconds:0}});await flush();assert(!h.trace.some(x=>x[0]==='finalize'));h.advance(5000);assert.equal(h.c.state,'unconfirmed');
});
test('Supabase auth and RPC credentials stay separate; failure is not an entitlement',async()=>{
 const seen=[];const db=createSupabaseAdapter({url:'https://example.org/',anonKey:'anon-test',serviceKey:'service-test',fetcher:async(url,req)=>{seen.push([url.pathname,req]);return{ok:true,json:async()=>url.pathname==='/auth/v1/user'?{id:USER}:{allowed:true}};}});
 assert.equal(await db.authenticate(TOKEN),USER);await db.reserve(USER,ID);
 assert.equal(seen[0][1].headers.Authorization,'Bearer '+TOKEN);assert.equal(seen[0][1].headers.apikey,'anon-test');assert.equal(seen[1][1].headers.Authorization,'Bearer service-test');assert.deepEqual(JSON.parse(seen[1][1].body),{p_user:USER,p_lease:ID});
});
