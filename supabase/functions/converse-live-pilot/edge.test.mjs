// Local Deno HTTP upgrade using the actual native WebSocket and a fake provider.
import {Buffer} from "node:buffer";
import assert from 'node:assert/strict';
import {EventEmitter,once} from 'node:events';
import {WebSocket} from 'npm:ws@8.18.3';
import {createEdgeHandler} from './edge.mjs';
Deno.test('native Deno upgrade supports PCM audio and confirmed close',async()=>{
 const origin='https://pilot.example.org',p=new EventEmitter();let lifetime;
 p.readyState=1;p.bufferedAmount=0;p.terminate=()=>{p.readyState=3;};
 const event=(type,extra)=>queueMicrotask(()=>p.emit('message',Buffer.from(JSON.stringify({type,...extra})),false));
 p.send=raw=>{const m=JSON.parse(raw);if(m.type==='session.start'){assert.equal(m.session.model,'gpt-live-1.2');assert.equal(m.session.audio.output.voice,'luciernaga');event('session.started',{session:{id:'test',model:'gpt-live-1.2'}});}if(m.type==='session.input_audio.append')event('session.output_audio.delta',{delta:m.audio});if(m.type==='session.close')event('session.closed',{session:{id:'test'},usage:{seconds:1}});};
 const stopAt=new Date(Date.now()+90000).toISOString();
 const h=createEdgeHandler({origin,enabled:true,upgrade:req=>Deno.upgradeWebSocket(req),keepAlive:p=>{lifetime=p;},openProvider:()=>{queueMicrotask(()=>p.emit('open'));return p;},db:{
 authenticate:async()=> '00000000-0000-4000-8000-000000000001',
 reserve:async(u,id)=>({allowed:true,lease_id:id,session_seconds:90,reserved_seconds:105,user_remaining_seconds:3495,pilot_remaining_seconds:495,stop_at:stopAt}),
 bind:async()=>({ok:true,may_stream:true,stop_at:stopAt}),finalize:async()=>({ok:true,charged_seconds:1})
 }});
 const server=Deno.serve({hostname:'127.0.0.1',port:0,onListen(){}},h);
 const client=new WebSocket('ws://127.0.0.1:'+server.addr.port,{origin});const messages=[];
 client.on('message',(raw,binary)=>messages.push(binary?raw:JSON.parse(raw.toString())));
 const next=()=>once(client,'message');
 try{
  await once(client,'open');let result=next();client.send(JSON.stringify({type:'authenticate',token:'fake.token.abcdefghijklmnop',level:'A1'}));await result;
  assert.equal(messages.at(-1).type,'ready');assert(messages.at(-1).remainingMs>0&&messages.at(-1).remainingMs<=90000);result=next();client.send(Buffer.alloc(960,12));await result;assert.deepEqual(messages.at(-1),Buffer.alloc(960,12));
  const closed=once(client,'close');client.send(JSON.stringify({type:'stop'}));await closed;await lifetime;assert(messages.some(m=>m.confirmed===true&&m.usage?.chargedSeconds===1&&m.usage?.pilotRemainingSeconds===599));
 }finally{client.terminate();await server.shutdown();}
});
