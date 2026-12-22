// Server-only gateway core. No provider or client connection is opened here.
// Adapter must use a trusted authenticated user, a fresh service-only reserve
// RPC response, and the SERVER-OWNED primary provider socket. Never forward
// browser JSON as provider events, or expose the provider ID/API key to clients.
const validUUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const boundedInt=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
export function validatePilotLease(q,leaseId,now=Date.now(),budgetScope='pilot'){
 if(!['pilot','subscriber'].includes(budgetScope))throw Error('invalid_budget_scope');
 const subscriber=budgetScope==='subscriber';
 const founderUnlimited=!!q&&subscriber&&q.founder_unlimited===true;
 const correctUser=founderUnlimited?q.user_remaining_seconds===null:!!q&&boundedInt(q.user_remaining_seconds,0,3600)&&(!Object.hasOwn(q,'founder_unlimited')||q.founder_unlimited===false);
 const correctShared=!!q&&(q.shared_cap_enforced===false?q.shared_remaining_seconds===null:
   (!Object.hasOwn(q,'shared_cap_enforced')||q.shared_cap_enforced===true)&&boundedInt(q.shared_remaining_seconds,0,180000)&&q.shared_remaining_seconds+q.reserved_seconds<=180000);
 const correctScope=!!q&&(subscriber?q.budget_scope==='subscriber'&&correctShared&&(founderUnlimited||q.user_remaining_seconds+q.reserved_seconds<=3600)&&!Object.hasOwn(q,'pilot_remaining_seconds'):
   q.budget_scope===undefined&&boundedInt(q.pilot_remaining_seconds,0,600)&&!Object.hasOwn(q,'shared_remaining_seconds')&&!Object.hasOwn(q,'shared_cap_enforced')&&!Object.hasOwn(q,'founder_unlimited'));
 if(!q||q.allowed!==true||typeof leaseId!=='string'||!validUUID.test(leaseId)||q.lease_id!==leaseId||
    !boundedInt(q.session_seconds,30,subscriber?90:180)||q.reserved_seconds!==q.session_seconds+15||
    !correctUser||!correctScope||
    typeof q.stop_at!=='string')throw Error('pilot_lease_invalid');
 const deadline=Date.parse(q.stop_at);
 if(!Number.isFinite(deadline)||deadline<=now||deadline>now+q.session_seconds*1000+1000)throw Error('pilot_lease_expired');
 return Object.freeze({id:leaseId,deadline,sessionSeconds:q.session_seconds,reservedSeconds:q.reserved_seconds});
}
export function createPilotLeaseGuard({reservation,leaseId,bind,finalize,sendClose,abortTransport,
 now=Date.now,schedule=setTimeout,cancel=clearTimeout,onState=()=>{},budgetScope='pilot'}){
 for(const fn of [bind,finalize,sendClose,abortTransport,now,schedule,cancel,onState])if(typeof fn!=='function')throw Error('pilot_adapter_invalid');
 const lease=validatePilotLease(reservation,leaseId,now(),budgetScope);
 let state='reserved',providerId=null,binding=null,finalizing=null,finalUsage=null,deadlineTimer=null,graceTimer=null,abortSent=false,closeSent=false;
 const emit=next=>{state=next;try{onState(next);}catch{}};
 const clear=()=>{if(deadlineTimer!==null)cancel(deadlineTimer);if(graceTimer!==null)cancel(graceTimer);deadlineTimer=graceTimer=null;};
 const abort=()=>{if(abortSent)return;abortSent=true;try{Promise.resolve(abortTransport()).catch(()=>{});}catch{}};
 function close(reason='deadline'){
  if(state==='closed'||state==='unconfirmed'||state==='closing')return;
  emit('closing');if(deadlineTimer!==null)cancel(deadlineTimer);
  graceTimer=schedule(()=>{if(state==='closing'){emit('unconfirmed');clear();abort();}},5000);
  if(!closeSent){closeSent=true;try{Promise.resolve(sendClose(reason)).catch(()=>{});}catch{/* keep independent grace deadline */}}
 }
 deadlineTimer=schedule(()=>close('deadline'),Math.max(0,lease.deadline-now()));
 function canForwardAudio(){
  // This check is also required on every frame, even if timer execution is delayed.
  if(now()>=lease.deadline){close('deadline');return false;}
  return state==='active';
 }
 async function providerStarted(id){
  if(typeof id!=='string'||!id.trim()||id.length>256){close('invalid_provider_session');return false;}
  if(providerId!==null&&providerId!==id){close('provider_session_conflict');return false;}
  if(binding){await binding;return canForwardAudio();}
  providerId=id;
  // Even after the deadline bind a late start for reconciliation, but never
  // permit its audio frames. The transport adapter must abort late sockets.
  if(state==='reserved')emit('binding');
  binding=(async()=>{
   try{
    const result=await bind(lease.id,id);
    if(result?.ok!==true||Date.parse(result.stop_at)!==lease.deadline){close('bind_rejected');return false;}
    if(result.may_stream!==true||now()>=lease.deadline||state!=='binding'){close('lease_not_active');return false;}
    emit('active');return true;
   }catch{close('bind_unavailable');return false;}
  })();
  return binding;
 }
 async function providerClosed({id,seconds}={}){
  // This method is exclusively called from a genuine provider session.closed
  // event parsed on the gateway's primary provider socket, never from client input.
  if(!providerId||id!==providerId||typeof seconds!=='number'||!Number.isFinite(seconds)||seconds<0||seconds>86400){
   close('invalid_final_usage');return false;
  }
  if(finalizing)return seconds===finalUsage?finalizing:false;
  finalUsage=seconds;
  // Provider already confirmed closure. Stop forwarding, but do not send a
  // redundant close command over its closed session. Bound cleanup independently.
  if(state!=='closing'&&state!=='unconfirmed'){
   emit('closing');if(deadlineTimer!==null)cancel(deadlineTimer);
   graceTimer=schedule(()=>{if(state==='closing'){emit('unconfirmed');clear();abort();}},5000);
  }
  finalizing=(async()=>{
   try{
    await binding; // If binding failed, the service-only finalize RPC fails closed.
    const result=await finalize(lease.id,id,seconds);
    if(result?.ok!==true||result.charged_seconds!==Math.ceil(seconds))throw Error('finalization_rejected');
    emit('closed');clear();abort();return true;
   }catch{emit('unconfirmed');clear();abort();return false;}
  })();
  return finalizing;
 }
 function transportLost(){
  if(state==='closed')return;
  // Losing either transport is never a reason to return reserved seconds.
  close('transport_lost');
 }
 return Object.freeze({lease,canForwardAudio,providerStarted,providerClosed,transportLost,
  stop:()=>close('client_stop'),get state(){return state;}});
}
