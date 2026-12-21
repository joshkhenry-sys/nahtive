const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {createClient,config,tokenMatches}=require('../src/audio/converse-pilot-client.js');
const {patch}=require('../mobile/install-converse-live-pilot.cjs');
const settings={enabled:true,endpoint:'wss://pilot.example.org/v1/converse/pilot',issuer:'https://staging.example.org/auth/v1'};
const token=issuer=>'header.'+Buffer.from(JSON.stringify({iss:issuer,exp:Date.now()/1000+3600})).toString('base64url')+'.signature';
function fixture(overrides={}){
 let t=100000,id=0;const timers=new Map(),trace=[],statuses=[],transcripts=[];
 const socket={readyState:0,bufferedAmount:0,sent:[],send(x){this.sent.push(typeof x==='string'?JSON.parse(x):x);},close(){this.readyState=3;this.onclose?.();},open(){this.readyState=1;this.onopen?.();},event(x){this.onmessage?.({data:JSON.stringify(x)});}};
 let callbacks;
 const audio={prepare:async()=>{trace.push('prepare');},start(){trace.push('start');},play(x){trace.push(['play',x.byteLength]);},close(){trace.push('close');}};
 const client=createClient({settings,level:'A2',getToken:async()=>token(settings.issuer),makeSocket:url=>{trace.push(['dial',url]);return socket;},makeAudio:o=>{callbacks=o;return audio;},notify:e=>statuses.push(e),onTranscript:(...x)=>transcripts.push(x),now:()=>t,schedule:(fn,ms)=>{timers.set(++id,{fn,at:t+ms});return id;},cancel:k=>timers.delete(k),...overrides});
 async function ready(extra={}){assert.equal(await client.start(),true);socket.open();socket.event({type:'ready',sessionSeconds:180,...extra});}
 return{client,socket,audio,trace,statuses,transcripts,ready,frame:()=>callbacks.onFrame(new ArrayBuffer(960)),fault:()=>callbacks.onFault(),playback:playing=>callbacks.onPlayback(playing),advance(ms){t+=ms;for(const [k,v] of [...timers])if(v.at<=t&&timers.delete(k))v.fn();}};
}
test('configuration is opt in and rejects arbitrary or insecure endpoint shapes',()=>{
 assert.equal(config({enabled:false}),null);assert.equal(config({...settings,endpoint:'ws://pilot.example.org/v1/converse/pilot'}),null);
 assert.equal(config({...settings,endpoint:settings.endpoint+'?token=bad'}),null);assert.equal(config({...settings,issuer:'https://bad.example.org/'}),null);
 assert.equal(config(settings).endpoint,settings.endpoint);assert(config({...settings,endpoint:'wss://staging.example.org/functions/v1/converse-live-pilot'}));assert.equal(config({...settings,endpoint:'wss://wrong.example.org/functions/v1/converse-live-pilot'}),null);assert(tokenMatches(token(settings.issuer),settings.issuer));assert(!tokenMatches(token('https://production.example.org/auth/v1'),settings.issuer));
});
test('mic must prepare before opening gateway; no audio before ready',async()=>{
 const f=fixture();assert(await f.client.start());assert.deepEqual(f.trace,['prepare',['dial',settings.endpoint]]);f.socket.open();
 assert.equal(f.socket.sent[0].type,'authenticate');assert.equal(f.socket.sent[0].level,'A2');f.frame();assert.equal(f.socket.sent.length,1);
 f.socket.event({type:'ready',sessionSeconds:180});f.frame();assert.equal(f.trace[2],'start');assert.equal(f.socket.sent[1].byteLength,960);
 f.socket.onmessage({data:new ArrayBuffer(960)});assert.deepEqual(f.trace.at(-1),['play',960]);f.socket.event({type:'transcript',speaker:'partner',delta:'Hola'});assert.deepEqual(f.transcripts,[['partner','Hola']]);
 assert(f.statuses.some(x=>x.type==='first_audio'));const ended=f.client.stop();assert.equal(f.socket.sent.at(-1).type,'stop');f.frame();assert.equal(f.socket.sent.at(-1).type,'stop');f.socket.event({type:'ended',confirmed:true});assert.equal((await ended).confirmed,true);
});
test('bad staging auth or missing device audio does not dial',async()=>{
 const f=fixture({getToken:async()=>token('https://production.example.org/auth/v1')});assert.equal(await f.client.start(),false);assert.equal((await f.client.ended).reason,'pilot_auth_mismatch');assert(!f.trace.some(x=>Array.isArray(x)&&x[0]==='dial'));
 const g=fixture({makeAudio:()=>({prepare:async()=>{throw Error('no mic');},close(){}})});assert.equal(await g.client.start(),false);assert.equal((await g.client.ended).reason,'audio_unavailable');
});
test('late permission completion after navigation cannot start a paid socket',async()=>{
 let release;const f=fixture({makeAudio:()=>({prepare:()=>new Promise(r=>release=r),close(){}})});
 const p=f.client.start();f.client.abandon();release();assert.equal(await p,false);assert.equal((await f.client.ended).reason,'navigation');assert.equal(f.socket.sent.length,0);
});
test('connection backlog, device fault, and hard cutoff stop microphone immediately',async()=>{
 const f=fixture();await f.ready();f.socket.bufferedAmount=50000;f.frame();assert.equal(f.socket.sent.at(-1).type,'stop');assert.equal(f.client.state,'stopping');f.advance(6501);assert.equal((await f.client.ended).confirmed,false);
 const g=fixture();await g.ready();g.fault();assert.equal(g.socket.sent.at(-1).type,'stop');
 const h=fixture();await h.ready();h.advance(180001);assert.equal(h.socket.sent.at(-1).type,'stop');assert.equal(h.client.state,'stopping');
});
test('server ending stops audio and requires explicit confirmed close',async()=>{
 const f=fixture();await f.ready();f.socket.event({type:'ending'});assert.equal(f.client.state,'stopping');f.frame();assert.equal(f.socket.sent.length,1);f.socket.close();assert.equal((await f.client.ended).confirmed,false);
});
test('quiet pauses do not end a session and the hard cutoff is still enforced',async()=>{
 const f=fixture();await f.ready();f.advance(26000);assert.equal(f.client.state,'active');f.frame();f.advance(30000);assert.equal(f.client.state,'active');f.frame();f.advance(124001);assert.equal(f.client.state,'stopping');assert.equal(f.socket.sent.at(-1).type,'stop');
 f.socket.event({type:'ended',confirmed:true,code:'stopped'});assert.deepEqual(await f.client.ended,{confirmed:true,reason:'session_limit'});
});
test('confirmed provider close preserves the reason rather than treating it as user stop',async()=>{
 const f=fixture();await f.ready();f.socket.event({type:'ending',code:'input_timeout'});f.socket.event({type:'ended',confirmed:true,code:'input_timeout'});assert.deepEqual(await f.client.ended,{confirmed:true,reason:'input_timeout'});
 const g=fixture();await g.ready();g.socket.event({type:'ended',confirmed:true,code:'provider_connection_lost'});assert.deepEqual(await g.client.ended,{confirmed:true,reason:'provider_connection_lost'});
});
test('playback backlog is distinguishable from a normal confirmed end',async()=>{
 const f=fixture();await f.ready();f.audio.play=()=>{throw Error('playback_backlog');};f.socket.onmessage({data:new ArrayBuffer(960)});assert.equal(f.client.state,'stopping');f.socket.event({type:'ended',confirmed:true,code:'stopped'});assert.deepEqual(await f.client.ended,{confirmed:true,reason:'playback_backlog'});
});
test('worklet generates exact 20ms frames at common sample rates with valid PCM16',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../src/audio/converse-pilot-worklet.js'),'utf8');
 for(const rate of [16000,24000,44100,48000]){
  let C;const frames=[];class Base{constructor(){this.port={postMessage:b=>frames.push(b),onmessage:null};}}
  vm.runInNewContext(source,{AudioWorkletProcessor:Base,registerProcessor:(n,c)=>C=c,sampleRate:rate,ArrayBuffer,DataView});
  const c=new C();c.port.onmessage({data:'start'});
  for(let n=0;n<rate;n+=128)c.process([[new Float32Array(Math.min(128,rate-n)).fill(.25)]],[[new Float32Array(128)]]);
  assert.equal(frames.length,50,'sample rate '+rate);assert(frames.every(b=>b.byteLength===960&&Math.abs(new DataView(b).getInt16(0,true)-8192)<=1));
  c.port.onmessage({data:'stop'});c.process([[new Float32Array(128)]],[[new Float32Array(128)]]);assert.equal(frames.length,50);
 }
});
test('web integration is idempotent and only adds pilot hooks; lesson remains untouched',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');assert.equal(patch(html),html);
 assert.match(html,/NahtiveConversePilotUI\?\.leave\(liveVoiceSession\)/);assert.match(html,/NahtiveConversePilotUI\?\.end\(liveVoiceSession\)/);
 assert.match(html,/if\(mode==='practice'\)\{if\(globalThis.NahtiveConversePilotUI\?\.startDefault\(\)\)return;return startTurnConverse\(\);\}/);
 const cfg=fs.readFileSync(path.join(__dirname,'../src/audio/converse-pilot-config.js'),'utf8');const sandbox={location:{origin:'https://nahtive.com'}};vm.runInNewContext(cfg,sandbox);assert.equal(sandbox.NahtiveConversePilotConfig.enabled,false);sandbox.location.origin='https://www.nahtive.com';vm.runInNewContext(cfg,sandbox);assert.equal(sandbox.NahtiveConversePilotConfig.enabled,true);
});

