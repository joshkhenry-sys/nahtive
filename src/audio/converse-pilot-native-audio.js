// Mobile only: preserve the existing iOS route bridge, with continuous WebAudio
// input/output (never fall back to a turn-based or replay-per-utterance engine).
(function(root){
'use strict';
const api=root.NahtiveConversePilot,settings=root.NahtiveConversePilotConfig;
if(!api||!settings?.enabled||settings.nativePlatform!=='ios')return;
if(root.Capacitor?.isPluginAvailable&&!root.Capacitor.isPluginAvailable('NahtiveLiveAudio'))return;
const route=root.Capacitor?.Plugins?.NahtiveLiveAudio;
if(!route||typeof route.begin!=='function'||typeof route.refresh!=='function'||typeof route.end!=='function')return;
const create=api.createClient;
let sequence=0;
api.createClient=function(options){
 if(options.makeAudio)return create(options);
 return create({...options,makeAudio:callbacks=>{
  const audio=api.browserAudio(callbacks),id='converse-6-1-'+Date.now()+'-'+(++sequence);
  let closed=false,started=false,chain=Promise.resolve();
  function close(){
   if(closed)return;closed=true;audio.close();
   // Do not race end against a late begin or refresh.
   if(started)void chain.catch(()=>{}).then(()=>route.end({id})).catch(()=>{});
  }
  return {
   async prepare(){
    started=true;
    // Invoke WebAudio preparation immediately in the click gesture.
    const prepared=audio.prepare();
    chain=Promise.resolve().then(()=>route.begin({id})).then(async()=>{await prepared;if(closed)throw Error('audio_closed');return route.refresh({id});});
    try{await Promise.all([prepared,chain]);if(closed)throw Error('audio_closed');}
    catch(e){close();throw e;}
   },
   start:()=>audio.start(),play:bytes=>audio.play(bytes),close,interrupt:()=>audio.interrupt()
  };
 }});
};
})(globalThis);
