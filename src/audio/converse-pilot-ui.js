// Classic script intentionally shares the learner app's lifecycle. Disabled
// unless a trusted staging artifact includes a matching gateway configuration.
(function(){
'use strict';
const api=globalThis.NahtiveConversePilot;
const settings=globalThis.NahtiveConversePilotConfig;
const config=api?.config(settings);
const permitted=!!config&&settings.clientOrigin===location.origin;
const buttonId='practice-live-pilot-standard';
const eligible=()=>permitted&&!!state.user&&state.plan==='pro'&&(!settings.founderOnly||(billingOwner===state.user.id&&billingEntitlement?.founder===true));
let stagingAuth=null,stagingSession=null;
function stagingLogin(){
 if(!settings.stagingAnonKey||!window.supabase?.createClient)return false;
 if(stagingSession)return true;
 if(document.getElementById('practice-live-pilot-auth'))return false;
 const root=document.querySelector('#conversation-workspace .academy-studio-actions');if(!root)return false;
 try{stagingAuth=stagingAuth||window.supabase.createClient(new URL(config.issuer).origin,settings.stagingAnonKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'nahtive-isolated-converse-pilot'}});}catch{return false;}
 const form=document.createElement('form');form.id='practice-live-pilot-auth';form.className='space-y-2 w-full';
 const label=document.createElement('p');label.textContent='Sign in with your isolated staging test account.';
 const email=document.createElement('input');email.type='email';email.placeholder='Staging email';email.required=true;email.setAttribute('aria-label','Staging email');email.autocomplete='off';email.className='block w-full border border-hairline rounded-xl p-3 text-ink bg-paper';
 const password=document.createElement('input');password.type='password';password.placeholder='Staging password';password.required=true;password.setAttribute('aria-label','Staging password');password.autocomplete='off';password.className=email.className;
 const submit=document.createElement('button');submit.type='submit';submit.textContent='Sign in to pilot';submit.className='bg-cobalt text-white rounded-xl p-3';const close=document.createElement('button');close.type='button';close.textContent='Cancel';close.onclick=()=>form.remove();
 const status=document.createElement('p');status.setAttribute('role','status');form.append(label,email,password,submit,close,status);root.after(form);
 form.onsubmit=async e=>{e.preventDefault();submit.disabled=true;status.textContent='Signing in…';const owner=state.user?.id;
  try{const {data,error}=await stagingAuth.auth.signInWithPassword({email:email.value,password:password.value});password.value='';if(error||!data?.session||owner!==state.user?.id||!form.isConnected)throw Error('sign_in_failed');stagingSession=data.session;form.remove();converseStatus('Staging account ready. Tap Start live conversation to begin.');}catch{status.textContent='Staging sign-in failed. Check the test account credentials.';submit.disabled=false;}};
 return false;
}
const sessionCurrent=s=>liveVoiceSession===s&&state.user?.id===s.owner&&state.activeWorkspaceView==='conversation';
function button(){return document.getElementById(buttonId);}
function refresh(){
 if(!permitted)return;
 const root=document.querySelector('#conversation-workspace .academy-studio-actions'),primary=document.getElementById('practice-live-start');
 if(!root||!primary)return;
 let b=button();
 if(!eligible()){
  if(b)b.hidden=true;
  if(!liveVoiceSession&&primary.getAttribute('aria-label')==='Start live conversation'){
   const span=primary.querySelector('span');if(span)span.textContent='Start talking';
   primary.setAttribute('aria-label','Start talking');
  }
  return;
 }
 if(!b){b=document.createElement('button');b.id=buttonId;b.type='button';b.className='bg-transparent text-ink font-bold border border-hairline rounded-xl px-4 py-3';b.textContent='Standard graded practice';b.addEventListener('click',()=>{if(!eligible()||liveVoiceSession||converseReviewBusy||lessonConversationBusy||phase5SpeakingBusy)return;void startTurnConverse();refresh();});root.appendChild(b);}
 b.hidden=!eligible()||!!liveVoiceSession||converseReviewBusy;
 if(eligible()&&!liveVoiceSession&&!converseReviewBusy&&!lessonConversationBusy&&!phase5SpeakingBusy){
  const span=primary.querySelector('span');if(span)span.textContent='Start live conversation';
  primary.setAttribute('aria-label','Start live conversation');
 }
}
function startDefault(){
 // Only on the exact private preview and only when no conversation is active.
 // Standard practice has its own distinct control and keeps its resume/send logic.
 if(!eligible()||liveVoiceSession||state.activeWorkspaceView!=='conversation')return false;
 start();return true;
}
function resetUi(message){
 converseButton('practice-live-start','Start live conversation',false);converseButton('practice-live-end','End conversation',true);converseStatus(message);refresh();
}
function renderDelta(s,speaker,delta){
 if(!sessionCurrent(s)||s.closing)return;
 const root=document.getElementById('practice-live-transcript');if(!root)return;
 // Streaming fragments are not complete learner turns. Never convert these
 // provisional captions into independent scored utterances or training records.
 let entry=s.captionRows[speaker];
 if(!entry){
  const row=document.createElement('div'),label=document.createElement('div'),body=document.createElement('div');
  row.className='conversation-turn '+(speaker==='learner'?'user':'partner');label.className='text-[11px] font-extrabold uppercase tracking-wider text-slateMuted mb-1';
  label.textContent=speaker==='learner'?'You':'Conversation partner';body.className='text-sm sm:text-base text-ink';
  row.append(label,body);root.append(row);entry=s.captionRows[speaker]=body;
 }
 entry.textContent=(entry.textContent+delta).slice(-12000);root.scrollTop=root.scrollHeight;
}
function start(){
 if(!eligible()||!sbClient||state.activeWorkspaceView!=='conversation'||liveVoiceSession||converseReviewBusy||lessonConversationBusy||phase5SpeakingBusy)return;
 if(settings.stagingAnonKey&&!stagingLogin())return;
 if(!navigator.mediaDevices?.getUserMedia||!(window.AudioContext||window.webkitAudioContext)||!window.AudioWorkletNode){converseStatus('Live pilot audio is unavailable on this device. Select Standard graded practice instead.');return;}
 if(typeof pauseScreenAudio==='function')pauseScreenAudio();else if(typeof phase4StopModel==='function')phase4StopModel();
 const s={engine:'premium-live-pilot',mode:'practice',owner:state.user.id,level:state.selectedLevel||'A1',closing:false,captionRows:{},pilot:null};
 liveVoiceSession=s;state.liveConversation=[];state.liveConversationEvaluation=null;
 document.getElementById('practice-live-transcript')?.replaceChildren();const feedback=document.getElementById('practice-live-feedback');if(feedback){feedback.classList.add('hidden');feedback.replaceChildren();}
 converseButton('practice-live-start','Live pilot active',true);converseButton('practice-live-end','End conversation',false);converseStatus('Preparing live conversation…');refresh();
 s.pilot=api.createClient({settings,level:s.level,workletUrl:api.workletUrl,
  getToken:async()=>{if(settings.stagingAnonKey){if(!sessionCurrent(s)||!stagingSession)throw Error('pilot_account_changed');return stagingSession.access_token;}const {data}=await sbClient.auth.getSession();if(!sessionCurrent(s)||data?.session?.user?.id!==s.owner)throw Error('account_changed');return data.session.access_token;},
  notify:e=>{if(!sessionCurrent(s)||s.closing)return;
   const messages={preparing:'Preparing microphone…',connecting:'Connecting live conversation…',ready:'Live conversation. Say hola to begin.',listening:'Live conversation · microphone on',partner_speaking:'Live conversation · microphone on',ending:'Ending live conversation…'};
   if(messages[e.type])converseStatus(messages[e.type]);
   if(e.type==='first_audio')s.firstAudioQueueMs=e.ms; // queued, not measured audible latency
  },
  onTranscript:(speaker,delta)=>renderDelta(s,speaker,delta),
  onEnded:result=>{if(!sessionCurrent(s))return;liveVoiceSession=null;const errors={pilot_auth_mismatch:'Sign in again to start live AI.',audio_unavailable:'Live microphone/audio could not start. Check permissions.',startup_timeout:'Live connection timed out before it was ready.',connection_lost:'Live connection could not start or was interrupted.',server_stop:'The live server ended this session.'};resetUi(result.confirmed?'Live pilot ended. Captions are provisional; use Standard graded practice for feedback.':(errors[result.reason]||'Live connection ended or was unavailable.')+' Use Standard graded practice if needed.');}
 });
 void s.pilot.start();
}
function leave(s){
 document.getElementById('practice-live-pilot-auth')?.remove();stagingSession=null;
 if(!s||s.engine!=='premium-live-pilot')return false;
 s.closing=true;liveVoiceSession=null;s.pilot?.abandon();resetUi('Conversation ended. Start whenever you are ready.');return true;
}
function end(s){
 if(!s||s.engine!=='premium-live-pilot')return false;
 if(!s.closing){s.closing=true;converseButton('practice-live-end','Ending…',true);converseStatus('Ending live conversation…');void s.pilot.stop();}
 return true;
}
globalThis.NahtiveConversePilotUI=Object.freeze({refresh,leave,end,startDefault});
})();