test('mic continues streaming while partner audio plays; no manual turn or send button',async()=>{
 const f=fixture();await f.ready();f.playback(true);
 f.socket.onmessage({data:new ArrayBuffer(960)});f.frame();f.frame();
 assert.equal(f.socket.sent.length,3);assert(f.socket.sent.slice(1).every(x=>x instanceof ArrayBuffer));
 f.playback(false);f.frame();assert.equal(f.socket.sent.length,4);
 assert.equal(f.client.state,'active');assert.equal(f.trace.filter(x=>x==='start').length,1);
 f.client.abandon();
});
test('founder Converse has no engine-switch control and never falls back on live start failure',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../src/audio/converse-pilot-ui.js'),'utf8');
 const elements=new Map(),span={textContent:'Start talking'},primary={querySelector:()=>span,setAttribute(n,v){this[n]=v},getAttribute(n){return this[n]}};
 const note={textContent:''};
 elements.set('practice-live-start',primary);
 const doc={querySelector:()=>note,getElementById:id=>elements.get(id)||null,createElement:()=>{throw Error('unexpected fallback control');}};
 let standardCalls=0;const statuses=[];
 const context={document:doc,location:{origin:'https://www.nahtive.com'},navigator:{},state:{user:{id:'owner'},plan:'pro',activeWorkspaceView:'conversation'},billingOwner:'owner',billingEntitlement:{founder:true},sbClient:{},liveVoiceSession:null,converseReviewBusy:false,lessonConversationBusy:false,phase5SpeakingBusy:false,converseStatus:x=>statuses.push(x),startTurnConverse:()=>{standardCalls++;}};
 context.NahtiveConversePilot={config:()=>({issuer:'https://issuer.example.org/auth/v1'})};
 context.NahtiveConversePilotConfig={enabled:true,clientOrigin:context.location.origin,founderOnly:true};
 vm.runInNewContext(source,context);const ui=context.NahtiveConversePilotUI;
 context.billingEntitlement={founder:false};ui.refresh();assert.equal(span.textContent,'Start talking');assert.equal(ui.startDefault(),false);assert(!elements.has('practice-live-pilot-standard'));context.billingEntitlement={founder:true};ui.refresh();assert.equal(span.textContent,'Start live conversation');
 assert.equal(ui.startDefault(),true);assert.match(statuses.at(-1),/Live conversation audio is unavailable/);assert.equal(standardCalls,0);
 assert(!elements.has('practice-live-pilot-standard'));assert.match(note.textContent,/up to 90 seconds/);
 assert.doesNotMatch(statuses.at(-1),/standard graded practice/i);
 elements.set('practice-live-pilot-standard',{remove:()=>elements.delete('practice-live-pilot-standard')});ui.refresh();assert(!elements.has('practice-live-pilot-standard'));
 context.liveVoiceSession={engine:'premium-live-pilot'};assert.equal(ui.startDefault(),true);ui.refresh();assert(!elements.has('practice-live-pilot-standard'));assert.equal(standardCalls,0);
 context.liveVoiceSession=null;context.state.plan='pro';context.billingOwner='different-user';ui.refresh();assert.equal(ui.startDefault(),false);assert.equal(span.textContent,'Start talking');assert.match(note.textContent,/get feedback/);assert(!elements.has('practice-live-pilot-standard'));
});

