// Native-only safety boundary. The voice controller may never break navigation.
(function(root){
'use strict';
const pilot=root.NahtiveConversePilotUI;
if(!pilot)return;
let pending=false,reported=new Set();
function referenceName(error){
 // Only report a known identifier, never log arbitrary error messages or data.
 const allowed=new Set(['state','billingOwner','billingEntitlement','liveVoiceSession','sbClient','lessonConversationBusy','converseReviewBusy','phase5SpeakingBusy','converseStatus','converseButton','pauseScreenAudio','phase4StopModel']);
 if(error?.name!=='ReferenceError')return '';
 const message=String(error.message||'');
 const candidates=[message.match(/^([A-Za-z_$][\w$]*) is not defined$/)?.[1],message.match(/^Cannot access '([A-Za-z_$][\w$]*)' before initialization$/)?.[1]];
 return candidates.find(n=>allowed.has(n))||'';
}
function report(method,error){
 if(reported.has(method))return;
 reported.add(method);
 // Do not log microphone content, credentials, IDs or arbitrary error strings.
 console.warn('NAHTIVE_MOBILE_CONVERSE '+method+' '+(error?.name==='ReferenceError'?'ReferenceError':'error')+(referenceName(error)?' missing='+referenceName(error):''));
}
function cleanup(s,method){
 if(s?.engine!=='premium-live-pilot')return false;
 s.closing=true;
 try{s.pilot?.abandon();}catch(e){report(method,e);}
 // Existing lexical application state may be unavailable on an old build.
 try{if(liveVoiceSession===s)liveVoiceSession=null;}catch(e){report(method,e);}
 return true;
}
root.NahtiveConversePilotUI=Object.freeze({
 refresh(){
  if(pending)return;pending=true;
  // No voice work can interrupt the caller (bottom tabs, plan rendering,
  // or lesson navigation) even if its bindings/DOM are not initialized.
  Promise.resolve().then(()=>{pending=false;try{pilot.refresh();}catch(e){report('refresh',e);}});
 },
 leave(s){try{return pilot.leave(s);}catch(e){report('leave',e);return cleanup(s,'leave');}},
 end(s){try{return pilot.end(s);}catch(e){report('end',e);return cleanup(s,'end');}},
 startDefault(){
  try{return pilot.startDefault();}
  catch(e){report('start',e);try{if(liveVoiceSession?.engine==='premium-live-pilot')cleanup(liveVoiceSession,'start');converseStatus('Live conversation could not start.'+(referenceName(e)?' Missing app binding: '+referenceName(e)+'.':' Please try again.'));}catch{}return true;}
 }
});
})(globalThis);
