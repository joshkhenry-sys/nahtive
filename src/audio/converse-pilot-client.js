(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else {root.NahtiveConversePilot=api;api.workletUrl=new URL('converse-pilot-worklet.js',document.currentScript.src).href;}})(globalThis,function(){
'use strict';
const LEVELS=new Set(['A1','A2','B1','B2','C1','C2']);
const CLIENT_BUFFER=48000,PLAYBACK_QUEUE_SECONDS=3,START_MS=20000,CLOSE_MS=6500;
const SERVER_END_CODES=new Set(['stopped','deadline','usage_limit','edge_runtime_limit','input_timeout','provider_start_timeout','provider_lost','provider_error','provider_protocol_error','provider_send_failed','provider_connect_failed','provider_start_failed','provider_closed','provider_expired','provider_content','provider_remote_hangup','provider_connection_lost','client_backpressure','audio_rate_exceeded','invalid_audio_frame','pilot_unavailable','subscriber_rollout_disabled','subscriber_not_enabled','subscriber_capacity_reached','subscriber_session_active','live_allowance_reached','pilot_session_unconfirmed','pilot_overrun_review','authentication_failed','authentication_timeout','reservation_unavailable','bind_rejected','bind_unavailable','lease_not_active']);
const serverReason=(code,fallback='server_stop')=>SERVER_END_CODES.has(code)?code:fallback;
function config(value){
 if(value?.enabled!==true)return null;
 try{
  const endpoint=new URL(value.endpoint),issuer=new URL(value.issuer),budgetScope=value.budgetScope??'pilot';
  if(!['pilot','subscriber'].includes(budgetScope))return null;
  const subscriber=budgetScope==='subscriber';
  const allowedPath=subscriber?endpoint.pathname==='/functions/v1/converse-live-subscriber'&&endpoint.host===issuer.host:
    endpoint.pathname==='/v1/converse/pilot'||(endpoint.pathname==='/functions/v1/converse-live-pilot'&&endpoint.host===issuer.host);
  if(endpoint.protocol!=='wss:'||!allowedPath||endpoint.search||endpoint.hash||endpoint.username||endpoint.password||
    issuer.protocol!=='https:'||issuer.pathname!=='/auth/v1'||issuer.search||issuer.hash||issuer.username||issuer.password)return null;
  // Scope is fixed in the installed configuration, never an app control or
  // an identifier sent to the gateway.
  return Object.freeze({endpoint:endpoint.href,issuer:issuer.href,budgetScope});
 }catch{return null;}
}
function tokenMatches(token,issuer,decode=atob){
 try{const parts=token.split('.');if(parts.length!==3||token.length>8192)return false;
  const payload=JSON.parse(decode(parts[1].replace(/-/g,'+').replace(/_/g,'/')));
  return payload.iss===issuer&&typeof payload.exp==='number'&&payload.exp>Date.now()/1000;
 }catch{return false;}
}
function browserAudio({AudioContextCtor=globalThis.AudioContext||globalThis.webkitAudioContext,WorkletCtor=globalThis.AudioWorkletNode,mediaDevices=globalThis.navigator?.mediaDevices,workletUrl,onFrame,onFault,onPlayback}){
 let ctx,stream,input,worker,muted,closed=false,pending=new Set(),next=0;
 function clearPlayback(){for(const p of pending){try{p.stop();p.disconnect();}catch{}}pending.clear();next=0;onPlayback(false);}
 function close(){if(closed)return;closed=true;clearPlayback();try{worker?.port.postMessage('stop');worker?.disconnect();input?.disconnect();muted?.disconnect();}catch{}for(const t of stream?.getTracks()||[])t.stop();if(ctx)Promise.resolve(ctx.close()).catch(()=>{});}
 return {
  async prepare(){
   // Construct and resume directly in the user's start-gesture call stack.
   if(!AudioContextCtor||!WorkletCtor||!mediaDevices?.getUserMedia)throw Error('streaming_audio_unavailable');
   ctx=new AudioContextCtor({latencyHint:'interactive'});const resumed=ctx.resume();const mic=mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false}).then(s=>{if(closed){for(const t of s.getTracks())t.stop();throw Error('audio_closed');}stream=s;return s;});
   await Promise.all([resumed,mic]);if(closed||ctx.state!=='running')throw Error('audio_unavailable');
   await ctx.audioWorklet.addModule(workletUrl);if(closed)throw Error('audio_closed');
   worker=new WorkletCtor(ctx,'nahtive-pilot-capture',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1]});
   worker.port.onmessage=e=>{if(!closed&&e.data instanceof ArrayBuffer&&e.data.byteLength===960)onFrame(e.data);};worker.onprocessorerror=()=>onFault();
   input=ctx.createMediaStreamSource(stream);muted=ctx.createGain();muted.gain.value=0;
   input.connect(worker);worker.connect(muted).connect(ctx.destination);
   for(const t of stream.getAudioTracks()){t.addEventListener('ended',()=>{if(!closed)onFault();},{once:true});}
   ctx.addEventListener?.('statechange',()=>{if(!closed&&ctx.state!=='running')onFault();});
  },
  start(){if(closed||ctx.state!=='running')throw Error('audio_unavailable');worker.port.postMessage('start');},
  play(bytes){
   if(closed||ctx.state!=='running'||!(bytes instanceof ArrayBuffer)||!bytes.byteLength||bytes.byteLength%2||bytes.byteLength>96000)throw Error('invalid_playback');
   const samples=bytes.byteLength/2,b=ctx.createBuffer(1,samples,24000),channel=b.getChannelData(0),v=new DataView(bytes);
   for(let i=0;i<samples;i++)channel[i]=v.getInt16(i*2,true)/32768;
   const at=Math.max(ctx.currentTime+0.035,next);
   if(at+b.duration-ctx.currentTime>PLAYBACK_QUEUE_SECONDS)throw Error('playback_backlog');
   const node=ctx.createBufferSource();node.buffer=b;node.connect(ctx.destination);pending.add(node);
   node.onended=()=>{pending.delete(node);try{node.disconnect();}catch{}if(!pending.size)onPlayback(false);};
   node.start(at);next=at+b.duration;onPlayback(true);
  },
  close,interrupt:clearPlayback
 };
}
function createClient({settings,level,getToken,makeSocket=url=>new WebSocket(url),makeAudio=browserAudio,workletUrl,notify=()=>{},onTranscript=()=>{},onEnded=()=>{},schedule=setTimeout,cancel=clearTimeout,now=()=>globalThis.performance?.now?.()??Date.now()}){
 const cfg=config(settings);let state='idle',audio,socket,startTimer,stopTimer,hardTimer,countdownTimer,closed=false,stopSent=false,resolveEnd,stopReason=null,firstAudio=false,activeAt=0,clientDeadline=0,audioClosed=false,authPending=false;
 const ended=new Promise(r=>resolveEnd=r);
 function status(type,extra={}){try{notify({type,...extra});}catch{}}
 function clearTimers(){for(const t of [startTimer,stopTimer,hardTimer,countdownTimer])if(t!==undefined)cancel(t);}
 function closeAudio(){if(audioClosed||!audio)return;audioClosed=true;try{audio?.close();}catch{}}
 function finish(confirmed,reason,usage){if(closed)return;closed=true;state='ended';clearTimers();closeAudio();try{socket?.close();}catch{}const result={confirmed,reason:stopReason||reason,...(confirmed&&usage?{usage}: {})};resolveEnd(result);try{onEnded(result);}catch{}}
 function stop(reason='user_stop'){
  if(closed||state==='stopping')return ended;
  stopReason=reason;state='stopping';clearTimers();closeAudio();
  status('ending',{reason});
  if(socket?.readyState===1&&stopSent===false){stopSent=true;stopTimer=schedule(()=>finish(false,reason),CLOSE_MS);try{socket.send(JSON.stringify({type:'stop'}));}catch{finish(false,reason);return ended;}}
  else finish(false,reason);
  return ended;
 }
 function tickRemaining(){
  if(state!=='active')return;
  const remainingMs=Math.max(0,clientDeadline-now());
  const seconds=Math.ceil(remainingMs/1000);
  status('remaining',{seconds,endingSoon:seconds<=15});
  if(remainingMs>0)countdownTimer=schedule(tickRemaining,Math.min(1000,remainingMs));
 }
 function confirmedUsage(value){
  if(!value||!Number.isSafeInteger(value.chargedSeconds)||value.chargedSeconds<0||value.chargedSeconds>86400||typeof value.overrun!=='boolean')return null;
  if(cfg.budgetScope==='subscriber'){
   if(value.founderUnlimited===true){
    if(value.scope!=='subscriber'||value.userRemainingSeconds!==null||Object.hasOwn(value,'pilotRemainingSeconds')||Object.hasOwn(value,'sharedRemainingSeconds'))return null;
    return {scope:'subscriber',chargedSeconds:value.chargedSeconds,overrun:value.overrun,founderUnlimited:true,userRemainingSeconds:null};
   }
   if(Object.hasOwn(value,'founderUnlimited'))return null;
   if(value.scope!=='subscriber'||!Number.isSafeInteger(value.userRemainingSeconds)||value.userRemainingSeconds<0||value.userRemainingSeconds>3600||
      Object.hasOwn(value,'pilotRemainingSeconds')||Object.hasOwn(value,'sharedRemainingSeconds')||(value.overrun&&value.userRemainingSeconds!==0))return null;
   return {scope:'subscriber',chargedSeconds:value.chargedSeconds,userRemainingSeconds:value.userRemainingSeconds,overrun:value.overrun};
  }
  if(value.scope!==undefined||Object.hasOwn(value,'founderUnlimited')||Object.hasOwn(value,'userRemainingSeconds')||!Number.isSafeInteger(value.pilotRemainingSeconds)||value.pilotRemainingSeconds<0||value.pilotRemainingSeconds>600||
    (value.overrun&&value.pilotRemainingSeconds!==0))return null;
  return {chargedSeconds:value.chargedSeconds,pilotRemainingSeconds:value.pilotRemainingSeconds,overrun:value.overrun};
 }
 function withinDeadline(){
  if(state!=='active'||closed)return false;
  // Timers may be deferred when a mobile WebView is suspended. Never
  // upload or play late audio, even before the scheduled cutoff runs.
  if(now()>=clientDeadline){void stop('session_limit');return false;}
  return true;
 }
 function onFrame(frame){
  if(!withinDeadline())return;
  if(!(frame instanceof ArrayBuffer)||frame.byteLength!==960){void stop('invalid_audio_frame');return;}
  if(socket?.readyState!==1||socket.bufferedAmount>CLIENT_BUFFER){void stop('connection_slow');return;}
  // Send continuous audio including quiet pauses. The server lease and transport
  // watchdog still bound cost; amplitude is not a reliable indicator of inactivity.
  try{socket.send(frame);}catch{void stop('connection_lost');}
 }
 function message(e){
  if(closed)return;
  try{
   if(e.data instanceof ArrayBuffer){
    if(!withinDeadline())return;
    audio.play(e.data);if(!firstAudio){firstAudio=true;status('first_audio',{ms:now()-activeAt});}return;
   }
   if(typeof e.data!=='string'||e.data.length>8192)throw Error('invalid_message');
   const m=JSON.parse(e.data);
   if(m.type==='ready'){
    if(state!=='connecting'||!Number.isInteger(m.sessionSeconds)||m.sessionSeconds<30||m.sessionSeconds>(cfg.budgetScope==='subscriber'?90:180))throw Error('invalid_ready');
    const maxMs=m.sessionSeconds*1000,remainingMs=m.remainingMs===undefined?maxMs:m.remainingMs;
    if(!Number.isInteger(remainingMs)||remainingMs<1||remainingMs>maxMs)throw Error('invalid_remaining_time');
    cancel(startTimer);state='active';activeAt=now();clientDeadline=activeAt+remainingMs;
    hardTimer=schedule(()=>void stop('session_limit'),remainingMs);
    audio.start();status('ready',{sessionSeconds:m.sessionSeconds,remainingMs});tickRemaining();return;
   }
   if(m.type==='ending'){if(state!=='stopping'){stopReason=serverReason(m.code);state='stopping';clearTimers();closeAudio();stopTimer=schedule(()=>finish(false,stopReason),CLOSE_MS);status('ending',{reason:stopReason});}return;}
   if(m.type==='ended'){if(typeof m.confirmed!=='boolean')throw Error('invalid_close');finish(m.confirmed,serverReason(m.code,'server_end'),confirmedUsage(m.usage));return;}
   if(m.type==='transcript'&&withinDeadline()&&['learner','partner'].includes(m.speaker)&&typeof m.delta==='string'&&m.delta.length<=4096){onTranscript(m.speaker,m.delta);return;}
  }catch(err){void stop(err?.message==='playback_backlog'?'playback_backlog':err?.message==='invalid_playback'?'invalid_playback':'stream_error');}
 }
 async function start(){
  if(state!=='idle')return false;
  if(!cfg||!LEVELS.has(level)){finish(false,'pilot_unavailable');return false;}
  state='preparing';status('preparing');if(state!=='preparing')return false;startTimer=schedule(()=>void stop('startup_timeout'),START_MS);
  try{
   audio=makeAudio({workletUrl,onFrame,onFault:()=>void stop('audio_unavailable'),onPlayback:playing=>{if(state==='active')status(playing?'partner_speaking':'listening');}});
   if(state!=='preparing'){closeAudio();return false;}
   await audio.prepare();if(state!=='preparing')return false;
   authPending=true;const token=await getToken();authPending=false;if(state!=='preparing')return false;
   if(!tokenMatches(token,cfg.issuer))throw Error('pilot_auth_mismatch');
   state='connecting';status('connecting');socket=makeSocket(cfg.endpoint);socket.binaryType='arraybuffer';
   socket.onopen=()=>{if(state!=='connecting'){try{socket.close();}catch{}return;}try{socket.send(JSON.stringify({type:'authenticate',token,level}));}catch{void stop('connection_lost');}};
   socket.onmessage=message;
   socket.onerror=()=>void stop('connection_lost');
   socket.onclose=()=>finish(false,'connection_lost');
   return true;
  }catch(e){if(!closed)finish(false,authPending||e?.message==='pilot_auth_mismatch'?'pilot_auth_mismatch':state==='connecting'?'connection_lost':'audio_unavailable');return false;}
 }
 return Object.freeze({start,stop,ended,get state(){return state;},abandon(){void stop('navigation');}});
}
return{config,tokenMatches,createClient,browserAudio,workletUrl:null};
});
