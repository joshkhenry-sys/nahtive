#!/usr/bin/env node
'use strict';
// Native playback-first repair. Only updates www/index.html and preserves
// Swift, auth, quota, provider model and curriculum. Run from nahtive root.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {patch:simplify}=require('./install-simple-conversation.cjs');
const marker='NAHTIVE_IOS_CONVERSE_PLAYBACK_FIRST_V1';
function checkSwift(swift){
  const plugin=swift.slice(swift.indexOf('@objc(NahtivePronunciationPlugin)'));
  if(!swift.includes('@objc(NahtivePronunciationPlugin)')||
      !['CAPPluginMethod(name: "playConverse"','CAPPluginMethod(name: "stopConversePlayback"','@objc public func playConverse(','@objc public func stopConversePlayback('].every(x=>plugin.includes(x))) {
    throw Error('iOS native Converse playback bridge is missing. No files changed. Send the AppDelegate.swift plugin method list before rebuilding.');
  }
}
function patch(source,swift){
  checkSwift(swift);
  if(source.includes(marker))return source;
  let s=simplify(source);
  const start=s.indexOf('    // NAHTIVE_CONVERSE_PHASE9_V1'),end=s.indexOf("    async function startLiveConversation(mode = 'lesson') {",start);
  if(start<0||end<0)throw Error('Conversation block missing. No changes made.');
  let block=s.slice(start,end);
  function one(a,b,label){if(block.split(a).length!==2)throw Error(label+': unexpected source; no files changed.');block=block.replace(a,()=>b);}
  one("    function conversePrime(s){\n      converseStopAudio(s);const p=s.player||new Audio();",
      "    // "+marker+" — iOS partner audio must use AVAudioPlayer before the first microphone capture.\n    function conversePrime(s){\n      converseStopAudio(s);if(converseNativeMic())return;const p=s.player||new Audio();",'prime');
  one("      if(!encoded){converseStopAudio(s);if(s.remaining===0)converseLimit(s);else if(s.handsFree&&!s.taskDone)converseScheduleCapture(s,180);else converseReady(s,'Reply shown above. Voice playback unavailable. Tap Resume conversation to continue.');return;}",
      "      if(typeof encoded!=='string'||!encoded.trim()){converseStopAudio(s);s.handsFree=false;converseReleaseWebMic(s);if(s.remaining===0){converseLimit(s);converseStatus('Partner text arrived without audio. Conversation limit reached.');}else converseReady(s,'Partner text arrived without audio. Tap Resume conversation to continue.');return;}",'missing reply audio');
  one("        if(failed){conversePauseAuto(s,'Audio did not play. Tap Resume conversation.');return;}",
      "        if(failed){conversePauseAuto(s,typeof failed==='string'?failed:'Audio did not play. Tap Resume conversation.');return;}",'playback failure');
  one("      // iOS: the opt-in native player avoids WKWebView autoplay restrictions on automatic turns.\n      if(s.nativePlayback&&s.nativePlugin){\n        try{s.player?.pause();s.nativePlaying=true;Promise.resolve(s.nativePlugin.playConverse({wav:encoded})).then(result=>{if(!valid())return;s.nativePlaying=false;if(result?.finished===true)done(false);else web();},()=>{if(!valid())return;s.nativePlaying=false;web();});}catch{s.nativePlaying=false;web();}\n      }else if(s.webCtx?.state==='running'){",
      "      // Use the registered iOS player immediately, including the opening reply.\n      // A capture has not occurred yet, so nativePlayback is not a valid capability gate.\n      const iosPlayer=converseNativeMic();\n      if(iosPlayer){\n        const failed=()=>{if(!valid())return;s.nativePlaying=false;done('iOS could not play the partner audio. Tap Resume conversation.');};\n        s.nativePlugin=iosPlayer;\n        try{s.player?.pause();s.nativePlaying=true;Promise.resolve(iosPlayer.playConverse({wav:encoded})).then(result=>{if(!valid())return;s.nativePlaying=false;if(result?.finished===true)done(false);else failed();},failed);}catch{failed();}\n      }else if(s.webCtx?.state==='running'){",'native playback');
  s=s.slice(0,start)+block+s.slice(end);
  for(const tag of s.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi))
    if(!/\bsrc\s*=/.test(tag[1])&&!/application\/(?:ld\+json|json)/.test(tag[1]))new vm.Script(tag[2]);
  if(/Hands-free: (?:on|off)|Replay partner/.test(s))throw Error('Old controls remain; no changes made.');
  return s;
}
function main(){
  const root=path.resolve(process.argv[2]||'.'),file=path.join(root,'www/index.html');
  const swift=fs.readFileSync(path.join(root,'ios/App/App/AppDelegate.swift'),'utf8');
  const old=fs.readFileSync(file,'utf8'),next=patch(old,swift);
  if(old===next){console.log('iOS Converse playback-first fix already installed.');return;}
  const backup=file+'.ios-converse-playback-'+Date.now()+'.backup';
  fs.copyFileSync(file,backup,fs.constants.COPYFILE_EXCL);
  const tmp=file+'.ios-converse-playback-'+process.pid+'.tmp';
  try{fs.writeFileSync(tmp,next,{flag:'wx'});fs.renameSync(tmp,file);}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
  console.log('Installed iOS playback-first correction and simplified conversation controls. Native audio bridge verified in Swift source. Backup: '+backup);
}
if(require.main===module){try{main();}catch(e){console.error(e.message);process.exitCode=2;}}
module.exports={patch,checkSwift};
