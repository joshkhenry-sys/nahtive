import test from 'node:test';
import assert from 'node:assert/strict';
import {createAttemptTelemetry} from '../supabase/functions/_shared/converse-operations-telemetry.mjs';
import {buildReport} from '../scripts/operations/converse-report.mjs';
const now=Date.parse('2026-12-22T12:00:00Z');
const snapshot=(overrides={})=>({schema_version:5,as_of_utc:new Date(now).toISOString(),month_utc:'2026-12-01',subscriber_enabled:false,max_parallel_sessions:1,subscriber_monthly_user_seconds:3600,shared_monthly_seconds:600,founder_monthly_seconds:600,
 enabled_paid_subscribers:0,confirmed_seconds:0,reserved_seconds:0,subscriber_confirmed_seconds:0,subscriber_reserved_seconds:0,shared_remaining_seconds:600,founder_remaining_seconds:600,pending_total:0,fresh_starting:0,fresh_bound:0,uncertain_pending:0,prior_month_pending:0,legacy_pending:0,overruns_all_time:0,overrun_seconds_month:0,sessions_month:0,confirmed_sessions_month:0,oldest_pending_seconds:0,...overrides});
function event(options={}){
 const result=[];let clock=now-15000;
 const t=createAttemptTelemetry({now:()=>clock,sink:e=>result.push(e),concurrentRollout:true});
 if(options.dial!==false){clock+=100;t.dial();}
 if(options.ready!==false){clock+=options.latency??1000;t.ready();}
 clock=now-1000;
 t.finish({reason:'stopped',reservationOutcome:'allowed',confirmed:true,settlement:{chargedSeconds:9,overrun:false,token:'private',provider:'private'},...options.finish});
 t.finish({reason:'ignored'});
 return result[0];
}
test('terminal telemetry is bounded, one-shot, and excludes sensitive data',()=>{
 const e=event();assert.equal(e.outcome,'confirmed');assert.equal(e.ready_latency_ms,1100);assert.equal(e.provider_startup_ms,1000);assert.equal(e.charged_seconds,9);
 assert(!JSON.stringify(e).includes('private'));assert.equal(e.route,'subscriber_v4');
 const unknown=event({finish:{reason:'secret raw exception',confirmed:false,reservationOutcome:'unknown'}});assert.equal(unknown.reason,'unknown');assert.equal(unknown.charged_seconds,null);assert.equal(unknown.outcome,'unconfirmed');
 const denied=event({dial:false,ready:false,finish:{reason:'subscriber_capacity_reached',reservationOutcome:'denied',confirmed:false}});assert.equal(denied.outcome,'denied');assert.equal(denied.dialed,false);
 const t=createAttemptTelemetry({now:()=>now,sink:()=>{throw Error('logging unavailable')}});assert.doesNotThrow(()=>t.finish({reason:'stopped'}));
});
test('cost only from explicit rate and separates confirmed, reserved, and committed time',()=>{
 const s=snapshot({confirmed_seconds:450,reserved_seconds:105,subscriber_confirmed_seconds:100,subscriber_reserved_seconds:105,shared_remaining_seconds:45,founder_remaining_seconds:45,pending_total:1,fresh_bound:1,sessions_month:3,confirmed_sessions_month:2,oldest_pending_seconds:5});
 assert.equal(buildReport(s,{now}).estimated_audio_cost,null);
 const r=buildReport(s,{now,rateMicrousdPerMinute:50000});assert.equal(r.estimated_audio_cost.confirmed,375000);assert.equal(r.estimated_audio_cost.reserved,87500);assert.equal(r.estimated_audio_cost.committed,462500);
 assert.equal(r.health,'attention');assert(r.alerts.some(a=>a.code==='shared_allowance_80_percent'));assert.equal(r.release_decision,'manual_review_required');
});
test('critical alerts for uncertainty, overrun, capacity violation, exhausted or stale data',()=>{
 const cases=[
  [snapshot({pending_total:1,uncertain_pending:1,prior_month_pending:1,oldest_pending_seconds:99999}),'prior_month_pending'],
  [snapshot({overruns_all_time:1}),'provider_overrun_review'],
  [snapshot({pending_total:2,fresh_bound:2,legacy_pending:1}),'capacity_invariant'],
  [snapshot({confirmed_seconds:601,founder_remaining_seconds:0,shared_remaining_seconds:0}),'shared_budget_exceeded'],
  [snapshot({as_of_utc:new Date(now-301000).toISOString()}),'snapshot_stale']
 ];
 for(const [s,code] of cases){const r=buildReport(s,{now});assert.equal(r.health,'blocked');assert(r.alerts.some(a=>a.code===code));}
 const r=buildReport(snapshot({confirmed_seconds:587,founder_remaining_seconds:13,shared_remaining_seconds:13}),{now});assert.equal(r.health,'attention');assert(r.alerts.some(a=>a.code==='shared_allowance_insufficient'));
});
test('log sample separates expected refusals and analyzed startup failures, with latency and window filtering',()=>{
 const slow=Array.from({length:10},()=>event({latency:6000}));
 const failed=Array.from({length:3},()=>event({ready:false,finish:{confirmed:false,reservationOutcome:'allowed',reason:'provider_start_timeout',uncertaintyMarked:false}}));
 const denied=event({dial:false,ready:false,finish:{reason:'subscriber_session_active',reservationOutcome:'denied',confirmed:false}});
 const outside={...event(),at_utc:new Date(now-21600001).toISOString()};
 const r=buildReport(snapshot(),{now,events:[...slow,...failed,denied,outside]});
 assert.equal(r.gateway.observed_attempts,14);assert.equal(r.gateway.provider_dial_attempts,13);assert.equal(r.gateway.startup_failure_count,3);assert.equal(r.gateway.expected_denials,1);assert.equal(r.gateway.ready_latency_p95_ms,6100);
 assert(r.alerts.some(a=>a.code==='startup_failure_rate'));assert(r.alerts.some(a=>a.code==='gateway_ready_latency'));assert(r.alerts.some(a=>a.code==='uncertainty_mark_not_recorded'));
 const low=buildReport(snapshot(),{now,events:[failed[0]]});assert(!low.alerts.some(a=>a.code==='startup_failure_rate'));assert.equal(low.gateway.ready_latency_p95_ms,null);
});
test('rejects inconsistent metadata, arbitrary extra log fields, and invalid estimates',()=>{
 for(const s of [snapshot({shared_remaining_seconds:599}),snapshot({pending_total:1}),snapshot({month_utc:'2026-11-01'}),snapshot({subscriber_confirmed_seconds:1})])assert.throws(()=>buildReport(s,{now}),/invalid_operations_input/);
 assert.throws(()=>buildReport(snapshot(),{now,events:[{...event(),token:'never'}]}),/invalid_operations_input/);
 assert.throws(()=>buildReport(snapshot(),{now,events:[{...event(),outcome:'unconfirmed'}]}),/invalid_operations_input/);
 assert.throws(()=>buildReport(snapshot(),{now,rateMicrousdPerMinute:-1}),/invalid_operations_input/);
});

