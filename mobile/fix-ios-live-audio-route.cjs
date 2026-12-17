#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path');
function transform(src){
 const marker='/* nahtive-ios-audio-route-v1 */';
 if(src.includes(marker))return src;
 if(!src.includes('/* nahtive-ios-live-diagnostic-v1 */'))throw Error('Install the iOS live audio diagnostic first.');
 const begin=src.indexOf("async function startLiveConversation("),end=src.indexOf("async function endLiveConversation()",begin);
 if(begin<0||end<0)throw Error('Live conversation functions not found.');
 let body=src.slice(begin,end);
 function once(old,next){if(body.split(old).length!==2)throw Error('Expected live audio line not found: '+old.slice(0,100));body=body.replace(old,()=>next);}
 once("let stream = null, pc = null;", `let stream = null, pc = null;
      /* nahtive-ios-audio-route-v1 */
      const iosRoute = location.protocol==='capacitor:' || window.Capacitor?.getPlatform?.()==='ios';
      const iosSession = iosRoute ? navigator.audioSession : null;
      const previousIosAudioType = iosSession?.type || 'auto';
      let alternateContext=null, alternateSource=null, routeRestored=false, iosRouteTimer=null;
      const configureIosRoute = () => {
        if (iosSession) try { iosSession.type='play-and-record'; } catch(error) { console.warn('iOS full-duplex audio mode:',error?.name); }
      };
      const restoreIosRoute = () => {
        if(routeRestored)return; routeRestored=true; clearInterval(iosRouteTimer);
        try{alternateSource?.disconnect();}catch{}
        if(alternateContext)void alternateContext.close().catch(()=>{});
        if(iosSession)try{iosSession.type=previousIosAudioType;}catch{}
      };`);
 once("stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });", `if(iosRoute)configureIosRoute();
        stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        if(iosRoute)configureIosRoute();`);
 once("iosPlayButton.textContent = 'Enable conversation sound';", "iosPlayButton.textContent = 'Restore sound';");
 once("iosPlayButton.style.cssText = 'display:none;background:#f5b800;color:#0f172a;padding:12px;border:0;border-radius:6px;margin-top:8px;font-weight:700';", "iosPlayButton.style.cssText = 'display:inline-block;background:#f5b800;color:#0f172a;padding:12px;border:0;border-radius:6px;margin-top:8px;font-weight:700';");
 once("iosPlayButton.addEventListener('click', () => { void playIosConversationAudio(); });\n          iosAudioPanel.append(iosAudioLine, iosPlayButton);", `iosPlayButton.addEventListener('click', () => {
            configureIosRoute();
            remoteAudio.muted=false; remoteAudio.volume=1;
            if(alternateSource)try{alternateSource.disconnect();alternateSource=null;}catch{}
            if(alternateContext)void alternateContext.suspend().catch(()=>{});
            remoteAudio.pause();
            void playIosConversationAudio();
          });
          const alternateButton=document.createElement('button');
          alternateButton.type='button';alternateButton.textContent='Try alternate speaker';
          alternateButton.style.cssText='display:block;color:#0f172a;background:#fff;border:1px solid #b5bbc4;border-radius:6px;padding:10px;margin:8px auto 0;font-weight:600';
          alternateButton.addEventListener('click',async()=>{
            if(!remoteAudio.srcObject){iosPlaybackError='Waiting for incoming audio';return;}
            try{
              configureIosRoute();
              const Context=window.AudioContext||window.webkitAudioContext;
              if(!Context)throw Error('Alternate audio unavailable');
              alternateContext=alternateContext||new Context();
              const resumed=alternateContext.resume();
              if(!alternateSource){alternateSource=alternateContext.createMediaStreamSource(remoteAudio.srcObject);alternateSource.connect(alternateContext.destination);}
              await resumed;
              if(alternateContext.state!=='running')throw Error('Alternate audio paused');
              if(routeRestored){try{alternateSource?.disconnect();}catch{}return;}
              remoteAudio.muted=true;iosPlaybackError='';
            }catch(error){
              try{alternateSource?.disconnect();}catch{}alternateSource=null;
              remoteAudio.muted=false;iosPlaybackError=error?.message||'Alternate audio unavailable';
              console.warn('Ñahtive alternate iOS audio:',iosPlaybackError);
            }
          });
          remoteAudio.controls=true;
          remoteAudio.muted=false;
          remoteAudio.volume=1;
          remoteAudio.style.cssText='display:block;width:100%;height:44px;margin-top:8px;';
          iosAudioPanel.append(iosAudioLine, remoteAudio, iosPlayButton, alternateButton);`);
 once("if (iosPlayButton) iosPlayButton.style.display = 'none';","if (iosPlayButton) iosPlayButton.style.display = 'inline-block';");
 once("const playback = iosPlaybackError || (!remoteAudio.srcObject ? 'waiting' : remoteAudio.paused ? 'paused' : 'playing');", `const playback = iosPlaybackError || (alternateSource && alternateContext?.state==='running' ? 'alternate speaker' : !remoteAudio.srcObject ? 'waiting' : remoteAudio.paused ? 'paused' : remoteAudio.muted ? 'muted' : 'playing');`);
 once(" + ' · playback ' + playback;", " + ' · playback ' + playback + ' · audio mode ' + (iosSession?.type || 'automatic') + (iosSession?.state ? ' / ' + iosSession.state : '');");
 once("activeSession.cleanupIosAudioTest = cleanupIosAudioTest;", `activeSession.cleanupIosAudioTest = cleanupIosAudioTest;
          activeSession.restoreIosRoute = restoreIosRoute;
          iosRouteTimer=setInterval(()=>{
            if(liveVoiceSession===activeSession)return;
            if(!liveVoiceSession)restoreIosRoute();
            else{clearInterval(iosRouteTimer);try{alternateSource?.disconnect();}catch{}if(alternateContext)void alternateContext.close().catch(()=>{});}
          },500);`);
 once("try { pc?.close(); } catch {} stream?.getTracks().forEach(track => track.stop());", "try { pc?.close(); } catch {} stream?.getTracks().forEach(track => track.stop()); if(iosRoute)restoreIosRoute();");
 let rest=src.slice(end);
 const closeEnd=rest.indexOf("session.remoteAudio?.remove();");
 if(closeEnd>=0&&closeEnd<9000){const i=closeEnd+"session.remoteAudio?.remove();".length;rest=rest.slice(0,i)+" session.restoreIosRoute?.();"+rest.slice(i);}
 return src.slice(0,begin)+body+rest;
}
module.exports={transform};
if(require.main===module){
const file=path.join(process.cwd(),'www/index.html');
const original=fs.readFileSync(file,'utf8'),next=transform(original);
if(next===original){console.log('iOS full-duplex audio update already installed.');process.exit(0);}
const backup=path.join(process.cwd(),'.nahtive-ios-audio-route-backup.html');
if(!fs.existsSync(backup))fs.writeFileSync(backup,original,{flag:'wx'});
fs.writeFileSync(file+'.nahtive-audio-tmp',next);
fs.renameSync(file+'.nahtive-audio-tmp',file);
console.log('iOS full-duplex audio mode and alternate playback installed.');
}
