// iOS-only audio route + local signal preflight. No mic data leaves this
// device before prepare resolves and the existing paid-session gate opens.
(function(root){
'use strict';
const api=root.NahtiveConversePilot,settings=root.NahtiveConversePilotConfig;
if(!api||!settings?.enabled||settings.nativePlatform!=='ios')return;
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
