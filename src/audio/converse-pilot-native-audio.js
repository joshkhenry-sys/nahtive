// iOS-only audio route + local signal preflight. No mic data leaves this
// device before prepare resolves and the existing paid-session gate opens.
(function(root){
'use strict';
const api=root.NahtiveConversePilot,settings=root.NahtiveConversePilotConfig;
if(!api||!settings?.enabled||settings.nativePlatform!=='ios')return;
// Private native duplex test. The existing client is the only network owner.
if(settings.nativeDuplexRequired===true){
 const plugin=root.Capacitor?.Plugins?.NahtiveDuplexAudio;
 const available=!!plugin&&(!root.Capacitor?.isPluginAvailable||root.Capacitor.isPluginAvailable('NahtiveDuplexAudio'));
 const create=api.createClient;let seq=0;
 api.createClient=function(options){
  if(options.makeAudio)return create(options);
  let reason='native_duplex_unavailable';
  return create({...options,onEnded:r=>options.onEnded?.(r.reason==='audio_unavailable'?{...r,reason}:r),makeAudio:cb=>{
   const id='duplex-'+Date.now()+'-'+(++seq);
   let closed=false,active=false,ready=false,checking=false,frames=0,signals=0,pending=0,waitResolve,waitReject,timer,outputResolve,outputReject;
   const handles=[];
   function clear(){root.clearTimeout(timer);timer=null;}
   function close(){
    if(closed)return;closed=true;active=false;checking=false;clear();waitReject?.(Error('closed'));outputReject?.(Error('closed'));
    for(const h of handles)void Promise.resolve(h.remove()).catch(()=>{});
    if(available)void Promise.resolve(plugin.stopDuplex({id})).catch(()=>{});
   }
   function fault(code){if(closed)return;reason='native_duplex_fault';console.info('NAHTIVE_IOS_DUPLEX fault='+String(code||'audio'));if(active||ready&&!checking&&settings.nativeDuplexDiagnosticOnly!==true)cb.onFault();else{waitReject?.(Error(reason));outputReject?.(Error(reason));close();}}
   async function listen(name,fn){const h=await plugin.addListener(name,fn);if(closed){await h.remove();throw Error('closed');}handles.push(h);}
   function decode(pcm){
    if(typeof pcm!=='string'||pcm.length!==1280)return null;
    try{const str=root.atob(pcm),b=new Uint8Array(str.length);if(b.length!==960)return null;for(let i=0;i<b.length;i++)b[i]=str.charCodeAt(i);return b.buffer;}catch{return null;}
   }
   function encode(buffer){const b=new Uint8Array(buffer);let str='';for(let i=0;i<b.length;i+=8192)str+=String.fromCharCode(...b.subarray(i,i+8192));return root.btoa(str);}
   function play(buffer){
    if(closed||!ready||!(buffer instanceof ArrayBuffer)||!buffer.byteLength||buffer.byteLength%2||buffer.byteLength>96000)throw Error('invalid_playback');
    if(pending>=24)throw Error('playback_backlog');pending++;cb.onPlayback(true);
    return Promise.resolve(plugin.playDuplex({id,pcm:encode(buffer)})).catch(e=>{fault('playback');throw e;}).finally(()=>pending--);
   }
   return {
    async prepare(){
     if(!available)throw Error(reason);
     try{
      await listen('duplexFrame',e=>{
       if(closed||e?.id!==id)return;const frame=decode(e.pcm);if(!frame)return;
       if(active){cb.onFrame(frame);return;}
       if(!checking)return;
       const v=new DataView(frame);let sum=0;for(let i=0;i<960;i+=2){const x=v.getInt16(i,true)/32768;sum+=x*x;}frames++;
       if(Math.sqrt(sum/480)>=.004)signals++;
       if(signals>=2){checking=false;clear();console.info('NAHTIVE_IOS_DUPLEX signal=yes frames='+frames);waitResolve?.();}
      });
      await listen('duplexOutput',e=>{if(!closed&&e?.id===id&&e.playing===false){cb.onPlayback(false);outputResolve?.();}});
      await listen('duplexFault',e=>{if(e?.id===id)fault(e.code);});
      if(closed)throw Error('closed');const start=await plugin.startDuplex({id});
      if(closed){await plugin.stopDuplex({id});throw Error('closed');}
      if(start?.rate!==24000||start?.frameBytes!==960)throw Error('native_audio_format');
      ready=true;
      if(settings.nativeDuplexDiagnosticOnly===true){
       reason='native_duplex_speaker_failed';options.notify?.({type:'native_tone'});
       const tone=new ArrayBuffer(24000),view=new DataView(tone);for(let i=0;i<12000;i++)view.setInt16(i*2,Math.round(4500*Math.sin(2*Math.PI*660*i/24000)*Math.min(1,i/240,(12000-i)/240)),true);
       const completed=new Promise((resolve,reject)=>{outputResolve=resolve;outputReject=reject;timer=root.setTimeout(()=>reject(Error(reason)),3000);});
       void completed.catch(()=>{});await play(tone);await completed;clear();console.info('NAHTIVE_IOS_DUPLEX speaker_test=complete');
      }
      options.notify?.({type:'mic_check'});
      const signal=new Promise((resolve,reject)=>{waitResolve=resolve;waitReject=reject;checking=true;timer=root.setTimeout(()=>{reason=frames?'mic_no_signal':'mic_no_frames';console.info('NAHTIVE_IOS_DUPLEX signal=no frames='+frames);reject(Error(reason));},8000);});
      await signal;if(closed)throw Error('closed');
      if(settings.nativeDuplexDiagnosticOnly===true){
       reason='native_duplex_check_done';throw Error(reason); // deliberate: no authentication or network dial in the diagnostic build
      }
     }catch(e){close();throw e;}
    },
    start(){if(closed||!ready||settings.nativeDuplexDiagnosticOnly===true)throw Error('audio_unavailable');active=true;},
    play(bytes){void play(bytes).catch(()=>{});},close,interrupt(){}
   };
  }});
 };
 return;
}
const route=root.Capacitor?.isPluginAvailable&&!root.Capacitor.isPluginAvailable('NahtiveLiveAudio')?null:root.Capacitor?.Plugins?.NahtiveLiveAudio;
const canRoute=route&&typeof route.begin==='function'&&typeof route.refresh==='function'&&typeof route.end==='function';
const create=api.createClient;
let sequence=0;
api.createClient=function(options){
 if(options.makeAudio)return create(options);
 let diagnosticReason=null;
 return create({...options,onEnded:result=>options.onEnded?.(diagnosticReason&&result.reason==='audio_unavailable'?{...result,reason:diagnosticReason}:result),makeAudio:callbacks=>{
  const id='converse-6-1-'+Date.now()+'-'+(++sequence);
  let closed=false,routeStarted=false,chain=Promise.resolve(),timer=null,rejectCheck=null,active=false,checking=false,captureStarted=false,frames=0,signalFrames=0,maxRms=0,resolveCheck=null,previousType=null,webManaged=false;
  const audio=api.browserAudio({...callbacks,onFrame:frame=>{
   if(closed)return;
   if(active){callbacks.onFrame(frame);return;}
   if(!checking||!(frame instanceof ArrayBuffer)||frame.byteLength!==960)return;
   // Local signal strength only, not speech detection or recording.
   const data=new DataView(frame);let sum=0;
   for(let i=0;i<data.byteLength;i+=2){const x=data.getInt16(i,true)/32768;sum+=x*x;}
   const rms=Math.sqrt(sum/(data.byteLength/2));frames++;maxRms=Math.max(maxRms,rms);
   if(rms>=.004)signalFrames++;
   if(signalFrames>=2){checking=false;root.clearTimeout(timer);console.info('NAHTIVE_IOS_MIC_CHECK signal=yes frames='+frames);resolveCheck?.();}
  }});
  function close(){
   if(closed)return;closed=true;checking=false;root.clearTimeout(timer);rejectCheck?.(Error('audio_closed'));
   audio.close();
   if(routeStarted)void chain.catch(()=>{}).then(()=>route.end({id})).catch(()=>{});
   if(webManaged)try{if(root.navigator.audioSession.type==='play-and-record')root.navigator.audioSession.type=previousType;}catch{}
  }
  return {
   async prepare(){
    // Give WebKit control of the duplex category if supported. Changing
    // AVAudioSession independently during WKWebView capture can interfere.
    try{if(root.navigator?.audioSession){previousType=root.navigator.audioSession.type;root.navigator.audioSession.type='play-and-record';webManaged=root.navigator.audioSession.type==='play-and-record';}}catch{}
    const prepared=audio.prepare(); // Preserve the user's original tap gesture.
    if(!webManaged&&canRoute){
     routeStarted=true;
     chain=Promise.resolve().then(()=>route.begin({id})).then(async()=>{await prepared;if(closed)throw Error('audio_closed');return route.refresh({id});});
    }
    try{
     await Promise.all([prepared,chain]);if(closed)throw Error('audio_closed');
     console.info('NAHTIVE_IOS_MIC_CHECK route='+(webManaged?'webkit':routeStarted?'native':'default'));
     options.notify?.({type:'mic_check'});
     const signal=new Promise((resolve,reject)=>{resolveCheck=resolve;rejectCheck=reject;checking=true;timer=root.setTimeout(()=>{
       checking=false;diagnosticReason=frames===0?'mic_no_frames':'mic_no_signal';console.info('NAHTIVE_IOS_MIC_CHECK signal=no frames='+frames+' maxRms='+maxRms.toFixed(6));reject(Error(diagnosticReason));
     },8000);});
     void signal.catch(()=>{}); // also handle a synchronous worklet-start failure
     captureStarted=true;audio.start();
     await signal;if(closed)throw Error('audio_closed');
    }catch(e){close();throw e;}
   },
   start(){if(closed||!captureStarted)throw Error('audio_unavailable');active=true;},play:bytes=>audio.play(bytes),close,interrupt:()=>audio.interrupt()
  };
 }});
};
})(globalThis);
