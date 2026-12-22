const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {install,inspect}=require('../mobile/install-ios-audio-cleanup-6-1-6.cjs');
const source=path.resolve(__dirname,'..');
const candidate=fs.readFileSync(path.join(source,'mobile/NahtiveDuplexAudio.swift'),'utf8');
const baselinePath=path.join(source,'tests/fixtures/NahtiveDuplexAudio-6-1-5.swift');
const baseline=fs.readFileSync(baselinePath,'utf8');
const prefix='import AVFoundation\nimport Capacitor\nclass ExistingController: CAPBridgeViewController {\n func legacy() {\n let opts: AVAudioSession.CategoryOptions = [.allowBluetooth, .allowBluetoothA2DP]\n let more: AVAudioSession.CategoryOptions = [.allowBluetooth]\n bridge?.registerPluginInstance(NahtiveDuplexAudioPlugin())\n }\n}\n\n';
function withFixture(run){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'nahtive-cleanup-'));
 try{
  fs.mkdirSync(path.join(root,'ios/App/App'),{recursive:true});
  fs.mkdirSync(path.join(root,'www/src/audio'),{recursive:true});fs.mkdirSync(path.join(root,'android'));
  const file=path.join(root,'ios/App/App/AppDelegate.swift'),config=path.join(root,'www/src/audio/converse-pilot-config.js'),android=path.join(root,'android/keep.txt');
  fs.writeFileSync(file,prefix+baseline);fs.writeFileSync(config,'nativeDuplexRequired: true, nativeDuplexDiagnosticOnly: false');fs.writeFileSync(android,'working android');
  run({root,file,config,android,original:prefix+baseline});
 }finally{fs.rmSync(root,{recursive:true,force:true});}
}
test('cleanup keeps original audio baseline, updates only iOS Swift and is idempotent',()=>withFixture(f=>{
 const originalConfig=fs.readFileSync(f.config,'utf8'),originalAndroid=fs.readFileSync(f.android,'utf8');
 assert.equal(inspect(f.root,source).legacyFixes,2);let checks=0;
 assert.match(install(f.root,source,swift=>{checks++;assert(swift.includes('allowBluetoothHFP'));}),/cleanup installed/);
 const result=fs.readFileSync(f.file,'utf8');assert.equal(result,prefix.replace(/\.allowBluetooth(?![A-Za-z0-9_])/g,'.allowBluetoothHFP')+candidate);
 assert.equal(fs.readFileSync(f.config,'utf8'),originalConfig);assert.equal(fs.readFileSync(f.android,'utf8'),originalAndroid);
 const backup=fs.readdirSync(f.root).find(name=>name.startsWith('.nahtive-phase-6-1-6-backup-'));
 assert.equal(fs.readFileSync(path.join(f.root,backup,'ios/App/App/AppDelegate.swift'),'utf8'),f.original);
 assert.match(install(f.root,source,()=>{throw Error('unexpected parse');}),/already installed/);assert.equal(checks,1);
}));
test('cleanup refuses modified duplex code or syntax failure without writes',()=>withFixture(f=>{
 assert.throws(()=>install(f.root,source,()=>{throw Error('parse failure');}),/parse failure/);
 assert.equal(fs.readFileSync(f.file,'utf8'),f.original);
 fs.writeFileSync(f.file,f.original+'// local change\n');assert.throws(()=>install(f.root,source,()=>{}),/differs/);
 assert.equal(fs.readFileSync(f.file,'utf8'),f.original+'// local change\n');assert.equal(fs.readdirSync(f.root).filter(n=>n.startsWith('.nahtive-phase')).length,0);
}));
test('native audio protocol and PCM framing remain unchanged; control operations use serial queue',()=>{
 const codec=s=>s.slice(s.indexOf('private final class NahtivePCMFramer'),s.indexOf('\n}\n',s.indexOf('private final class NahtivePCMFramer'))+3);
 assert.equal(codec(candidate),codec(baseline));
 for(const token of ['"startDuplex"','"playDuplex"','"stopDuplex"','"duplexFrame"','"duplexFault"','"duplexOutput"','frameBytes": 960','rate": 24000','pendingSamples + count <= 72000','DispatchSemaphore(value: 10)','setVoiceProcessingEnabled(true)'])assert(candidate.includes(token),token);
 for(const method of ['startDuplex','playDuplex','stopDuplex'])assert.match(candidate,new RegExp('func '+method+'\\(_ call: CAPPluginCall\\) \\{\\s*audioQueue\\.async'));
 assert.match(candidate,/func permissionCompleted[\s\S]*?audioQueue\.async[\s\S]*?setCategory\(\.playAndRecord/);
 assert.match(candidate,/func stopEngine\(\) \{\s*dispatchPrecondition\(condition: \.onQueue\(audioQueue\)\)/);
 assert(!/\.allowBluetooth\b/.test(candidate));assert(candidate.includes('deliveryGate?.close()'));
});
