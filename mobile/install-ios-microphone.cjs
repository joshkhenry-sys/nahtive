#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
function transform(src){
 const marker='/* nahtive-ios-mic-v1 */';
 if(src.includes(marker))return src;
 const check="if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) {";
 const old="'Live audio is not supported in this browser. Use a browser with microphone and WebRTC support.'";
 if(src.split(check).length!==2||src.split(old).length!==2)throw Error("Expected live voice capability check not found; stop before modifying files.");
 return src.replace(check,check+"\n        /* nahtive-ios-mic-v1 */\n        console.info('Ñahtive live audio capabilities', {getUserMedia:typeof navigator.mediaDevices?.getUserMedia,peerConnection:typeof window.RTCPeerConnection,secureContext:window.isSecureContext,platform:window.Capacitor?.getPlatform?.()||'web'});").replace(old,`(location.protocol==='capacitor:'||window.Capacitor?.getPlatform?.()==='ios') ? 'Live voice is unavailable. Allow microphone access in Settings and try again. If using the simulator, test on an iPhone.' : ${old}`);
}
module.exports={transform};
if(require.main===module){
  const root=process.cwd(),html=path.join(root,'www/index.html'),plist=path.join(root,'ios/App/App/Info.plist');
  const source=fs.readFileSync(html,'utf8'),next=transform(source),originalPlist=fs.readFileSync(plist);
  const tmp=plist+'.nahtive-mic-tmp';
  execFileSync('/usr/bin/python3',['-c',"import plistlib, sys\nsrc,dest=sys.argv[1:]\nwith open(src,'rb') as f: info=plistlib.load(f)\ninfo['NSMicrophoneUsageDescription']='Ñahtive uses your microphone when you choose to practice pronunciation or have a live Spanish conversation.'\nwith open(dest,'wb') as f: plistlib.dump(info,f,sort_keys=False)\n",plist,tmp],{stdio:'inherit'});
  function backup(name,data){const f=path.join(root,name);if(!fs.existsSync(f))fs.writeFileSync(f,data,{flag:'wx'});}
  backup('.nahtive-ios-mic-index-backup.html',source);backup('.nahtive-ios-mic-Info-backup.plist',originalPlist);
  fs.writeFileSync(html+'.nahtive-mic-tmp',next);
  execFileSync('/usr/bin/plutil',['-lint',tmp],{stdio:'inherit'});
  fs.renameSync(tmp,plist);fs.renameSync(html+'.nahtive-mic-tmp',html);
  console.log('iOS microphone purpose description installed; existing sign-in and audio logic preserved.');
}
