const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {install}=require('../mobile/install-native-converse-6-1.cjs');
const {preflight}=require('../mobile/check-release-7-1.cjs');
const source=path.resolve(__dirname,'..');
const ios='ios/App/App',android='android/app/src/main/assets';
function fixture({diagnostic=false}={}){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'nahtive-release-test-'));
 const put=(rel,value)=>{const f=path.join(root,rel);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,value);};
 put('capacitor.config.json','{"webDir":"www"}');
 put('www/index.html',fs.readFileSync(path.join(source,'index.html')));
 put(ios+'/AppDelegate.swift','import Capacitor\nclass NativeVC: CAPBridgeViewController {\n override func capacitorDidLoad() {\n        bridge?.registerPluginInstance(NahtiveLiveAudioPlugin())\n }\n}\n');
 put(ios+'/Info.plist','<plist><dict><key>NSMicrophoneUsageDescription</key><string>Practice speaking Spanish.</string></dict></plist>');
 put('android/app/src/main/AndroidManifest.xml','<manifest xmlns:android="http://schemas.android.com/apk/res/android"><uses-permission android:name="android.permission.RECORD_AUDIO"/><uses-permission android:name="android.permission.INTERNET"/></manifest>');
 install(root,source,{iosNative:true,live:!diagnostic,parseSwift(){}});
 install(root,source,{productionLaunch:true});
 function copy(){for(const base of [ios,android]){fs.cpSync(path.join(root,'www'),path.join(root,base,'public'),{recursive:true});put(base+'/capacitor.config.json','{"webDir":"www"}');}}
 copy();
 return{root,put,copy,run:(platform='both')=>preflight(root,{platform,source}),stop:()=>fs.rmSync(root,{recursive:true,force:true})};
}
const blocked=(r,code,scope)=>r.checks.some(c=>c.status==='block'&&c.code===code&&(!scope||c.scope===scope));
test('7.1 reviewed production live iOS and Android copied assets pass without touching the fixture',()=>{
 const f=fixture();try{
  const before=fs.statSync(path.join(f.root,'www/index.html')).mtimeMs,r=f.run();
  assert.equal(r.blockers,0);assert(r.checks.some(c=>c.status==='review'&&c.code==='store_billing'));assert.equal(r.result,'source_preflight_passed');
  assert.equal(Object.keys(r.asset_fingerprints).length,7);
  assert.equal(fs.statSync(path.join(f.root,'www/index.html')).mtimeMs,before);
 }finally{f.stop();}
});
test('7.1 blocks stale Android assets but permits separate iOS preflight',()=>{
 const f=fixture();try{
  f.put(android+'/public/src/audio/converse-pilot-ui.js','// stale asset');
  const r=f.run();assert(blocked(r,'bundled_assets_match','android'));assert.equal(f.run('ios').blockers,0);
 }finally{f.stop();}
});
test('7.1 refuses offline tone diagnostic configuration even when copied correctly',()=>{
 const f=fixture({diagnostic:true});try{const r=f.run();assert(blocked(r,'production_config'));assert(blocked(r,'ios_live_duplex'));}finally{f.stop();}
});
test('7.1 refuses pilot-only or suspicious config and never executes local config',()=>{
 const f=fixture();try{
  f.put('www/src/audio/converse-pilot-config.js','throw new Error("must not be executed");');f.copy();
  assert(blocked(f.run(),'production_config'));
  f.put(android+'/capacitor.config.json','{"server":{"url":"https://example.org"}}');
  assert(blocked(f.run(),'capacitor_config','android'));
 }finally{f.stop();}
});
test('7.1 detects modified Swift and stale inline UI; missing source permission requires final manifest review',()=>{
 const f=fixture();try{
  const swift=path.join(f.root,ios,'AppDelegate.swift');
  fs.appendFileSync(swift,'\n// locally modified\n');
  assert(blocked(f.run(),'ios_native_revision'));
  const html=path.join(f.root,'www/index.html');
  fs.writeFileSync(html,fs.readFileSync(html,'utf8').replace('Founder Premium · no individual monthly limit.','Outdated allowance.'));
  f.copy();assert(blocked(f.run(),'inline_hooks'));
  f.put('android/app/src/main/AndroidManifest.xml','<manifest/>');
  assert(f.run('android').checks.some(c=>c.status==='review'&&c.code==='android_permission_record_audio'));
 }finally{f.stop();}
});
