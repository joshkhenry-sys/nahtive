const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createClient}=require('../src/audio/converse-pilot-client.js');
const {patch,install}=require('../mobile/install-native-converse-6-1.cjs');
const source=path.resolve(__dirname,'..');
const settings={enabled:true,endpoint:'wss://pilot.example.org/v1/converse/pilot',issuer:'https://staging.example.org/auth/v1'};
function transport(overrides={}){
 let t=100000,id=0,callbacks,closeCount=0;const timers=new Map(),statuses=[],played=[];
 const socket={readyState:0,bufferedAmount:0,sent:[],send(x){this.sent.push(typeof x==='string'?JSON.parse(x):x);},close(){this.readyState=3;this.onclose?.();},open(){this.readyState=1;this.onopen?.();},event(x){this.onmessage?.({data:JSON.stringify(x)});}};
 const audio={prepare:async()=>{},start(){},play(x){played.push(x.byteLength);},close(){closeCount++;if(overrides.throwClose)throw Error('close failed');}};
 const token='header.'+Buffer.from(JSON.stringify({iss:settings.issuer,exp:Date.now()/1000+3600})).toString('base64url')+'.signature';
 const c=createClient({settings,level:'A2',getToken:async()=>token,makeSocket:()=>socket,makeAudio:o=>{callbacks=o;return audio;},notify:e=>statuses.push(e),now:()=>t,schedule:(fn,ms)=>{timers.set(++id,{fn,at:t+ms});return id;},cancel:k=>timers.delete(k),...overrides});
 async function ready(){assert(await c.start());socket.open();socket.event({type:'ready',sessionSeconds:56,remainingMs:56000});}
 function advance(ms,run=true){t+=ms;if(run)for(const [k,v] of [...timers])if(v.at<=t&&timers.delete(k))v.fn();}
 return{c,socket,audio,statuses,played,ready,advance,closeCount:()=>closeCount,frame:()=>callbacks.onFrame(new ArrayBuffer(960))};
}
test('countdown warns 15 seconds before exact server lease cutoff; continuous two-way audio remains active',async()=>{
 const f=transport();await f.ready();assert.equal(f.statuses.at(-1).seconds,56);
 f.advance(41000);assert.equal(f.statuses.at(-1).seconds,15);assert.equal(f.statuses.at(-1).endingSoon,true);
 f.frame();f.socket.onmessage({data:new ArrayBuffer(960)});assert.equal(f.socket.sent.at(-1).byteLength,960);assert.deepEqual(f.played,[960]);
 f.advance(15000);assert.equal(f.c.state,'stopping');assert.equal(f.socket.sent.at(-1).type,'stop');
 f.socket.event({type:'ended',confirmed:true,usage:{chargedSeconds:58,pilotRemainingSeconds:13,overrun:false}});
 assert.equal((await f.c.ended).reason,'session_limit');assert.equal(f.closeCount(),1);
});
test('delayed mobile timer cannot send or play audio after the original deadline',async()=>{
 for(const incoming of [false,true]){
  const f=transport();await f.ready();f.advance(56001,false); // simulate suspended timer
  if(incoming)f.socket.onmessage({data:new ArrayBuffer(960)});else f.frame();
  assert.equal(f.c.state,'stopping');assert.deepEqual(f.socket.sent.slice(1),[{type:'stop'}]);assert.deepEqual(f.played,[]);
  f.socket.event({type:'ended',confirmed:true,code:'deadline'});assert.equal((await f.c.ended).reason,'session_limit');
 }
});
test('server ending settles even if native audio closure throws, and does not close twice',async()=>{
 const f=transport({throwClose:true});await f.ready();f.socket.event({type:'ending',code:'deadline'});assert.equal(f.c.state,'stopping');
 f.advance(6501);assert.equal((await f.c.ended).confirmed,false);assert.equal(f.closeCount(),1);
});
test('auth and connection failures are not misleading microphone failures',async()=>{
 const a=transport({getToken:async()=>{throw Error('auth failed');},makeSocket:()=>{throw Error('must not dial');}});
 assert.equal(await a.c.start(),false);assert.equal((await a.c.ended).reason,'pilot_auth_mismatch');
 const b=transport({makeSocket:()=>{throw Error('socket failed');}});assert.equal(await b.c.start(),false);assert.equal((await b.c.ended).reason,'connection_lost');
});
function uiFixture(platform){
 const html=patch(fs.readFileSync(path.join(source,'index.html'),'utf8'));
 const begin='    // NAHTIVE_NATIVE_CONVERSE_6_1_2_INLINE_BEGIN',end='    // NAHTIVE_NATIVE_CONVERSE_6_1_2_INLINE_END';
 const code=html.slice(html.indexOf(begin)+begin.length,html.indexOf(end));
 const statuses=[],warnings=[],sessions=[],buttons=[],note={textContent:''},span={textContent:''};
 const primary={disabled:false,querySelector:()=>span,setAttribute(n,v){this[n]=v;},getAttribute(n){return this[n];}};
 const ctx={console:{warn:x=>warnings.push(x)},location:{origin:platform==='ios'?'capacitor://localhost':'https://localhost'},navigator:platform==='ios'?{}:{mediaDevices:{getUserMedia(){}}},document:{querySelector:()=>note,getElementById:id=>id==='practice-live-start'?primary:null},statuses,buttons,
  NahtiveConversePilotConfig:{enabled:true,clientOrigin:platform==='ios'?'capacitor://localhost':'https://localhost',nativePlatform:platform,founderOnly:true,nativeDuplexRequired:platform==='ios'},
  NahtiveConversePilot:{config:()=>({issuer:'https://example.org/auth/v1'}),createClient:options=>{let resolve;const ended=new Promise(r=>resolve=r),s={options,ended,resolve,starts:0,stops:0,abandon(){this.stops++;},start(){this.starts++;},stop(){this.stops++;return ended;},emit(e){options.notify(e);},finish(r){resolve(r);options.onEnded(r);}};sessions.push(s);return s;}},
  AudioContext:platform==='ios'?undefined:function(){},AudioWorkletNode:platform==='ios'?undefined:function(){}};
 ctx.window=ctx;vm.createContext(ctx);
 vm.runInContext('(function(){let state={user:{id:"founder"},plan:"pro",selectedLevel:"A2",activeWorkspaceView:"conversation"},billingOwner="founder",billingEntitlement={founder:true},liveVoiceSession=null,sbClient={},lessonConversationBusy=false,converseReviewBusy=false;function converseStatus(s){statuses.push(s)} function converseButton(...a){buttons.push(a)};'+code+'\n globalThis.leaveCurrent=()=>NahtiveConversePilotUI.leave(liveVoiceSession);globalThis.ui=NahtiveConversePilotUI;globalThis.setView=v=>state.activeWorkspaceView=v;globalThis.current=()=>liveVoiceSession;})()',ctx);
 return{ctx,sessions,note,primary,statuses,warnings};
}
for(const platform of ['ios','android'])test(platform+' UI warning, hard-limit ending, balance, and settlement guard',async()=>{
 const f=uiFixture(platform);assert(f.ctx.ui.startDefault());assert.equal(f.sessions.length,1);const s=f.sessions[0];
 s.emit({type:'ready'});s.emit({type:'remaining',seconds:15,endingSoon:true});assert.match(f.note.textContent,/Finish your thought/);assert.match(f.statuses.at(-1),/ends shortly/);
 s.emit({type:'partner_speaking'});assert.match(f.statuses.at(-1),/ends shortly/);
 s.emit({type:'ending',reason:'session_limit'});assert.match(f.note.textContent,/Confirming/);assert.match(f.statuses.at(-1),/time limit/i);
 s.finish({confirmed:true,reason:'session_limit',usage:{chargedSeconds:58,pilotRemainingSeconds:13,overrun:false}});
 assert.match(f.statuses.at(-1),/Not enough private test time/);assert.match(f.note.textContent,/0:13/);
 f.ctx.ui.startDefault();const second=f.sessions[1];assert(second);
 f.ctx.setView('learn');f.ctx.leaveCurrent();f.ctx.setView('conversation');f.ctx.ui.startDefault();assert.equal(f.sessions.length,2);assert.match(f.statuses.at(-1),/previous conversation/i);
 second.finish({confirmed:true,reason:'navigation',usage:{chargedSeconds:0,pilotRemainingSeconds:13,overrun:false}});
 await new Promise(r=>setImmediate(r));f.ctx.ui.startDefault();assert.equal(f.sessions.length,3);
 assert.deepEqual(f.warnings,[]);
});
test('phase 6.2 local update preserves working iOS Swift and exact live gateway settings',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'nahtive-62-'));
 try{
  fs.mkdirSync(path.join(root,'www'));fs.mkdirSync(path.join(root,'ios/App/App'),{recursive:true});fs.mkdirSync(path.join(root,'android'));
  fs.writeFileSync(path.join(root,'www/index.html'),fs.readFileSync(path.join(source,'index.html')));
  fs.writeFileSync(path.join(root,'capacitor.config.json'),'{"webDir":"www"}');
  const swift=path.join(root,'ios/App/App/AppDelegate.swift');fs.writeFileSync(swift,'import Capacitor\nclass VC: CAPBridgeViewController {\n func f(){ bridge?.registerPluginInstance(NahtiveLiveAudioPlugin()) }\n}\n');
  assert.throws(()=>install(root,source,{preserveConfig:true}),/Install the working/);
  install(root,source,{iosNative:true,live:true,parseSwift(){}});
  const c=path.join(root,'www/src/audio/converse-pilot-config.js'),conf=fs.readFileSync(c,'utf8'),native=fs.readFileSync(swift,'utf8')+'// local verified native source\n';fs.writeFileSync(swift,native);
  const clientFile=path.join(root,'www/src/audio/converse-pilot-client.js');fs.appendFileSync(clientFile,'\n// old candidate\n');
  assert.match(install(root,source,{preserveConfig:true}),/Phase 6.2 conversation reliability installed/);
  assert.equal(fs.readFileSync(c,'utf8'),conf);assert.equal(fs.readFileSync(swift,'utf8'),native);
  assert.match(install(root,source,{preserveConfig:true}),/already installed/);
  fs.appendFileSync(c,'\n// custom config\n');assert.throws(()=>install(root,source,{preserveConfig:true}),/configuration differs/);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
