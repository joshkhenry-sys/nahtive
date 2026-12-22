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
test('iOS audio bridge initializes with microphone preparation, refreshes, then restores on close',async()=>{
 const script=fs.readFileSync(path.join(source,'src/audio/converse-pilot-native-audio.js'),'utf8');
 const trace=[];let options;const base={prepare:async()=>trace.push('web prepare'),start:()=>trace.push('web start'),play:()=>trace.push('web play'),close:()=>trace.push('web close'),interrupt:()=>{}};
 const ctx={NahtiveConversePilot:{browserAudio:()=>base,createClient:x=>{options=x;}},NahtiveConversePilotConfig:{enabled:true,nativePlatform:'ios'},Capacitor:{Plugins:{NahtiveLiveAudio:{begin:async()=>trace.push('begin'),refresh:async()=>trace.push('refresh'),end:async()=>trace.push('end')}}}};
 vm.runInNewContext(script,ctx);ctx.NahtiveConversePilot.createClient({});const a=options.makeAudio({});
 await a.prepare();a.start();a.play(new ArrayBuffer(4));a.close();await new Promise(r=>setImmediate(r));
 assert.deepEqual(trace,['web prepare','begin','refresh','web start','web play','web close','end']);
});
test('iOS native route failure prevents audio startup and restores even on failure',async()=>{
 const script=fs.readFileSync(path.join(source,'src/audio/converse-pilot-native-audio.js'),'utf8');
 const trace=[];let options;const ctx={NahtiveConversePilot:{browserAudio:()=>({prepare:async()=>{},close:()=>trace.push('close')}),createClient:x=>{options=x;}},NahtiveConversePilotConfig:{enabled:true,nativePlatform:'ios'},Capacitor:{Plugins:{NahtiveLiveAudio:{begin:async()=>{throw Error('unavailable');},refresh:async()=>{throw Error('unexpected refresh');},end:async()=>trace.push('end')}}}};
 vm.runInNewContext(script,ctx);ctx.NahtiveConversePilot.createClient({});await assert.rejects(options.makeAudio({}).prepare(),/unavailable/);await new Promise(r=>setImmediate(r));assert.deepEqual(trace,['close','end']);
});
