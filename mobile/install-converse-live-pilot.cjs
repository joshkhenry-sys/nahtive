#!/usr/bin/env node
'use strict';
// Apply this opt-in client to a copy of web index.html or Capacitor www.
// Existing turn-based controller, audio routing, lesson logic and grading
// are preserved. Fail closed on an unexpected source version.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const MARK='NAHTIVE_PREMIUM_CONVERSE_PILOT_V1';
function one(s,from,to){if(s.split(from).length!==2)throw Error('Unexpected app version: '+from.slice(0,90));return s.replace(from,()=>to);}
function patch(s){
 if(s.includes(MARK))return s;
 const anchor='  <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>';
 s=one(s,anchor,anchor+'\n  <!-- '+MARK+' -->\n  <script src="./src/audio/converse-pilot-config.js"></script>\n  <script src="./src/audio/converse-pilot-client.js"></script>\n  <script src="./src/audio/converse-pilot-ui.js"></script>');
 s=one(s,'    function converseLeave(){','    function converseLeave(){\n      if(globalThis.NahtiveConversePilotUI?.leave(liveVoiceSession))return;');
 s=one(s,'    async function endLiveConversation() {','    async function endLiveConversation() {\n      if(globalThis.NahtiveConversePilotUI?.end(liveVoiceSession))return;');
 s=one(s,'    function renderPlanUi() {','    function renderPlanUi() {\n      globalThis.NahtiveConversePilotUI?.refresh();');
 s=one(s,'    function showWorkspacePanel(view) {syncReviewLocation();','    function showWorkspacePanel(view) {syncReviewLocation();\n      globalThis.NahtiveConversePilotUI?.refresh();');
 // Standard start disables pilot while it owns audio. After it closes, the
 // next entry or plan refresh re-enables the pilot button.
 s=one(s,'    async function startLiveConversation(mode = \'lesson\') {','    async function startLiveConversation(mode = \'lesson\') {\n      if(liveVoiceSession?.engine===\'premium-live-pilot\')return;');
 for(const tag of s.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi))if(!/\bsrc\s*=/.test(tag[1])&&!/application\/(?:ld\+json|json)/.test(tag[1]))new vm.Script(tag[2]);
 return s;
}
function install(root,source=path.resolve(__dirname,'..')){
 const file=path.join(root,'index.html'),old=fs.readFileSync(file,'utf8'),next=patch(old);
 const names=['converse-pilot-config.js','converse-pilot-client.js','converse-pilot-worklet.js','converse-pilot-ui.js'];
 const assets=names.map(n=>[n,fs.readFileSync(path.join(source,'src/audio',n))]);
 if(next!==old)fs.copyFileSync(file,file+'.converse-live-pilot-'+Date.now()+'.backup',fs.constants.COPYFILE_EXCL);
 fs.mkdirSync(path.join(root,'src/audio'),{recursive:true});
 for(const [n,data] of assets){const dest=path.join(root,'src/audio',n);if(fs.existsSync(dest)){if(n==='converse-pilot-config.js'&&!fs.readFileSync(dest).equals(data))throw Error('Review existing pilot config before replacing it.');if(fs.readFileSync(dest).equals(data))continue;}fs.writeFileSync(dest,data);}
 if(next!==old){const temp=file+'.'+process.pid+'.tmp';fs.writeFileSync(temp,next,{flag:'wx',mode:fs.statSync(file).mode&0o777});fs.renameSync(temp,file);}
 return next!==old;
}
if(require.main===module){try{const root=path.resolve(process.argv[2]||'www');console.log(install(root)?'Pilot client installed; default disabled.':'Pilot client already installed.');}catch(e){console.error(e.message);process.exitCode=2;}}
module.exports={patch,install};
