import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {WebSocket,WebSocketServer} from 'ws';
import {createPilotServer} from './server.mjs';
const ORIGIN='https://staging.example.org',USER='00000000-0000-4000-8000-000000000001';
async function listen(server){server.listen(0,'127.0.0.1');await once(server,'listening');return 'ws://127.0.0.1:'+server.address().port;}
function next(ws){return once(ws,'message').then(([data,binary])=>binary?data:JSON.parse(data.toString()));}
test('disabled and disallowed origin reject before socket or billing',async()=>{
 const {server,shutdown}=createPilotServer();const url=await listen(server);
 try{const ws=new WebSocket(url+'/v1/converse/pilot',{origin:ORIGIN});const error=await once(ws,'error');assert.match(error[0].message,/403/);}finally{shutdown();}
});
test('real local WebSockets authenticate, stream PCM, and reconcile provider closure', {timeout:8000},async()=>{
 const provider=new WebSocketServer({port:0,host:'127.0.0.1'});await once(provider,'listening');
 const trace=[];const deadline=new Date(Date.now()+180000).toISOString();let client;
 provider.on('connection',p=>p.on('message',raw=>{
  const m=JSON.parse(raw.toString());trace.push(m.type);
  if(m.type==='session.start'){assert.equal(m.session.model,'gpt-live-1.2');assert.equal(m.session.audio.output.voice,'luciernaga');p.send(JSON.stringify({type:'session.started',session:{id:'local-provider',model:'gpt-live-1.2'}}));}
  if(m.type==='session.input_audio.append')p.send(JSON.stringify({type:'session.output_audio.delta',delta:m.audio}));
  if(m.type==='session.close')p.send(JSON.stringify({type:'session.closed',session:{id:'local-provider'},usage:{seconds:4.3}}));
 }));
 const db={authenticate:async token=>{assert.equal(token,'fake.token.abcdefghijklmnop');trace.push('auth');return USER;},
  reserve:async(user,id)=>{assert.equal(user,USER);trace.push('reserve');return{allowed:true,lease_id:id,session_seconds:180,reserved_seconds:195,user_remaining_seconds:3405,pilot_remaining_seconds:405,stop_at:deadline};},
  bind:async()=>({ok:true,may_stream:true,stop_at:deadline}),finalize:async(id,p,s)=>{assert.equal(p,'local-provider');assert.equal(s,4.3);trace.push('finalize');return{ok:true,charged_seconds:5};}};
 const app=createPilotServer({enabled:true,origins:new Set([ORIGIN]),db,openProvider:()=>new WebSocket('ws://127.0.0.1:'+provider.address().port)});
 const url=await listen(app.server);
 try{
  const denied=new WebSocket(url+'/v1/converse/pilot',{origin:'https://wrong.example.org'});assert.match((await once(denied,'error'))[0].message,/403/);assert.deepEqual(trace,[]);
  client=new WebSocket(url+'/v1/converse/pilot',{origin:ORIGIN});await once(client,'open');
  let pending=next(client);client.send(JSON.stringify({type:'authenticate',token:'fake.token.abcdefghijklmnop',level:'A2'}));
  const ready=await pending;assert.equal(ready.type,'ready');assert.equal(ready.sessionSeconds,180);assert(ready.remainingMs>175000&&ready.remainingMs<=180000);assert.deepEqual(trace,['auth','reserve','session.start']);
  pending=next(client);client.send(Buffer.alloc(960,5));assert.deepEqual(await pending,Buffer.alloc(960,5));
  const events=[];client.on('message',(d,b)=>{if(!b)events.push(JSON.parse(d.toString()));});
  const ended=once(client,'close');client.send(JSON.stringify({type:'stop'}));await ended;
  assert.deepEqual(trace,['auth','reserve','session.start','session.input_audio.append','session.close','finalize']);assert(events.some(e=>e.type==='ended'&&e.confirmed&&e.usage.chargedSeconds===5&&e.usage.pilotRemainingSeconds===595));
 }finally{client?.terminate();app.shutdown();for(const p of provider.clients)p.terminate();provider.close();}
});
test('unauthenticated client never reserves or dials', {timeout:4000}, async()=>{
 let reserved=0,dialed=0;
 const app=createPilotServer({enabled:true,origins:new Set([ORIGIN]),db:{authenticate:async()=>null,reserve:async()=>{reserved++;}},openProvider:()=>{dialed++;}});
 const url=await listen(app.server);let client;
 try{
  client=new WebSocket(url+'/v1/converse/pilot',{origin:ORIGIN});await once(client,'open');
  const closed=once(client,'close');client.send(JSON.stringify({type:'authenticate',token:'fake.token.abcdefghijklmnop',level:'A2'}));await closed;
  assert.equal(reserved,0);assert.equal(dialed,0);
 }finally{client?.terminate();app.shutdown();}
});
test('health reports disabled and no arbitrary routes are exposed', {timeout:4000}, async()=>{
 const app=createPilotServer();const url=(await listen(app.server)).replace('ws:','http:');
 try{
  const r=await fetch(url+'/health');assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true,enabled:false});assert.equal((await fetch(url+'/other')).status,404);
 }finally{app.shutdown();}
});
