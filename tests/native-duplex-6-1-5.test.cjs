const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {install}=require('../mobile/install-native-converse-6-1.cjs');
const source=path.resolve(__dirname,'..'),script=fs.readFileSync(path.join(source,'src/audio/converse-pilot-native-audio.js'),'utf8');
function fixture(mode,signal=true,available=true){
 const api={...require('../src/audio/converse-pilot-client.js'),browserAudio(){throw Error('WebKit must not be used');}};
 const events={},calls=[],statuses=[],activeTimers=new Map();let seq=0,owner;
 const plugin={async addListener(name,fn){events[name]=fn;return{remove(){delete events[name];}};},async startDuplex({id}){owner=id;calls.push('start');return {rate:24000,frameBytes:960};},async playDuplex({id,pcm}){assert.equal(id,owner);assert.equal(Buffer.from(pcm,'base64').length,24000);calls.push('tone');queueMicrotask(()=>events.duplexOutput?.({id,playing:false}));},async stopDuplex({id}){assert.equal(id,owner);calls.push('stop');}};
 const settings={enabled:true,nativePlatform:'ios',nativeDuplexRequired:true,nativeDuplexDiagnosticOnly:true,endpoint:'wss://pilot.example.org/v1/converse/pilot',issuer:'https://test.example.org/auth/v1'};
 vm.runInNewContext(script,{NahtiveConversePilot:api,NahtiveConversePilotConfig:settings,Capacitor:{Plugins:{NahtiveDuplexAudio:plugin},isPluginAvailable:()=>available},ArrayBuffer,Uint8Array,DataView,atob,btoa,console:{info(){}},setTimeout(fn,ms){const id=++seq;activeTimers.set(id,{fn,ms});return id;},clearTimeout(id){activeTimers.delete(id);}});
 let result;
 const c=api.createClient({settings,level:'A1',getToken:async()=>{calls.push('token');throw Error('unexpected');},makeSocket:()=>{calls.push('socket');throw Error('unexpected');},notify:e=>{statuses.push(e.type);if(e.type==='mic_check'&&signal){const frame=Buffer.alloc(960);for(let i=0;i<960;i+=2)frame.writeInt16LE(900,i);setImmediate(()=>{events.duplexFrame({id:owner,pcm:frame.toString('base64')});events.duplexFrame({id:owner,pcm:frame.toString('base64')});});}},onEnded:r=>result=r});
 return{c,calls,statuses,events,timers:activeTimers,result:()=>result};
}
test('offline iOS diagnostic exercises local input and output only, without any paid network call',async()=>{
 const f=fixture('offline');assert.equal(await f.c.start(),false);await f.c.ended;
 assert.deepEqual(f.calls,['start','tone','stop']);assert.equal(f.result().reason,'native_duplex_check_done');assert.equal(Object.keys(f.events).length,0);
 assert.deepEqual(f.statuses,['preparing','native_tone','mic_check']);
});
test('missing native microphone frames prevents paid startup and cleans up',async()=>{
 const f=fixture('offline',false);const started=f.c.start();await new Promise(r=>setImmediate(r));[...f.timers.values()].find(x=>x.ms===8000).fn();assert.equal(await started,false);await f.c.ended;assert.equal(f.result().reason,'mic_no_frames');assert.deepEqual(f.calls,['start','tone','stop']);
});
test('missing required native plugin fails closed, without fallback or dial',async()=>{
 const f=fixture('offline',true,false);assert.equal(await f.c.start(),false);assert.equal(f.result().reason,'native_duplex_unavailable');assert.deepEqual(f.calls,[]);
});
test('iOS installer validates Swift before any writes and keeps a backup of original native code',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'nahtive-duplex-'));
 try{
  fs.mkdirSync(path.join(root,'www'));fs.mkdirSync(path.join(root,'ios/App/App'),{recursive:true});
  const html=fs.readFileSync(path.join(source,'index.html'),'utf8'),swift='import Capacitor\nclass NativeVC: CAPBridgeViewController {\n override func capacitorDidLoad() {\n        bridge?.registerPluginInstance(NahtiveLiveAudioPlugin())\n }\n}\n';
  const f=path.join(root,'www/index.html'),a=path.join(root,'ios/App/App/AppDelegate.swift');
  fs.writeFileSync(f,html);fs.writeFileSync(a,swift);fs.writeFileSync(path.join(root,'capacitor.config.json'),'{"webDir":"www"}');
  assert.throws(()=>install(root,source,{iosNative:true,parseSwift(){throw Error('syntax failed');}}),/syntax failed/);assert.equal(fs.readFileSync(f,'utf8'),html);assert.equal(fs.readFileSync(a,'utf8'),swift);
  assert.match(install(root,source,{iosNative:true,parseSwift(s){assert.match(s,/NahtiveDuplexAudioPlugin\(\)/);}}),/offline microphone and speaker test installed locally/);
  const after=fs.readFileSync(a,'utf8');assert.equal(after.match(/registerPluginInstance\(NahtiveDuplexAudioPlugin\(\)\)/g).length,1);
  assert.match(install(root,source,{iosNative:true,parseSwift(){}}),/already installed/);assert.equal(fs.readFileSync(a,'utf8'),after);
  const backup=fs.readdirSync(root).find(n=>n.startsWith('.nahtive-phase-6-1-backup-'));assert.equal(fs.readFileSync(path.join(root,backup,'ios/App/App/AppDelegate.swift'),'utf8'),swift);
  const cfg=fs.readFileSync(path.join(root,'www/src/audio/converse-pilot-config.js'),'utf8');
  for(const [platform,protocol] of [['ios','capacitor:'],['android','https:']]){
   const c={location:{origin:protocol+'//localhost',protocol,host:'localhost'},Capacitor:{isNativePlatform:()=>true,getPlatform:()=>platform}};vm.runInNewContext(cfg,c);assert.equal(c.NahtiveConversePilotConfig.nativeDuplexRequired,platform==='ios');assert.equal(c.NahtiveConversePilotConfig.nativeDuplexDiagnosticOnly,platform==='ios');
  }
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
