// One bounded, identifier-free operational event per completed gateway attempt.
// No microphone data, transcript, request metadata, tokens or exception text.
export const EVENT_NAME='converse_ops_attempt_v1';
export const EXPECTED_DENIALS=Object.freeze(['subscriber_rollout_disabled','subscriber_not_enabled','subscriber_capacity_reached','subscriber_session_active','live_allowance_reached','pilot_session_unconfirmed','pilot_overrun_review','authentication_failed','pilot_unavailable','invalid_client_message']);
export const NORMAL_ENDS=Object.freeze(['stopped','deadline','usage_limit','edge_runtime_limit','provider_expired','provider_closed','provider_content']);
const reasons=new Set([...EXPECTED_DENIALS,...NORMAL_ENDS,
 'authentication_timeout','reservation_unavailable','invalid_reservation','provider_start_timeout',
 'provider_lost','provider_error','provider_protocol_error','provider_send_failed','provider_connect_failed',
 'provider_start_failed','provider_remote_hangup','provider_connection_lost','client_backpressure',
 'audio_rate_exceeded','invalid_audio_frame','input_timeout','bind_rejected','bind_unavailable',
 'lease_not_active','invalid_provider_session','provider_session_conflict','late_provider_open',
 'client_disconnected','client_error','client_send_failed','startup_failed','unknown']);
export const allowedReason=reason=>reasons.has(reason)?reason:'unknown';
const elapsed=(a,b)=>Math.max(0,Math.min(180000,Math.round(b-a)||0));
export function createAttemptTelemetry({now=Date.now,sink=event=>console.info(EVENT_NAME,JSON.stringify(event)),concurrentRollout=false}={}){
 const created=now();let dialAt=null,readyAt=null,finished=false;
 return {
  dial(){if(dialAt===null)dialAt=now();},
  ready(){if(readyAt===null&&dialAt!==null)readyAt=now();},
  finish({reason,reservationOutcome,confirmed,settlement,uncertaintyMarked=null}={}){
   if(finished)return;finished=true;
   // A confirmed closure is distinct from a normal conversation: startup or
   // audio may still have failed. Unconfirmed includes ambiguous reservations.
   const billConfirmed=confirmed===true&&Number.isSafeInteger(settlement?.chargedSeconds)&&settlement.chargedSeconds>=0&&settlement.chargedSeconds<=86400&&typeof settlement.overrun==='boolean';
   const outcome=billConfirmed?'confirmed':['allowed','pending','unknown'].includes(reservationOutcome)?'unconfirmed':reservationOutcome==='denied'||EXPECTED_DENIALS.includes(reason)?'denied':'failed';
   const t=now();
   const event={schema_version:1,at_utc:new Date(t).toISOString(),route:concurrentRollout?'subscriber_v4':'subscriber_v3',
    outcome,reason:allowedReason(reason),dialed:dialAt!==null,ready:readyAt!==null,
    duration_ms:elapsed(created,t),ready_latency_ms:readyAt===null?null:elapsed(created,readyAt),
    provider_startup_ms:readyAt===null?null:elapsed(dialAt,readyAt),
    charged_seconds:billConfirmed?settlement.chargedSeconds:null,overrun:billConfirmed?settlement.overrun:null,
    uncertainty_marked:outcome==='unconfirmed'&&typeof uncertaintyMarked==='boolean'?uncertaintyMarked:null};
   try{sink(event);}catch{/* Monitoring is observational, never a billing or audio dependency. */}
  }
 };
}