test('aggregate abnormal-use signals flag repeated bad commands and duplicate starts, without account attribution',()=>{
 const denied=reason=>event({dial:false,ready:false,finish:{reason,reservationOutcome:'denied',confirmed:false}});
 const events=[...Array.from({length:5},()=>denied('invalid_client_message')),...Array.from({length:5},()=>denied('subscriber_session_active')),...Array.from({length:10},()=>denied('subscriber_capacity_reached')),...Array.from({length:10},()=>denied('authentication_failed'))];
 const r=buildReport(snapshot(),{now,events});for(const code of ['repeated_invalid_audio_or_commands','repeated_account_session_denials','repeated_capacity_denials','repeated_authentication_failures'])assert(r.alerts.some(a=>a.code===code));
 assert.equal(r.health,'attention');assert.equal(r.gateway.provider_dial_attempts,0);
});
test('6.9 aggregate threshold is advisory, while genuine accounting anomalies remain critical',()=>{
 const s=snapshot({shared_cap_enforced:false,shared_warning_seconds:600,shared_remaining_seconds:null,confirmed_seconds:800,founder_remaining_seconds:0,include_founder:true,subscriber_enabled:true,enabled_paid_subscribers:2});
 const r=buildReport(s,{now,rateMicrousdPerMinute:10000});
 assert.equal(r.health,'attention');
 assert(r.alerts.some(a=>a.code==='shared_monitoring_threshold_reached'));
 assert(!r.alerts.some(a=>a.severity==='critical'));
 assert.equal(r.estimated_audio_cost.shared_limit,null);
 assert.equal(r.estimated_audio_cost.monitoring_threshold,100000);
 assert.equal(r.rollout.founder_personal_cap,'unlimited_personal');
 assert.equal(buildReport({...s,overruns_all_time:1},{now}).health,'blocked');
 assert.throws(()=>buildReport({...s,shared_remaining_seconds:0},{now}));
});
