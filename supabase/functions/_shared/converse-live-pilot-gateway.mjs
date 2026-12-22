// Private staging candidate. No provider is dialed before authenticated,
// allowlisted, paid identity and a fresh database reservation.
import {randomUUID} from 'node:crypto';
import {Buffer} from 'node:buffer';
import {createAttemptTelemetry} from './converse-operations-telemetry.mjs';
import {createPilotLeaseGuard} from './converse-live-pilot-guard.mjs';

export const MODEL='gpt-live-1.2', VOICE='luciernaga';
const RATE=48000, FRAME_MAX=4800, BUFFER_MAX=96000, START_TIMEOUT=12000, INPUT_TIMEOUT=20000;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LEVELS=new Set(['A1','A2','B1','B2','C1','C2']);
const json=(s,obj)=>{if(s.readyState===1)s.send(JSON.stringify(obj));};
const safeEnd=s=>{try{s.terminate();}catch{}};
export function startup(level) {
 return {type:'session.start',session:{
  model:MODEL,store:false,speech_eagerness:'medium',
  instructions:[
   'You are a real, warm Latin American Spanish conversation partner for a learner at CEFR '+level+'. Sound like a relaxed person on a live call, not a tutor reading a script. Speak natural, contemporary Spanish suited to their level. Greet naturally when the learner greets you.',
   'Use a relaxed, expressive cadence. Respond directly and promptly to what they mean; keep substantive replies short and conversational, with at most one natural follow-up question. Do not interview, lecture, translate unasked, or correct every mistake. Recast a meaningful error briefly only when helpful.',
   'Backchannel policy: Listen actively and give frequent, brief, varied audible reactions DURING the learner’s speech when natural: a soft “ajá”, “mmm”, “ahhh”, “sí”, or a warm little laugh. Brief overlap is welcome; keep the sounds soft, short, spontaneous, and never repetitive. A genuine “¡qué bien!” fits a completed thought, not every sentence. Do not save all reactions for the end.',
   'Interruption policy: The learner keeps the floor through listening cues and thinking pauses. Do not take over mid-thought with a question or correction. Answer naturally as soon as they finish. If they start speaking during your substantive reply, yield promptly, listen, and follow their latest meaning. A short acknowledgment from them need not force a new turn. If they say stop or wait, stop speaking immediately.',
   'Delegation policy: Stay within Spanish conversation practice. Do not delegate tasks or use tools.'
  ].join('\n'),
  audio:{format:{type:'audio/pcm',rate:24000},output:{voice:VOICE}}, delegation:{type:'client'}
 }};
}
// Fetch adapter authenticates via Supabase Auth, not a locally decoded JWT.
// All budget calls are service-only; never trust client-supplied identity.
export function createSupabaseAdapter({url,anonKey,serviceKey,fetcher=fetch,budgetScope='pilot',concurrentRollout=false}) {
 if(!['pilot','subscriber'].includes(budgetScope))throw Error('invalid_budget_scope');
 if(concurrentRollout&&budgetScope!=='subscriber')throw Error('invalid_concurrency_scope');
 const version=budgetScope==='subscriber'?(concurrentRollout?'v4':'v3'):'v1';
 const base=new URL(url);if(base.protocol!=='https:'||base.username||base.password||base.pathname!=='/'||base.search||base.hash||!anonKey||!serviceKey)throw Error('invalid_supabase_configuration');
 async function request(path,key,bearer,body) {
  const r=await fetcher(new URL(path,base),{method:body?'POST':'GET',headers:{apikey:key,Authorization:'Bearer '+bearer,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(5000),redirect:'error'});
  if(!r.ok)throw Error('backend_request_failed');
  return r.json();
 }
 const rpc=(name,body)=>request('/rest/v1/rpc/'+name,serviceKey,serviceKey,body);
 return {
  async authenticate(token){const u=await request('/auth/v1/user',anonKey,token);return UUID.test(u?.id??'')?u.id:null;},
  reserve:(user,id)=>rpc('converse_live_reserve_'+version,{p_user:user,p_lease:id}),
  bind:(id,provider)=>rpc('converse_live_bind_'+version,{p_lease:id,p_provider_session:provider}),
  ...(concurrentRollout?{markUnconfirmed:id=>rpc('converse_live_mark_unconfirmed_v4',{p_lease:id})}:{}),
  finalize:(id,provider,seconds)=>rpc('converse_live_finalize_v1',{p_lease:id,p_provider_session:provider,p_usage_seconds:seconds})
 };
}
const parse=(data,max)=>{if(data.length>max)throw Error('message_too_large');return JSON.parse(data.toString());};
const strictKeys=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const tokenOkay=v=>typeof v==='string'&&v.length>=20&&v.length<=8192&&/^[A-Za-z0-9._-]+$/.test(v);
const pcmDecode=v=>{
 if(typeof v!=='string'||v.length>128000||!v.length||!/^([A-Za-z0-9+/]{4})*([A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(v))throw Error('invalid_pcm');
 const bytes=Buffer.from(v,'base64');if(!bytes.length||bytes.length%2||bytes.toString('base64')!==v)throw Error('invalid_pcm');return bytes;
};

// Socket interface follows ws. Injection allows deterministic offline tests.
export function attachPilotClient(client,{enabled=false,db,openProvider,now=Date.now,schedule=setTimeout,cancel=clearTimeout,makeId=randomUUID,onFinished=()=>{},budgetScope='pilot',concurrentRollout=false,monitoring=false,telemetrySink}){
 if(!['pilot','subscriber'].includes(budgetScope))throw Error('invalid_budget_scope');
 const subscriber=budgetScope==='subscriber';
 if(concurrentRollout&&(!subscriber||typeof db?.markUnconfirmed!=='function'))throw Error('invalid_concurrency_adapter');
 let phase='auth',guard,upstream,dead=false,stopped=false,startSent=false,providerStarted=false,closePending=false,finalEvent=false;
 let endCode=null,leaseAttempt=null,reserveWork=null,reservationOutcome='none',finalSettlement=null,uncertaintyMarked=null;
 const telemetry=monitoring&&subscriber?createAttemptTelemetry({now,sink:telemetrySink,concurrentRollout}):null;
 let peakUsage=0,credit=RATE/2,lastCredit=now(),lastInput=now(),startTimer,idleTimer;
 let authTimer=schedule(()=>stop('authentication_timeout'),5000);
 function clearTimers(){for(const t of [authTimer,startTimer,idleTimer])if(t!==undefined)cancel(t);}
 function note(type,extra={}){try{json(client,{type,...extra});}catch{stop('client_send_failed');}}
 function stop(code='stopped'){
  if(stopped)return;endCode=code;stopped=true;clearTimers();note('ending',{code});
  if(guard)guard.stop();else destroy();
 }
 function finishWorker(){
  try{telemetry?.finish({reason:endCode||'unknown',reservationOutcome,confirmed:guard?.state==='closed',settlement:finalSettlement,uncertaintyMarked});}catch{}
  try{onFinished();}catch{}
 }
 function destroy(){
  if(dead)return;clearTimers();dead=true;safeEnd(upstream);safeEnd(client);
  // A v4 worker survives transport loss until its reservation attempt settles
  // and uncertainty is recorded. No guessed usage or refund is ever submitted.
  if(concurrentRollout&&leaseAttempt&&guard?.state!=='closed'){
   void Promise.resolve(reserveWork).catch(()=>{}).then(async()=>{
    if(reservationOutcome==='denied')return;
    const result=await db.markUnconfirmed(leaseAttempt);
    if(result?.ok!==true)throw Error('uncertain_mark_failed');
    uncertaintyMarked=result.recorded===true;
   }).catch(()=>{uncertaintyMarked=false;console.warn('converse_subscriber_uncertain_mark_failed');}).finally(finishWorker);
  }else finishWorker();
 }
 function sendUp(event){if(upstream?.readyState!==1)throw Error('provider_not_open');if(upstream.bufferedAmount>BUFFER_MAX)throw Error('provider_backpressure');json(upstream,event);}
 function closeUp(reason){
  if(!endCode){endCode=reason||'provider_closed';note('ending',{code:endCode});}
  stopped=true;clearTimers();
  if(!startSent){safeEnd(upstream);return;}
  if(!providerStarted){closePending=true;return;}
  try{sendUp({type:'session.close'});}catch{safeEnd(upstream);}
 }
 function watchInput(){if(stopped||dead)return;if(now()-lastInput>=INPUT_TIMEOUT){stop('input_timeout');return;}idleTimer=schedule(watchInput,1000);}
 function pipeAudio(data){
  if(stopped||!guard?.canForwardAudio())return;
  if(data.length===0||data.length>FRAME_MAX||data.length%2){stop('invalid_audio_frame');return;}
  const t=now();credit=Math.min(RATE/2,credit+Math.max(0,t-lastCredit)*RATE/1000);lastCredit=t;
  if(data.length>credit){stop('audio_rate_exceeded');return;}credit-=data.length;lastInput=t;
  try{sendUp({type:'session.input_audio.append',audio:data.toString('base64')});}catch{stop('provider_send_failed');}
 }
 async function connect(msg){
  phase='authenticating';if(!enabled||!strictKeys(msg,['type','token','level'])||msg.type!=='authenticate'||!tokenOkay(msg.token)||!LEVELS.has(msg.level)){stop('pilot_unavailable');return;}
  let user,lease,res;
  try{user=await db.authenticate(msg.token);}catch{}
  if(dead||stopped)return;
  if(!UUID.test(user??'')){stop('authentication_failed');return;}
  lease=makeId();
  if(concurrentRollout){
   leaseAttempt=lease;reservationOutcome='pending';
   reserveWork=Promise.resolve().then(()=>db.reserve(user,lease));
   try{res=await reserveWork;reservationOutcome=res?.allowed===true?'allowed':res?.allowed===false?'denied':'unknown';}
   catch{reservationOutcome='unknown';stop('reservation_unavailable');return;}
  }else{reservationOutcome='pending';try{res=await db.reserve(user,lease);reservationOutcome=res?.allowed===true?'allowed':res?.allowed===false?'denied':'unknown';}catch{reservationOutcome='unknown';stop('reservation_unavailable');return;}}
  // If the client vanished while reserve was executing the reservation remains
  // unconfirmed for manual review; absolutely no downstream call is made.
  if(dead||stopped)return;
  if(res?.allowed!==true){
   const limited=new Set(['live_allowance_reached','pilot_session_unconfirmed','pilot_overrun_review',...(subscriber?['subscriber_rollout_disabled','subscriber_not_enabled','subscriber_session_active','subscriber_capacity_reached']:[])]);
   stop(limited.has(res?.code)?res.code:'pilot_unavailable');return;
  }
  try{
   let settlement=null;
   guard=createPilotLeaseGuard({reservation:res,leaseId:lease,bind:db.bind,budgetScope,
    finalize:async(id,provider,seconds)=>{
     const result=await db.finalize(id,provider,seconds);
     if(result?.ok===true&&result.charged_seconds===Math.ceil(seconds)){
      const chargedSeconds=result.charged_seconds,overrun=chargedSeconds>res.reserved_seconds;
      // This balance is a snapshot at settlement, not authorization to start.
      // Release unused reservation only after provider-confirmed reconciliation.
      settlement=subscriber?(res.founder_unlimited===true?{scope:'subscriber',chargedSeconds,overrun,founderUnlimited:true,userRemainingSeconds:null}:{scope:'subscriber',chargedSeconds,overrun,userRemainingSeconds:overrun?0:Math.max(0,Math.min(3600,res.user_remaining_seconds+res.reserved_seconds-chargedSeconds))}):
        {chargedSeconds,overrun,pilotRemainingSeconds:overrun?0:Math.max(0,Math.min(600,res.pilot_remaining_seconds+res.reserved_seconds-chargedSeconds))};
      finalSettlement=settlement;
     }
     return result;
    },now,schedule,cancel,sendClose:closeUp,abortTransport:destroy,
    onState:state=>{
     if(state==='closed'||state==='unconfirmed'){
      const code=endCode||'provider_closed',confirmed=state==='closed';
      const usage=confirmed&&settlement?{usage:settlement}:{};
      console.info(subscriber?'converse_subscriber_end':'converse_live_end',JSON.stringify(subscriber?{code,confirmed,...(settlement?{chargedSeconds:settlement.chargedSeconds,overrun:settlement.overrun}:{})}:{code,confirmed,...usage}));note('ended',{confirmed,code,...usage});
     }
     if(state==='closing'){stopped=true;clearTimers();}
    }});
  }catch{stop('invalid_reservation');return;}
  if(authTimer!==undefined)cancel(authTimer);phase='starting';
  startTimer=schedule(()=>stop('provider_start_timeout'),START_TIMEOUT);
  try{
   telemetry?.dial();upstream=openProvider({user});
   upstream.on('error',()=>{if(!finalEvent)stop('provider_error');});
   upstream.on('close',()=>{if(!finalEvent)stop('provider_lost');});
   upstream.on('open',()=>{
    if(dead||stopped||now()>=guard.lease.deadline){stop('late_provider_open');safeEnd(upstream);return;}
    try{sendUp(startup(msg.level));startSent=true;}catch{stop('provider_start_failed');}
   });
   upstream.on('message',(data,binary)=>{if(!dead)void handleProvider(data,binary).catch(()=>stop('provider_protocol_error'));});
  }catch{stop('provider_connect_failed');}
 }
 async function handleProvider(data,binary){
  if(binary)throw Error('unexpected_binary');
  const e=parse(data,262144);
  if(!e||typeof e.type!=='string')throw Error('invalid_provider_event');
  if(e.type==='session.started'){
   if(!startSent||providerStarted||typeof e.session?.id!=='string'||e.session.model!==MODEL)throw Error('invalid_provider_start');
   providerStarted=true;
   const ready=guard.providerStarted(e.session.id);
   if(closePending){closePending=false;closeUp();}
   const ok=await ready;
   if(!ok||stopped||dead||!guard.canForwardAudio())return;
   cancel(startTimer);phase='active';lastInput=now();lastCredit=now();
   const remainingMs=Math.min(guard.lease.sessionSeconds*1000,Math.floor(guard.lease.deadline-now()));
   if(remainingMs<=0){stop('deadline');return;}
   telemetry?.ready();note('ready',{sessionSeconds:guard.lease.sessionSeconds,remainingMs});watchInput();return;
  }
  if(e.type==='session.closed'){
   // Only the authenticated upstream can emit this. Identity and cumulative
   // usage must match; no estimate or raw client event can release funds.
   if(!providerStarted||typeof e.usage?.seconds!=='number'||!Number.isFinite(e.usage.seconds)||e.usage.seconds<peakUsage)throw Error('invalid_final_usage');
   if(!endCode){const codes={expired:'provider_expired',content:'provider_content',remote_hangup:'provider_remote_hangup',connection_lost:'provider_connection_lost',close_requested:'provider_closed'};endCode=Object.hasOwn(codes,e.reason)?codes[e.reason]:'provider_closed';note('ending',{code:endCode});}
   stopped=true;clearTimers();finalEvent=true;
   await guard.providerClosed({id:e.session?.id,seconds:e.usage.seconds});return;
  }
  if(e.type==='session.usage.updated'){
   const s=e.usage?.seconds;if(typeof s!=='number'||!Number.isFinite(s)||s<peakUsage||s<0)throw Error('invalid_usage');
   peakUsage=s;if(s>=guard.lease.sessionSeconds)stop('usage_limit');return;
  }
  if(e.type==='error'){stop('provider_error');return;}
  if(stopped||phase!=='active'||!guard.canForwardAudio())return;
  if(client.readyState!==1||client.bufferedAmount>BUFFER_MAX){stop('client_backpressure');return;}
  if(e.type==='session.output_audio.delta'){client.send(pcmDecode(e.delta),{binary:true});}
  else if(['session.input_transcript.delta','session.output_transcript.delta'].includes(e.type)&&typeof e.delta==='string'&&e.delta.length<=4096)note('transcript',{speaker:e.type.includes('input_')?'learner':'partner',delta:e.delta});
  // No raw provider metadata, delegation, IDs, or credentials are forwarded.
 }
 client.on('message',(data,binary)=>{
  try{
   if(dead||stopped)return;
   if(phase==='auth'){if(binary)throw Error('auth_required');void connect(parse(data,10000)).catch(()=>stop('startup_failed'));return;}
   if(binary){if(phase!=='active')throw Error('not_ready');pipeAudio(data);return;}
   const m=parse(data,1024);if(strictKeys(m,['type'])&&m.type==='stop'){stop();return;}
   throw Error('unsupported_client_command');
  }catch{stop('invalid_client_message');}
 });
 client.on('error',()=>stop('client_error'));client.on('close',()=>stop('client_disconnected'));
 if(!enabled)stop('pilot_unavailable');
 return {stop,get state(){return guard?.state??phase;}};
}
