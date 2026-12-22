#!/usr/bin/env node
'use strict';
// Installs the existing budgeted 1.2 client into a local Capacitor project.
// Leaves native files, authentication, other lesson stages and grading intact.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),os=require('node:os'),{spawnSync}=require('node:child_process');
const MARK='NAHTIVE_PREMIUM_CONVERSE_PILOT_V1';
const NATIVE='NAHTIVE_NATIVE_CONVERSE_6_1';
const ISOLATED='NAHTIVE_NATIVE_CONVERSE_6_1_1';
const INLINE_BEGIN='    // NAHTIVE_NATIVE_CONVERSE_6_1_2_INLINE_BEGIN';
const INLINE_END='    // NAHTIVE_NATIVE_CONVERSE_6_1_2_INLINE_END';
const start="      if(mode==='practice')return startTurnConverse();";
const routed="      if(mode==='practice'){if(globalThis.NahtiveConversePilotUI?.startDefault())return;return startTurnConverse();}";
function one(s,from,to){if(s.split(from).length!==2)throw Error('Unsupported app version: '+from.slice(0,95));return s.replace(from,()=>to);}
function patch(original,source=path.resolve(__dirname,'..')){
 let s=original;
 s=s.replace('    function showWorkspacePanel(view) {syncReviewLocation();\n      globalThis.NahtiveConversePilotUI?.refresh();','    function showWorkspacePanel(view) {syncReviewLocation();');
 if(!s.includes(MARK)){
  const anchor='  <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>';
  s=one(s,anchor,anchor+'\n  <!-- '+MARK+' -->\n  <script src="./src/audio/converse-pilot-config.js"></script>\n  <script src="./src/audio/converse-pilot-client.js"></script>\n  <script src="./src/audio/converse-pilot-ui.js"></script>');
 }
 for(const [anchor,hook] of [
  ['    function converseLeave(){','      if(globalThis.NahtiveConversePilotUI?.leave(liveVoiceSession))return;'],
  ['    async function endLiveConversation() {','      if(globalThis.NahtiveConversePilotUI?.end(liveVoiceSession))return;'],
  ['    function renderPlanUi() {','      globalThis.NahtiveConversePilotUI?.refresh();'],
  ["    async function startLiveConversation(mode = 'lesson') {","      if(liveVoiceSession?.engine==='premium-live-pilot')return;"]
 ]){
  if(!s.includes(anchor+'\n'+hook))s=one(s,anchor,anchor+'\n'+hook);
 }
 if(!s.includes(routed))s=one(s,start,routed);
 const label="      if(lesson&&id==='practice-live-start'){";
 const refresh="      if(!lesson&&id==='practice-live-start')globalThis.NahtiveConversePilotUI?.refresh();";
 if(!s.includes(refresh))s=one(s,label,refresh+'\n'+label);
 const ui='  <script src="./src/audio/converse-pilot-ui.js"></script>';
 if(!s.includes(NATIVE))s=one(s,ui,'  <!-- '+NATIVE+' -->\n  <script src="./src/audio/converse-pilot-native-audio.js"></script>\n'+ui);
 // Keep the UI and navigation boundary in the original application's
 // lexical scope. External scripts in the mobile build must not assume
 // access to the application's private state or function bindings.
 s=s.replace(ui+'\n','').replace('  <!-- '+ISOLATED+' -->\n  <script src="./src/audio/converse-pilot-native-isolation.js"></script>\n','');
 let uiSource=fs.readFileSync(path.join(source,'src/audio/converse-pilot-ui.js'),'utf8');
 // Older mobile builds may contain guarded references to this optional
 // assessment flag without declaring it. Retain an active guard whenever
 // it exists, while allowing legacy builds to use their existing session,
 // lesson and navigation guards. Do not create or reset an assessment flag.
 uiSource=one(uiSource,'!phase5SpeakingBusy',"(typeof phase5SpeakingBusy==='undefined'||!phase5SpeakingBusy)");
 uiSource=one(uiSource,'||phase5SpeakingBusy',"||(typeof phase5SpeakingBusy!=='undefined'&&phase5SpeakingBusy)");
 uiSource=one(uiSource,"preparing:'Preparing microphone…',","preparing:'Preparing microphone…',mic_check:'Checking iPhone microphone. Say hola now.',native_tone:'Playing a short speaker test tone…',");
 uiSource=one(uiSource,"if(!navigator.mediaDevices?.getUserMedia||!(window.AudioContext||window.webkitAudioContext)||!window.AudioWorkletNode)","if(!(settings.nativePlatform==='ios'&&settings.nativeDuplexRequired)&&(!navigator.mediaDevices?.getUserMedia||!(window.AudioContext||window.webkitAudioContext)||!window.AudioWorkletNode))");
 uiSource=one(uiSource,"audio_unavailable:'Microphone or audio became unavailable. Check permissions.',","audio_unavailable:'Microphone or audio became unavailable. Check permissions.',mic_no_frames:'iPhone microphone is not delivering audio. No live AI session was started.',mic_no_signal:'iPhone microphone received no usable signal. No live AI session was started.',native_duplex_unavailable:'Native iPhone audio could not start. No live AI session was started.',native_duplex_fault:'Native iPhone audio was interrupted.',native_duplex_speaker_failed:'The native speaker test did not complete. No live AI session was started.',native_duplex_check_done:'Native microphone signal detected and speaker tone played. Did you hear the tone? No AI session was started.',");
 uiSource=one(uiSource,"else note.textContent='Private test · up to 90 seconds per conversation.';","else note.textContent=settings.nativePlatform==='ios'&&settings.nativeDuplexDiagnosticOnly?'Offline audio test · no AI usage.':'Private test · up to 90 seconds per conversation.';");
 uiSource=one(uiSource,"resetUi(message+(","resetUi(message+(result.reason==='native_duplex_check_done'||result.reason==='native_duplex_speaker_failed'||result.reason==='mic_no_frames'||result.reason==='mic_no_signal'||result.reason==='native_duplex_unavailable'?'':");
 const isolation=fs.readFileSync(path.join(source,'src/audio/converse-pilot-native-isolation.js'),'utf8');
 if(/<\/script/i.test(uiSource+isolation))throw Error('Unsafe inline script content');
 const block=INLINE_BEGIN+'\n;'+uiSource+'\n;'+isolation+'\n'+INLINE_END+'\n';
 const startFunction="    async function startLiveConversation(mode = 'lesson') {";
 if(s.includes(INLINE_BEGIN)||s.includes(INLINE_END)){
  const a=s.indexOf(INLINE_BEGIN),b=s.indexOf(INLINE_END);
  if(a<0||b<a||s.indexOf(INLINE_BEGIN,a+1)>=0||s.indexOf(INLINE_END,b+1)>=0)throw Error('Unexpected inline pilot markers');
  s=s.slice(0,a)+block+s.slice(b+INLINE_END.length+1);
 }else s=one(s,startFunction,block+startFunction);

 // Fail before writing if inline JavaScript is invalid.
 for(const tag of s.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi))if(!/\bsrc\s*=/.test(tag[1])&&!/application\/(?:ld\+json|json)/.test(tag[1]))new vm.Script(tag[2]);
 return s;
}
const nativeConfig=`// Phase 6.1: local Capacitor founder test; server still verifies JWT and budget.
(function(){
 const loc=globalThis.location, cap=globalThis.Capacitor;
 let platform='web';try{if(cap?.isNativePlatform?.())platform=cap.getPlatform();}catch{}
 const local=loc?.host==='localhost'&&((platform==='ios'&&loc.protocol==='capacitor:')||(platform==='android'&&loc.protocol==='https:'));
 globalThis.NahtiveConversePilotConfig=Object.freeze({
  enabled:local,clientOrigin:loc?.origin,nativePlatform:platform,founderOnly:true,
  endpoint:'wss://vhjnjajxfvpxvvdfxzmo.supabase.co/functions/v1/converse-live-pilot',
  issuer:'https://vhjnjajxfvpxvvdfxzmo.supabase.co/auth/v1'
 });
})();
`;
function checkConfig(root){
 let count=0;
 for(const f of ['capacitor.config.json','ios/App/App/capacitor.config.json','android/app/src/main/assets/capacitor.config.json']){
  const p=path.join(root,f);if(!fs.existsSync(p))continue;const c=JSON.parse(fs.readFileSync(p,'utf8'));count++;
  if(c.webDir&&c.webDir!=='www')throw Error('This installer expects the existing www webDir.');
  const server=c.server||{};
  if(server.url||server.hostname&&server.hostname!=='localhost'||server.iosScheme&&server.iosScheme!=='capacitor'||server.androidScheme&&server.androidScheme!=='https')throw Error('Custom Capacitor origin: contact us before installing; no changes made.');
 }
 if(!count)throw Error('No local or generated capacitor.config.json found. Run from the local Capacitor project before installing.');
 if(!fs.existsSync(path.join(root,'ios'))&&!fs.existsSync(path.join(root,'android')))throw Error('Native projects not found. Check the project directory.');
}
const SWIFT_MARK='// NAHTIVE_IOS_DUPLEX_AUDIO_V1';
const REGISTER='bridge?.registerPluginInstance(NahtiveDuplexAudioPlugin())';
function swiftChange(root,source,parse){
 const dir=path.join(root,'ios/App/App');
 const candidates=fs.readdirSync(dir,{withFileTypes:true}).filter(f=>f.isFile()&&f.name.endsWith('.swift')).map(f=>{const file=path.join(dir,f.name);return {file,text:fs.readFileSync(file,'utf8')};});
 if(candidates.some(c=>c.text.includes(SWIFT_MARK)||c.text.includes(REGISTER))){
  const existing=candidates.filter(c=>c.text.includes(SWIFT_MARK)&&c.text.includes(REGISTER));
  if(existing.length!==1)throw Error('Incomplete native duplex installation; restore your previous backup before retrying.');
  const c=existing[0],next=c.text.slice(0,c.text.indexOf(SWIFT_MARK)).trimEnd()+'\n\n'+fs.readFileSync(path.join(source,'mobile/NahtiveDuplexAudio.swift'),'utf8');
  parse(next);return [c.file,Buffer.from(next)];
 }
 const anchors=['bridge?.registerPluginInstance(NahtiveLiveAudioPlugin())','bridge?.registerPluginInstance(NahtivePronunciationPlugin())'];
 let matches=[];
 for(const anchor of anchors){matches=candidates.flatMap(c=>c.text.split(anchor).length===2?[{...c,anchor}]:[]);if(matches.length)break;}
 if(matches.length!==1)throw Error('Could not identify a single existing native audio plugin registration. No project files changed.');
 const c=matches[0],next=c.text.replace(c.anchor,c.anchor+'\n        '+REGISTER).trimEnd()+'\n\n'+fs.readFileSync(path.join(source,'mobile/NahtiveDuplexAudio.swift'),'utf8');
 parse(next);return [c.file,Buffer.from(next)];
}
function parseSwift(text){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nahtive-swift-check-'));
 try{const f=path.join(dir,'Audio.swift');fs.writeFileSync(f,text);const r=spawnSync('xcrun',['swiftc','-frontend','-parse',f],{encoding:'utf8'});if(r.status!==0)throw Error('Native Swift syntax check failed: '+(r.stderr||r.error?.message||'xcrun failed'));}
 finally{fs.rmSync(dir,{recursive:true,force:true});}
}
function install(project,source=path.resolve(__dirname,'..'),options={}){
 const root=path.resolve(project);checkConfig(root);
 const www=path.join(root,'www'),html=path.join(www,'index.html');
 const changes=new Map([[html,Buffer.from(patch(fs.readFileSync(html,'utf8'),source))]]);
 const assets=['converse-pilot-client.js','converse-pilot-worklet.js','converse-pilot-ui.js','converse-pilot-native-audio.js','converse-pilot-native-isolation.js'];
 for(const name of assets){const data=fs.readFileSync(path.join(source,'src/audio',name));new vm.Script(data.toString());changes.set(path.join(www,'src/audio',name),data);}
 const duplex=options.iosNative===true;
 const config=duplex?nativeConfig.replace('founderOnly:true,','founderOnly:true,nativeDuplexRequired:platform==="ios",nativeDuplexDiagnosticOnly:platform==="ios"&&'+(options.live===true?'false':'true')+','):nativeConfig;
 new vm.Script(config);changes.set(path.join(www,'src/audio/converse-pilot-config.js'),Buffer.from(config));
 if(duplex){const [file,next]=swiftChange(root,source,options.parseSwift||parseSwift);changes.set(file,next);}
 const pending=[...changes].map(([f,next])=>({f,next,old:fs.existsSync(f)?fs.readFileSync(f):null})).filter(x=>!x.old?.equals(x.next));
 if(!pending.length)return 'Phase 6.1 already installed. Run npx cap copy ios, then rebuild in Xcode.';
 const backup=fs.mkdtempSync(path.join(root,'.nahtive-phase-6-1-backup-'));const written=[];
 for(const {f,old} of pending){if(old){const dest=path.join(backup,path.relative(root,f));fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,old,{flag:'wx'});}}
 try{for(const x of pending){fs.mkdirSync(path.dirname(x.f),{recursive:true});const temp=x.f+'.'+process.pid+'.tmp';try{fs.writeFileSync(temp,x.next,{flag:'wx'});fs.renameSync(temp,x.f);written.push(x);}finally{if(fs.existsSync(temp))fs.unlinkSync(temp);}}}
 catch(err){for(const {f,old} of written.reverse()){if(old)fs.writeFileSync(f,old);else fs.unlinkSync(f);}throw err;}
 return (duplex?'Phase 6.1.5 iPhone native '+(options.live?'live audio':'offline microphone and speaker test'):'Phase 6.1.4 iPhone microphone preflight')+' installed locally. Backup: '+backup+'\nRun npx cap copy '+(duplex?'ios, then rebuild in Xcode.':', then rebuild on iOS and Android.');
}
if(require.main===module){try{console.log(install(process.argv[2]||'.',undefined,{iosNative:process.argv.includes('--ios-native'),live:process.argv.includes('--live')}));}catch(e){console.error(e.message);process.exitCode=2;}}
module.exports={patch,install,nativeConfig,swiftChange};
