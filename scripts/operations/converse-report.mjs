// Offline operator report. Consumes a trusted database snapshot and optional
// normalized Edge log export. No network, credentials, API calls or mutations.
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {EXPECTED_DENIALS,NORMAL_ENDS,allowedReason} from '../../supabase/functions/_shared/converse-operations-telemetry.mjs';

const integer=(n,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const nullableInt=(n,max)=>n===null||integer(n,0,max);
const fail=()=>{throw Error('invalid_operations_input');};
const countKeys=['confirmed_seconds','reserved_seconds','subscriber_confirmed_seconds','subscriber_reserved_seconds','founder_remaining_seconds','pending_total','fresh_starting','fresh_bound','uncertain_pending','prior_month_pending','legacy_pending','overruns_all_time','overrun_seconds_month','sessions_month','confirmed_sessions_month','oldest_pending_seconds','enabled_paid_subscribers'];
const time=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(value)&&/(Z|[+-]\d{2}:\d{2})$/.test(value)&&Number.isFinite(Date.parse(value))?Date.parse(value):NaN;
function validateSnapshot(s,now){
 if(!s||('shared_cap_enforced' in s&&typeof s.shared_cap_enforced!=='boolean')||('shared_warning_seconds' in s&&s.shared_warning_seconds!==s.shared_monthly_seconds)||('include_founder' in s&&typeof s.include_founder!=='boolean')||('all_active_subscribers' in s&&typeof s.all_active_subscribers!=='boolean')||('eligible_founders' in s&&!integer(s.eligible_founders))||s.schema_version!==5||typeof s.subscriber_enabled!=='boolean'||!integer(s.max_parallel_sessions,1,5)||
    !integer(s.subscriber_monthly_user_seconds,600,3600)||!integer(s.shared_monthly_seconds,600,180000)||s.founder_monthly_seconds!==600||
    !countKeys.every(k=>integer(s[k]))||!Number.isFinite(time(s.as_of_utc))||!Number.isFinite(now))fail();
 if(time(s.as_of_utc)>now+60000||s.month_utc!==new Date(time(s.as_of_utc)).toISOString().slice(0,7)+'-01')fail();
 const committed=s.confirmed_seconds+s.reserved_seconds;
 if(!integer(committed)||s.shared_remaining_seconds!==(s.shared_cap_enforced===false?null:Math.max(0,s.shared_monthly_seconds-committed))||s.founder_remaining_seconds!==Math.max(0,600-committed)||
   s.subscriber_confirmed_seconds>s.confirmed_seconds||s.subscriber_reserved_seconds>s.reserved_seconds||
   s.pending_total!==s.fresh_starting+s.fresh_bound+s.uncertain_pending||s.prior_month_pending>s.pending_total||
   s.legacy_pending>s.pending_total||s.confirmed_sessions_month>s.sessions_month||s.overrun_seconds_month>s.confirmed_seconds||
   (!s.pending_total&&s.oldest_pending_seconds!==0))fail();
 return committed;
}
const eventKeys=['schema_version','at_utc','route','outcome','reason','dialed','ready','duration_ms','ready_latency_ms','provider_startup_ms','charged_seconds','overrun','uncertainty_marked'];
function validEvent(e){
 if(!e||Object.keys(e).length!==eventKeys.length||!eventKeys.every(k=>Object.hasOwn(e,k))||e.schema_version!==1||!Number.isFinite(time(e.at_utc))||
   !['subscriber_v3','subscriber_v4'].includes(e.route)||!['confirmed','unconfirmed','denied','failed'].includes(e.outcome)||
   allowedReason(e.reason)!==e.reason||typeof e.dialed!=='boolean'||typeof e.ready!=='boolean'||!integer(e.duration_ms,0,180000)||
   !nullableInt(e.ready_latency_ms,180000)||!nullableInt(e.provider_startup_ms,180000)||!nullableInt(e.charged_seconds,86400)||
   !(e.overrun===null||typeof e.overrun==='boolean')||!(e.uncertainty_marked===null||typeof e.uncertainty_marked==='boolean'))return false;
 if(e.ready?(!e.dialed||e.ready_latency_ms===null||e.provider_startup_ms===null||e.provider_startup_ms>e.ready_latency_ms||e.ready_latency_ms>e.duration_ms):(e.ready_latency_ms!==null||e.provider_startup_ms!==null))return false;
 if(e.outcome==='confirmed'?(!e.dialed||e.charged_seconds===null||e.overrun===null):(e.charged_seconds!==null||e.overrun!==null))return false;
 if(e.outcome!=='unconfirmed'&&e.uncertainty_marked!==null)return false;
 if(e.outcome==='denied'&&e.dialed)return false;
 return true;
}
const percentile=(a,p)=>a.length?[...a].sort((x,y)=>x-y)[Math.ceil(p*a.length)-1]:null;
const ratio=(a,b)=>b?Math.round(a/b*1000)/1000:null;
export function buildReport(snapshot,{events=null,rateMicrousdPerMinute=null,now=Date.now()}={}){
 const s=snapshot,committed=validateSnapshot(s,now),asOf=time(s.as_of_utc),alerts=[], capped=s.shared_cap_enforced!==false;
 const alert=(severity,code)=>alerts.push({severity,code});
 if(rateMicrousdPerMinute!==null&&!integer(rateMicrousdPerMinute,1,10000000))fail();
 // Rate is explicitly supplied by the operator, not an assumed/current vendor
 // price. Integer arithmetic avoids rounding down the estimated commitment.
 const estimate=seconds=>rateMicrousdPerMinute===null?null:Number((BigInt(seconds)*BigInt(rateMicrousdPerMinute)+59n)/60n);
 if([committed,s.shared_monthly_seconds].some(n=>estimate(n)!==null&&!Number.isSafeInteger(estimate(n))))fail();
 if(now-asOf>300000)alert('critical','snapshot_stale');
 if(s.uncertain_pending)alert('critical','unconfirmed_reservation');
 if(s.prior_month_pending)alert('critical','prior_month_pending');
 if(s.overruns_all_time)alert('critical','provider_overrun_review');
 if(capped&&committed>s.shared_monthly_seconds)alert('critical','shared_budget_exceeded');
 if(s.pending_total>s.max_parallel_sessions||(s.legacy_pending&&s.pending_total>1))alert('critical','capacity_invariant');
 if(capped){
  if(s.shared_remaining_seconds<45)alert('warning','shared_allowance_insufficient');
  else if(committed/s.shared_monthly_seconds>=0.8)alert('warning','shared_allowance_80_percent');
 }else if(committed>=s.shared_monthly_seconds)alert('warning','shared_monitoring_threshold_reached');
 else if(committed/s.shared_monthly_seconds>=0.8)alert('warning','shared_monitoring_threshold_80_percent');
 if(s.founder_remaining_seconds<45&&!s.include_founder)alert('info','founder_allowance_insufficient');
 if(s.subscriber_enabled&&s.enabled_paid_subscribers===0)alert('warning','enabled_without_paid_cohort');
 if(s.pending_total>=s.max_parallel_sessions)alert('info','capacity_full');
 if(!s.subscriber_enabled)alert('info','subscriber_rollout_disabled');
 let logs=null;
 if(events===null)alert('info','no_gateway_log_sample');
 else{
  if(!Array.isArray(events)||events.length>100000||!events.every(validEvent))fail();
  // Fixed six-hour lookback ending at the DB snapshot. No counting logs
  // after it, no extrapolating from a partial export, no account attribution.
  const window=events.filter(e=>time(e.at_utc)>asOf-21600000&&time(e.at_utc)<=asOf);
  const dialed=window.filter(e=>e.dialed),ready=dialed.filter(e=>e.ready);
  const startupFailures=dialed.length-ready.length;
  const unconfirmed=window.filter(e=>e.outcome==='unconfirmed');
  const failed=window.filter(e=>e.outcome==='failed'||e.outcome==='unconfirmed'||(e.outcome==='confirmed'&&(!e.ready||!NORMAL_ENDS.includes(e.reason))));
  const p95=percentile(ready.map(e=>e.ready_latency_ms),.95);
  const byReason={};for(const e of window)byReason[e.reason]=(byReason[e.reason]||0)+1;
  logs={window_hours:6,observed_attempts:window.length,provider_dial_attempts:dialed.length,ready_attempts:ready.length,
   startup_failure_count:startupFailures,startup_failure_fraction:ratio(startupFailures,dialed.length),expected_denials:window.filter(e=>e.outcome==='denied'&&EXPECTED_DENIALS.includes(e.reason)).length,
   observed_failed_or_interrupted_attempts:failed.length,unconfirmed_attempts:unconfirmed.length,
   confirmed_attempts:window.filter(e=>e.outcome==='confirmed').length,
   ready_latency_p50_ms:percentile(ready.map(e=>e.ready_latency_ms),.5),ready_latency_p95_ms:p95,
   provider_startup_p95_ms:percentile(ready.map(e=>e.provider_startup_ms),.95),reasons:byReason,
   coverage:'operator-supplied sample; may omit attempts, duplicates or worker crashes'};
  if(window.length===0)alert('info','no_gateway_attempts_observed');
  if(dialed.length>=10&&startupFailures/dialed.length>=.2)alert('warning','startup_failure_rate');
  if(ready.length>=10&&p95>=5000)alert('warning','gateway_ready_latency');
  if(unconfirmed.length)alert('warning','historical_unconfirmed_attempts');
  if(window.some(e=>e.overrun))alert('critical','observed_provider_overrun');
  if(window.some(e=>e.uncertainty_marked===false))alert('warning','uncertainty_mark_not_recorded');
  // Aggregate signals, NOT proof of abuse by a specific user. No account
  // identifiers are collected or reconstructed from these logs.
  const malformed=(byReason.invalid_client_message||0)+(byReason.invalid_audio_frame||0)+(byReason.audio_rate_exceeded||0);
  if(malformed>=5)alert('warning','repeated_invalid_audio_or_commands');
  if((byReason.authentication_failed||0)>=10)alert('warning','repeated_authentication_failures');
  if((byReason.subscriber_capacity_reached||0)>=10)alert('warning','repeated_capacity_denials');
  if((byReason.subscriber_session_active||0)>=5)alert('warning','repeated_account_session_denials');
 }
 const health=alerts.some(a=>a.severity==='critical')?'blocked':alerts.some(a=>a.severity==='warning')?'attention':'no_detected_blockers';
 return {as_of_utc:s.as_of_utc,month_utc:s.month_utc,health,release_decision:'manual_review_required',
  rollout:{subscriber_db_enabled:s.subscriber_enabled,enabled_paid_subscribers:s.enabled_paid_subscribers,max_parallel_sessions:s.max_parallel_sessions,all_active_subscribers:s.all_active_subscribers??false,include_founder:s.include_founder??false,eligible_founders:s.eligible_founders??0,founder_personal_cap:s.include_founder?(capped?'unlimited_with_shared_ceiling':'unlimited_personal'):'legacy_pilot'},
  usage:{confirmed_seconds:s.confirmed_seconds,reserved_seconds:s.reserved_seconds,committed_seconds:committed,shared_monthly_seconds:s.shared_monthly_seconds,shared_cap_enforced:capped,shared_warning_seconds:s.shared_monthly_seconds,subscriber_monthly_user_seconds:s.subscriber_monthly_user_seconds,shared_remaining_seconds:s.shared_remaining_seconds,founder_remaining_seconds:s.founder_remaining_seconds,
   subscriber_confirmed_seconds:s.subscriber_confirmed_seconds,subscriber_reserved_seconds:s.subscriber_reserved_seconds,
   pending_total:s.pending_total,fresh_starting:s.fresh_starting,fresh_bound:s.fresh_bound,uncertain_pending:s.uncertain_pending,prior_month_pending:s.prior_month_pending,legacy_pending:s.legacy_pending,
   sessions_month:s.sessions_month,confirmed_sessions_month:s.confirmed_sessions_month,oldest_pending_seconds:s.oldest_pending_seconds,overruns_all_time:s.overruns_all_time,overrun_seconds_month:s.overrun_seconds_month},
  estimated_audio_cost:rateMicrousdPerMinute===null?null:{unit:'USD millionths',operator_rate_per_minute:rateMicrousdPerMinute,confirmed:estimate(s.confirmed_seconds),reserved:estimate(s.reserved_seconds),committed:estimate(committed),shared_limit:capped?estimate(s.shared_monthly_seconds):null,monitoring_threshold:estimate(s.shared_monthly_seconds),note:'Estimate only; excludes other AI, infrastructure, taxes, fees and any provider invoice discrepancy.'},
  gateway:logs,alerts};
}
async function main(){
 const args=process.argv.slice(2),opts={};for(let i=0;i<args.length;i+=2){const k=args[i],v=args[i+1];if(!['--snapshot','--events','--rate-microusd-per-minute'].includes(k)||!v||Object.hasOwn(opts,k))fail();opts[k]=v;}
 if(!opts['--snapshot'])fail();
 const s=JSON.parse(await readFile(opts['--snapshot'],'utf8'));
 const events=opts['--events']?JSON.parse(await readFile(opts['--events'],'utf8')):null;
 const rate=opts['--rate-microusd-per-minute']??null;if(rate!==null&&!/^\d+$/.test(rate))fail();
 const report=buildReport(s,{events,rateMicrousdPerMinute:rate===null?null:Number(rate)});
 console.log(JSON.stringify(report,null,2));
 process.exitCode=report.health==='blocked'?2:report.health==='attention'?1:0;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error('Invalid or unavailable operations input. Supply a trusted v5 snapshot JSON and optional normalized event JSON array.');process.exitCode=3;});
