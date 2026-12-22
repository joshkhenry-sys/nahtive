const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {patch,install,nativeConfig}=require('../mobile/install-native-converse-6-1.cjs');
const source=path.resolve(__dirname,'..');
const cfg=(origin,protocol,host,platform,native=true)=>{const c={location:{origin,protocol,host},Capacitor:{isNativePlatform:()=>native,getPlatform:()=>platform}};vm.runInNewContext(nativeConfig,c);return c.NahtiveConversePilotConfig;};
test('native config only permits exact local app origins and never extends founder scope',()=>{
 for(const [o,p,platform] of [['capacitor://localhost','capacitor:','ios'],['https://localhost','https:','android']]){
  const c=cfg(o,p,'localhost',platform);assert(c.enabled);assert(c.founderOnly);assert.equal(c.clientOrigin,o);
 }
 assert.equal(cfg('null','capacitor:','localhost','ios').enabled,true); // WKWebView may serialize location.origin as null; gateway never accepts null.
 assert.equal(cfg('https://localhost','https:','localhost','android',false).enabled,false);
 assert.equal(cfg('https://localhost.evil','https:','localhost.evil','android').enabled,false);
 assert.equal(cfg('http://localhost','http:','localhost','android').enabled,false);
 assert.equal(cfg('https://www.nahtive.com','https:','www.nahtive.com','android').enabled,false);
});
test('installer backs up, refuses custom origins and is idempotent; preserves existing lesson branch',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'nahtive-mobile-test-'));
 try{
  fs.mkdirSync(path.join(root,'www'));fs.mkdirSync(path.join(root,'ios'));
  const html=fs.readFileSync(path.join(source,'index.html'),'utf8');
  const file=path.join(root,'www/index.html');fs.writeFileSync(file,html);
  const conf=path.join(root,'capacitor.config.json');
  fs.writeFileSync(conf,JSON.stringify({webDir:'www',server:{url:'https://example.org'}}));
  assert.throws(()=>install(root,source),/Custom Capacitor origin/);assert.equal(fs.readFileSync(file,'utf8'),html);
  fs.writeFileSync(conf,JSON.stringify({webDir:'www'}));
  assert.match(install(root,source),/installed locally/);
  const after=fs.readFileSync(file,'utf8');assert.equal(patch(after),after);
  assert(!after.includes("function showWorkspacePanel(view) {syncReviewLocation();\n      globalThis.NahtiveConversePilotUI?.refresh();"));
  const normalized=after.replace(/  <!-- NAHTIVE_NATIVE_CONVERSE_6_1(?:_1)? -->\n  <script src="\.\/src\/audio\/converse-pilot-native-(?:audio|isolation).js"><\/script>\n/g,'');
  const withoutInline=normalized.replace(/    \/\/ NAHTIVE_NATIVE_CONVERSE_6_1_2_INLINE_BEGIN[\s\S]*?    \/\/ NAHTIVE_NATIVE_CONVERSE_6_1_2_INLINE_END\n/,'');
  const expected=html.replace('    function showWorkspacePanel(view) {syncReviewLocation();\n      globalThis.NahtiveConversePilotUI?.refresh();','    function showWorkspacePanel(view) {syncReviewLocation();').replace('  <script src="./src/audio/converse-pilot-ui.js"></script>\n','');
  assert(withoutInline===expected,'only reviewed Converse-related hooks and script locations changed');
  assert.equal(fs.readdirSync(root).filter(n=>n.startsWith('.nahtive-phase-6-1-backup-')).length,1);
  assert.match(install(root,source),/already installed/);
  assert.equal(fs.readdirSync(root).filter(n=>n.startsWith('.nahtive-phase-6-1-backup-')).length,1);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
function iosFixture({supported=true,produce=true,routeFails=false}={}){
 const script=fs.readFileSync(path.join(source,'src/audio/converse-pilot-native-audio.js'),'utf8');
 const trace=[],logs=[], notifications=[];let options,timeout,ended;
 const session=supported?{type:'auto'}:undefined;
 const ctx={console:{info:x=>logs.push(x)},ArrayBuffer,DataView,navigator:{audioSession:session},setTimeout:fn=>{timeout=fn;return 1;},clearTimeout:()=>{},
  NahtiveConversePilot:{browserAudio:callbacks=>({prepare:async()=>trace.push('web prepare'),start:()=>{trace.push('web start');if(produce){const b=new ArrayBuffer(960),v=new DataView(b);for(let i=0;i<960;i+=2)v.setInt16(i,1000,true);callbacks.onFrame(b);callbacks.onFrame(b);}},play:()=>trace.push('web play'),close:()=>trace.push('web close'),interrupt(){}}),createClient:x=>{options=x;}},
  NahtiveConversePilotConfig:{enabled:true,nativePlatform:'ios'},Capacitor:{Plugins:{NahtiveLiveAudio:{begin:async()=>{trace.push('begin');if(routeFails)throw Error('route unavailable');},refresh:async()=>trace.push('refresh'),end:async()=>trace.push('end')}}}};
 vm.runInNewContext(script,ctx);
 ctx.NahtiveConversePilot.createClient({notify:e=>notifications.push(e.type),onEnded:e=>{ended=e;}});
 const a=options.makeAudio({onFrame:()=>trace.push('network frame')});
 return {a,trace,logs,notifications,session,timeout:()=>timeout(),ended:()=>ended,simulateEnd:()=>options.onEnded({reason:'audio_unavailable',confirmed:false})};
}
test('iOS WebKit duplex mode verifies mic signal before dial, does not forward preflight audio and restores session',async()=>{
 const f=iosFixture();await f.a.prepare();assert.equal(f.session.type,'play-and-record');assert.deepEqual(f.trace,['web prepare','web start']);assert.deepEqual(f.notifications,['mic_check']);
 f.a.start();f.a.play(new ArrayBuffer(4));f.a.close();assert.equal(f.session.type,'auto');assert.deepEqual(f.trace,['web prepare','web start','web play','web close']);assert(f.logs.some(x=>x.includes('signal=yes')));
});
test('legacy iOS route bridge stays available with preflight and cleanup',async()=>{
 const f=iosFixture({supported:false});await f.a.prepare();f.a.start();f.a.close();await new Promise(r=>setImmediate(r));assert.deepEqual(f.trace,['web prepare','begin','refresh','web start','web close','end']);
});
test('no iPhone audio frames blocks paid startup and surfaces local diagnostic',async()=>{
 const f=iosFixture({produce:false});const p=f.a.prepare();await new Promise(r=>setImmediate(r));f.timeout();await assert.rejects(p,/mic_no_frames/);f.simulateEnd();assert.equal(f.ended().reason,'mic_no_frames');assert.equal(f.session.type,'auto');assert(!f.trace.includes('network frame'));
});
test('iOS native route failure prevents startup and restores route',async()=>{
 const f=iosFixture({supported:false,routeFails:true});await assert.rejects(f.a.prepare(),/route unavailable/);await new Promise(r=>setImmediate(r));assert.deepEqual(f.trace,['web prepare','begin','web close','end']);
});
test('actual client never authenticates or opens a socket when iPhone sends silent PCM',async()=>{
 const api=require('../src/audio/converse-pilot-client.js'),script=fs.readFileSync(path.join(source,'src/audio/converse-pilot-native-audio.js'),'utf8');
 let preflightTimer,tokenCalls=0,dials=0;
 const facade={...api,browserAudio:callbacks=>({prepare:async()=>{},start:()=>{callbacks.onFrame(new ArrayBuffer(960));callbacks.onFrame(new ArrayBuffer(960));},close(){},play(){},interrupt(){}})};
 const context={ArrayBuffer,DataView,console:{info(){}},navigator:{audioSession:{type:'auto'}},setTimeout:f=>{preflightTimer=f;return 1;},clearTimeout(){},NahtiveConversePilot:facade,NahtiveConversePilotConfig:{enabled:true,nativePlatform:'ios'}};
 vm.runInNewContext(script,context);
 const c=facade.createClient({settings:{enabled:true,endpoint:'wss://pilot.example.org/v1/converse/pilot',issuer:'https://test.example.org/auth/v1'},level:'A1',getToken:async()=>{tokenCalls++;return 'fake';},makeSocket:()=>{dials++;throw Error('unexpected dial');}});
 const started=c.start();await new Promise(r=>setImmediate(r));preflightTimer();assert.equal(await started,false);await c.ended;
 assert.equal(tokenCalls,0);assert.equal(dials,0);
});
