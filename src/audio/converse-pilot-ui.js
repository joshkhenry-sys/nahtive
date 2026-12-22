// Classic script intentionally shares the learner app's lifecycle. Disabled
// unless a trusted staging artifact includes a matching gateway configuration.
(function(){
'use strict';
const api=globalThis.NahtiveConversePilot;
const baseSettings=globalThis.NahtiveConversePilotConfig;
let settings=baseSettings,config=api?.config(settings),permitted=!!config&&settings.clientOrigin===location.origin,subscriber=config?.budgetScope==='subscriber';
function selectRoute(){
 // Existing fixed-scope installed configs remain compatible. Production
 // routes by verified app membership for UX only; the gateway independently
 // authenticates and the database enforces entitlement and spending.
 if(!baseSettings?.subscriberEndpoint)return;
 let current;
 try{if(liveVoiceSession?.engine==='premium-live-pilot')return;if(state.user)current=billingOwner===state.user.id&&billingEntitlement;}catch{return;}
 const useSubscriber=!!current&&(current.subscription_status==='active'||(baseSettings.subscriberFounder===true&&current.founder===true));
 settings=useSubscriber?{...baseSettings,budgetScope:'subscriber',endpoint:baseSettings.subscriberEndpoint}:baseSettings;
 config=api?.config(settings);permitted=!!config&&settings.clientOrigin===location.origin;subscriber=useSubscriber||config?.budgetScope==='subscriber';
}
const eligible=()=>permitted&&!!state.user&&state.plan==='pro'&&(subscriber?
 billingOwner===state.user.id&&(billingEntitlement?.subscription_status==='active'||(settings.subscriberFounder===true&&billingEntitlement?.founder===true)):
 !settings.founderOnly||(billingOwner===state.user.id&&billingEntitlement?.founder===true));
let stagingAuth=null,stagingSession=null,lastUsage=null;
const settling=new Map();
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
const clockText=seconds=>Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
const pendingForOwner=()=>settling.has(state.user?.id);
const limitReason=reason=>['session_limit','deadline','usage_limit','edge_runtime_limit'].includes(reason);
function rememberUsage(owner,result){
 if(result?.confirmed&&result.usage&&state.user?.id===owner)lastUsage={owner,subscriber:result.usage.scope==='subscriber',usage:result.usage};
}
const remainingAllowance=usage=>subscriber?usage?.userRemainingSeconds:usage?.pilotRemainingSeconds;
function balanceText(){
 if(lastUsage.usage.overrun)return subscriber?'Live conversation is temporarily paused.':'Private test paused for billing review.';
 if(lastUsage.usage.founderUnlimited===true)return 'Founder Premium · no individual monthly limit · shared operating allowance applies.';
 const seconds=remainingAllowance(lastUsage.usage);
 return (subscriber?'Your last confirmed monthly allowance · ':'Last confirmed test balance · ')+clockText(seconds)+(seconds<45?' · Not enough time for another session.':'');
}
function activeNote(s){
 if(s.closing)return 'Confirming conversation usage…';
 if(!Number.isInteger(s.remainingSeconds))return 'Preparing live conversation…';
 const seconds=s.remainingSeconds;
 return 'Time remaining · '+clockText(seconds)+(seconds<=15?' · Finish your thought.':'');
}
function refresh(){
 // Remove any legacy engine-switch control left in a previously rendered DOM.
 document.getElementById('practice-live-pilot-standard')?.remove();
 selectRoute();
 if(!permitted)return;
 const primary=document.getElementById('practice-live-start');
 if(!primary)return;
 const live=eligible();
 const note=document.querySelector('#conversation-workspace .academy-conversation > p.text-xs');
 if(lastUsage&&(lastUsage.owner!==state.user?.id||lastUsage.subscriber!==subscriber))lastUsage=null;
 if(note){
  const s=liveVoiceSession;
  if(!live)note.textContent=subscriber?'Live conversation requires an active Premium subscription.':'This is practice, not a formal proficiency test. End the conversation after a few exchanges to get feedback.';
  else if(s?.engine==='premium-live-pilot')note.textContent=activeNote(s);
  else if(pendingForOwner())note.textContent='Confirming the previous conversation’s usage…';
  else if(lastUsage)note.textContent=balanceText();
  else note.textContent=settings.nativePlatform==='ios'&&settings.nativeDuplexDiagnosticOnly?'Offline audio test · no AI usage.':subscriber?'Up to 90 seconds per conversation · monthly allowance applies.':'Private test · up to 90 seconds per conversation.';
 }
 if(!live){
  if(!liveVoiceSession&&primary.getAttribute('aria-label')==='Start live conversation'){
   const span=primary.querySelector('span');if(span)span.textContent='Start talking';
   primary.setAttribute('aria-label','Start talking');
  }
  return;
 }
 if(!liveVoiceSession&&!converseReviewBusy&&!lessonConversationBusy&&!phase5SpeakingBusy){
  const pending=pendingForOwner(),label=pending?'Finishing previous conversation…':'Start live conversation';
  primary.disabled=pending;
  const span=primary.querySelector('span');if(span)span.textContent=label;
  primary.setAttribute('aria-label',label);
 }
}
function startDefault(){
 // An eligible Converse start is always owned by the live controller.
 // Never start a different engine on a live connection failure or repeat click.
 if(state.activeWorkspaceView!=='conversation')return false;
 selectRoute();
 if(baseSettings?.subscriberEndpoint&&state.user&&state.plan==='pro'&&billingOwner!==state.user.id){converseStatus('Checking your Premium membership. Please try again.');return true;}
 if(subscriber&&baseSettings?.subscriberEndpoint&&!permitted){converseStatus('Live conversation configuration could not be verified.');return true;}
 if(subscriber&&permitted&&!eligible()){converseStatus('An active Premium subscription is required for live conversation.');return true;}
 if(!eligible())return false;
 if(pendingForOwner()){converseStatus('Finishing your previous conversation. Please wait.');return true;}
 if(!liveVoiceSession)start();
 return true;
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
 if(pendingForOwner())return;
 if(settings.stagingAnonKey&&!stagingLogin())return;
 if(!(settings.nativePlatform==='ios'&&settings.nativeDuplexRequired)&&(!navigator.mediaDevices?.getUserMedia||!(window.AudioContext||window.webkitAudioContext)||!window.AudioWorkletNode)){converseStatus('Live conversation audio is unavailable on this device. Check microphone permissions or try a supported browser.');return;}
 if(typeof pauseScreenAudio==='function')pauseScreenAudio();else if(typeof phase4StopModel==='function')phase4StopModel();
 const sessionSettings=settings,sessionSubscriber=subscriber;
 const s={engine:'premium-live-pilot',mode:'practice',owner:state.user.id,level:state.selectedLevel||'A1',closing:false,endingSoon:false,wasReady:false,captionRows:{},pilot:null};
 liveVoiceSession=s;state.liveConversation=[];state.liveConversationEvaluation=null;
 document.getElementById('practice-live-transcript')?.replaceChildren();const feedback=document.getElementById('practice-live-feedback');if(feedback){feedback.classList.add('hidden');feedback.replaceChildren();}
 converseButton('practice-live-start','Live pilot active',true);converseButton('practice-live-end','End conversation',false);converseStatus('Preparing live conversation…');refresh();
 s.pilot=api.createClient({settings:sessionSettings,level:s.level,workletUrl:api.workletUrl,
  getToken:async()=>{if(sessionSettings.stagingAnonKey){if(!sessionCurrent(s)||!stagingSession)throw Error('pilot_account_changed');return stagingSession.access_token;}const {data}=await sbClient.auth.getSession();if(!sessionCurrent(s)||data?.session?.user?.id!==s.owner)throw Error('account_changed');return data.session.access_token;},
  notify:e=>{if(!sessionCurrent(s))return;
   if(e.type==='ending'){
    s.closing=true;
    converseButton('practice-live-start','Ending conversation…',true);
    converseButton('practice-live-end','Ending…',true);
    converseStatus(limitReason(e.reason)?'Conversation time limit reached. Confirming usage…':'Ending live conversation…');refresh();return;
   }
   if(s.closing)return;
   if(e.type==='ready')s.wasReady=true;
   if(e.type==='remaining'){
    s.remainingSeconds=e.seconds;
    if(e.endingSoon&&!s.endingSoon){s.endingSoon=true;converseStatus('Your conversation ends shortly. Finish your thought.');}
    refresh();return;
   }
   const messages={preparing:'Preparing microphone…',mic_check:'Checking iPhone microphone. Say hola now.',native_tone:'Playing a short speaker test tone…',connecting:'Connecting live conversation…',ready:'Live conversation. Say hola to begin.',listening:'Live conversation · microphone on',partner_speaking:'Live conversation · microphone on'};
   if(messages[e.type]&&!s.endingSoon)converseStatus(messages[e.type]);
   if(e.type==='first_audio')s.firstAudioQueueMs=e.ms; // queued, not measured audible latency
  },
  onTranscript:(speaker,delta)=>renderDelta(s,speaker,delta),
  onEnded:result=>{if(!sessionCurrent(s))return;liveVoiceSession=null;rememberUsage(s.owner,result);
   const subscriber=sessionSubscriber;
   const messages={user_stop:'Conversation ended.',session_limit:'Conversation ended at its time limit.',deadline:'Conversation ended at its time limit.',usage_limit:'Conversation ended at its time limit.',edge_runtime_limit:'Conversation ended at its time limit.',pilot_auth_mismatch:'Sign in again to start live AI.',audio_unavailable:'Microphone or audio became unavailable. Check permissions.',mic_no_frames:'iPhone microphone is not delivering audio. No live AI session was started.',mic_no_signal:'iPhone microphone received no usable signal. No live AI session was started.',native_duplex_unavailable:'Native iPhone audio could not start. No live AI session was started.',native_duplex_fault:'Native iPhone audio was interrupted.',native_duplex_speaker_failed:'The native speaker test did not complete. No live AI session was started.',native_duplex_check_done:'Native microphone signal detected and speaker tone played. Did you hear the tone? No AI session was started.',startup_timeout:'Live connection timed out before it was ready.',connection_lost:'Live connection was interrupted.',connection_slow:'Network audio upload fell behind.',client_backpressure:'Network audio download fell behind.',playback_backlog:'Audio playback fell behind.',invalid_playback:'Audio playback became unavailable.',input_timeout:'Microphone stopped sending audio.',audio_rate_exceeded:'Microphone audio arrived too quickly.',provider_content:'The voice service ended this conversation.',provider_expired:'The voice session expired.',provider_remote_hangup:'The voice service disconnected.',provider_connection_lost:'The voice service lost its connection.',provider_closed:'The voice service ended this conversation.',provider_error:'The voice service reported an error.',provider_lost:'Connection to the voice service was lost.',pilot_unavailable:subscriber?'Live conversation is temporarily unavailable.':'The private live test is unavailable.',subscriber_not_enabled:'Live conversation has not been enabled for this account yet.',subscriber_rollout_disabled:'Live conversation is not available yet.',subscriber_session_active:'A conversation is already active on your account. End it before trying again.',subscriber_capacity_reached:'Live conversation is busy. Try again shortly.',live_allowance_reached:subscriber?'There is not enough available conversation time for another session. No AI session was started.':'There is not enough private test time remaining to start another conversation. No AI session was started.',pilot_session_unconfirmed:'An earlier session is awaiting usage confirmation. Try again in a moment.',pilot_overrun_review:subscriber?'Live conversation is temporarily paused.':'The private test is paused for billing review.',authentication_failed:'Sign in again to start live AI.',authentication_timeout:'Sign-in verification timed out.',reservation_unavailable:subscriber?'The conversation allowance could not be verified. Try again later.':'The test allowance could not be verified. Try again later.',bind_rejected:'Live session could not be confirmed. Try again later.',bind_unavailable:'Live session verification is temporarily unavailable.',lease_not_active:'The live session is no longer active.',provider_start_timeout:'The voice service took too long to connect.',provider_connect_failed:'The voice service could not connect.',provider_start_failed:'The voice service could not start.',invalid_audio_frame:'Microphone audio format became unavailable.',stream_error:'The live audio connection encountered an error.'};
   const message=Object.hasOwn(messages,result.reason)?messages[result.reason]:'Live conversation ended unexpectedly.';
   const noRetry=['provider_content','subscriber_not_enabled','subscriber_rollout_disabled','subscriber_capacity_reached','subscriber_session_active','live_allowance_reached','pilot_session_unconfirmed','pilot_overrun_review','native_duplex_check_done','native_duplex_speaker_failed','mic_no_frames','mic_no_signal','native_duplex_unavailable'].includes(result.reason)||result.usage?.overrun;
   const tooLittle=result.confirmed&&result.usage&&!result.usage.founderUnlimited&&(subscriber?result.usage.userRemainingSeconds:result.usage.pilotRemainingSeconds)<45;
   const suffix=noRetry?'':tooLittle?(subscriber?' Not enough monthly conversation time remains.':' Not enough private test time remains for another conversation.'):result.confirmed?' Start again whenever you are ready.':s.wasReady?' Usage confirmation may still be pending.':'';
   resetUi(message+suffix);
  }
 });
 void s.pilot.start();
}
function leave(s){
 document.getElementById('practice-live-pilot-auth')?.remove();stagingSession=null;
 if(!s||s.engine!=='premium-live-pilot')return false;
 s.closing=true;liveVoiceSession=null;
 const completion=s.pilot?.ended;
 if(completion&&typeof completion.then==='function'){
  settling.set(s.owner,s);
  // Returning to the Converse tab must not create a second paid session
  // while the old connection is still confirming its usage.
  void completion.then(result=>{if(settling.get(s.owner)!==s)return;settling.delete(s.owner);rememberUsage(s.owner,result);
   if(state.user?.id===s.owner&&state.activeWorkspaceView==='conversation'&&!liveVoiceSession){
    resetUi(result.confirmed?'Conversation ended.':s.wasReady?'Conversation ended. Usage confirmation may still be pending.':'Conversation ended.');
   }else refresh();
  },()=>{if(settling.get(s.owner)===s){settling.delete(s.owner);refresh();}}).catch(()=>{});
 }
 s.pilot?.abandon();resetUi(pendingForOwner()?'Finishing your previous conversation…':'Conversation ended.');return true;
}
function end(s){
 if(!s||s.engine!=='premium-live-pilot')return false;
 if(!s.closing){s.closing=true;converseButton('practice-live-end','Ending…',true);converseStatus('Ending live conversation…');refresh();void s.pilot.stop();}
 return true;
}
globalThis.NahtiveConversePilotUI=Object.freeze({refresh,leave,end,startDefault});
})();