test('countdown follows server remaining lease rather than restarting the full timer',async()=>{
 const f=fixture();await f.ready({sessionSeconds:90,remainingMs:75000});
 assert.equal(f.statuses.at(-1).seconds,75);f.advance(1000);assert.equal(f.statuses.at(-1).seconds,74);
 f.advance(73999);assert.equal(f.client.state,'active');f.advance(1);assert.equal(f.client.state,'stopping');assert.equal(f.socket.sent.at(-1).type,'stop');
});
test('confirmed usage is displayed only from a valid server settlement',async()=>{
 const f=fixture();await f.ready();f.client.stop();
 const usage={chargedSeconds:58,pilotRemainingSeconds:315,overrun:false};
 f.socket.event({type:'ended',confirmed:true,usage});assert.deepEqual(await f.client.ended,{confirmed:true,reason:'user_stop',usage});
 const g=fixture();await g.ready();g.socket.event({type:'ended',confirmed:false,usage});assert.equal((await g.client.ended).usage,undefined);
 const h=fixture();await h.ready();h.socket.event({type:'ended',confirmed:true,usage:{...usage,pilotRemainingSeconds:601}});assert.equal((await h.client.ended).usage,undefined);
});
test('budget gate reason is preserved with no retry or old-engine start',async()=>{
 const f=fixture();assert(await f.client.start());f.socket.open();f.socket.event({type:'ending',code:'live_allowance_reached'});f.socket.close();
 assert.equal((await f.client.ended).reason,'live_allowance_reached');assert.equal(f.trace.filter(x=>Array.isArray(x)&&x[0]==='dial').length,1);
});
