import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {createEdgeHandler} from '../supabase/functions/converse-live-pilot/edge.mjs';
const origin='https://preview.example.org',user='00000000-0000-4000-8000-000000000001';
const request=(o=origin,upgrade='websocket')=>new Request('https://example.org/functions/v1/converse-live-pilot',{headers:{Origin:o,Upgrade:upgrade}});
const tick=()=>new Promise(r=>setImmediate(r));
function fixture({seconds=90,enabled=true,allow=true}={}){
 const trace=[],provider=new EventEmitter();let lifetime;
 provider.readyState=1;provider.bufferedAmount=0;provider.send=(data)=>trace.push(JSON.parse(data));provider.terminate=()=>{provider.readyState=3;};
 const socket=new EventTarget();socket.readyState=1;socket.bufferedAmount=0;socket.sent=[];socket.send=data=>socket.sent.push(data);socket.close=()=>{socket.readyState=3;socket.dispatchEvent(new Event('close'));};
 const emit=(type,data)=>provider.emit('message',Buffer.from(JSON.stringify({type,...data})),false);
 const wsMsg=data=>socket.dispatchEvent(new MessageEvent('message',{data}));
 const stop=new Date(Date.now()+seconds*1000).toISOString();
 const handler=createEdgeHandler({origin,enabled,upgrade:()=>({socket,response:new Response('mock upgrade')}),keepAlive:p=>{lifetime=p;},openProvider:()=>{trace.push('dial');return provider;},
 db:{authenticate:async()=>user,reserve:async(u,id)=>allow?{allowed:true,lease_id:id,session_seconds:seconds,reserved_seconds:seconds+15,user_remaining_seconds:3600-seconds-15,pilot_remaining_seconds:600-seconds-15,stop_at:stop}:{allowed:false},bind:async()=>({ok:true,may_stream:true,stop_at:stop}),finalize:async()=>({ok:true,charged_seconds:5})}});
 async function start(){assert.equal(handler(request()).status,200);wsMsg(JSON.stringify({type:'authenticate',token:'fake.token.abcdefghijklmnop',level:'A2'}));await tick();}
 return {handler,socket,provider,trace,start,wsMsg,emit,get lifetime(){return lifetime;}};
}
test('requires exact origin and upgrade; disabled gateway rejects without opening socket',()=>{
 const f=fixture();assert.equal(f.handler(request('https://wrong.example.org')).status,403);assert.equal(f.handler(request(origin,'no')).status,426);assert.equal(f.trace.length,0);assert.equal(fixture({enabled:false}).handler(request()).status,403);
});
test('denied user and oversized lease both fail closed before provider dial',async()=>{
 for(const opts of [{allow:false},{seconds:180}]){const f=fixture(opts);await f.start();await f.lifetime;assert.equal(f.trace.length,0);assert.equal(f.socket.readyState,3);}
});
test('Edge browser adapter authenticates, forwards actual binary frames, closes and settles',async()=>{
 const f=fixture();await f.start();assert.deepEqual(f.trace,['dial']);f.provider.emit('open');assert.equal(f.trace[1].type,'session.start');
 f.emit('session.started',{session:{id:'edge-test',model:'gpt-live-1.2'}});await tick();assert.equal(JSON.parse(f.socket.sent[0]).type,'ready');
 f.wsMsg(new Uint8Array(960).buffer);assert.equal(f.trace.at(-1).type,'session.input_audio.append');
 f.emit('session.output_audio.delta',{delta:Buffer.alloc(960,3).toString('base64')});await tick();assert.deepEqual(f.socket.sent.at(-1),new Uint8Array(960).fill(3));
 f.wsMsg(JSON.stringify({type:'stop'}));assert.equal(f.trace.at(-1).type,'session.close');f.emit('session.closed',{session:{id:'edge-test'},usage:{seconds:4.5}});await f.lifetime;
 assert(f.socket.sent.some(x=>typeof x==='string'&&JSON.parse(x).confirmed===true));assert.equal(f.provider.readyState,3);
});
test('mobile origins enter the existing authentication gate, not the provider; null and spoofed origins rejected',async()=>{
 const entry=await import('node:fs/promises').then(fs=>fs.readFile(new URL('../supabase/functions/converse-live-pilot/index.ts',import.meta.url),'utf8'));
 const literal=entry.match(/const origins = \[(.*?)\];/)?.[1];assert(literal);
 const origins=literal.split(',').map(s=>s.trim().replace(/^'|'$/g,''));
 assert(origins.includes('https://www.nahtive.com'));assert(origins.includes('capacitor://localhost'));assert(origins.includes('https://localhost'));
 let dials=0,reservations=0;
 const socket=new EventTarget();socket.readyState=1;socket.send=()=>{};socket.close=()=>{socket.readyState=3;socket.dispatchEvent(new Event('close'));};
 let lifetime;
 const handler=createEdgeHandler({origin:origins,enabled:true,upgrade:()=>({socket,response:new Response('mock upgrade')}),keepAlive:p=>lifetime=p,openProvider:()=>{dials++;},db:{authenticate:async()=>null,reserve:async()=>{reservations++;}}});
 for(const o of ['null','file://','https://localhost.evil','http://localhost','capacitor://evil','https://evil.example.org'])assert.equal(handler(request(o)).status,403);
 for(const o of ['capacitor://localhost','https://localhost']){
  socket.readyState=1;assert.equal(handler(request(o)).status,200);
  socket.dispatchEvent(new MessageEvent('message',{data:JSON.stringify({type:'authenticate',token:'fake.token.abcdefghijklmnop',level:'A2'})}));
  await lifetime;assert.equal(dials,0);assert.equal(reservations,0);
 }
});
