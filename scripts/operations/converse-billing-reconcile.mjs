// Offline reconciliation of *normalized matched-session evidence*.
// It cannot verify the provider invoice or session mapping itself. Never
// accepts raw provider IDs, account IDs, recordings, credentials, or invoices.
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const integer=(x,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const safeMonth=x=>typeof x==='string'&&/^\d{4}-(0[1-9]|1[0-2])-01$/.test(x);
const fail=()=>{throw Error('invalid_reconciliation_evidence');};
const exact=(o,keys)=>o&&typeof o==='object'&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
export function reconcileBilling(e){
 if(!exact(e,['month_utc','ledger','provider','approved_audio_budget_microusd','session_set_verified_by_owner'])||!safeMonth(e.month_utc)||
    !exact(e.ledger,['confirmed_sessions','charged_seconds','pending_sessions','overrun_count'])||
    !exact(e.provider,['billing_unit','matched_sessions','usage_seconds','actual_audio_charge_microusd','invoice_final'])||
    typeof e.session_set_verified_by_owner!=='boolean'||typeof e.provider.invoice_final!=='boolean'||
    !integer(e.approved_audio_budget_microusd,1)||!Object.values(e.ledger).every(x=>integer(x))||
    !integer(e.provider.matched_sessions)||!integer(e.provider.actual_audio_charge_microusd)||
    !['seconds','other'].includes(e.provider.billing_unit))fail();
 const l=e.ledger,p=e.provider,issues=[];
 if(l.charged_seconds>l.confirmed_sessions*86400||!integer(l.confirmed_sessions*86400)||l.overrun_count>l.confirmed_sessions)fail();
 if(p.billing_unit==='seconds'?(typeof p.usage_seconds!=='number'||!Number.isFinite(p.usage_seconds)||p.usage_seconds<0||p.usage_seconds>p.matched_sessions*86400):p.usage_seconds!==null)fail();
 if(l.pending_sessions)issues.push('pending_lease_evidence');
 if(l.overrun_count)issues.push('recorded_overrun');
 if(!e.session_set_verified_by_owner)issues.push('session_set_not_verified');
 if(!p.invoice_final)issues.push('invoice_not_final');
 if(p.matched_sessions!==l.confirmed_sessions)issues.push('session_count_mismatch');
 if(p.billing_unit!=='seconds')issues.push('noncomparable_billing_unit');
 let rounding=null;
 if(p.billing_unit==='seconds'){
  // Ledger ceil() each session, provider aggregate may be fractional. Only
  // a necessary aggregate range, not proof of item-by-item equality.
  const lower=Math.ceil(p.usage_seconds),upper=lower+Math.max(0,p.matched_sessions-1);
  if(!integer(upper))fail();
  rounding={minimum_seconds:lower,maximum_seconds:upper,ledger_seconds:l.charged_seconds};
  if(l.charged_seconds<lower||l.charged_seconds>upper)issues.push('outside_rounding_range');
 }
 if(p.actual_audio_charge_microusd>e.approved_audio_budget_microusd)issues.push('audio_budget_exceeded');
 return {month_utc:e.month_utc,status:issues.length?'review_required':'no_aggregate_mismatch_detected',release_decision:'manual_review_required',
   confirmed_sessions:l.confirmed_sessions,matched_sessions:p.matched_sessions,rounding_check:rounding,
   actual_audio_charge_microusd:p.actual_audio_charge_microusd,approved_audio_budget_microusd:e.approved_audio_budget_microusd,
   issues,limitations:'Uses operator-normalized matching evidence; does not authenticate invoices or verify the underlying session set. Other metered charges and store fees are outside this report.'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  if(process.argv.length!==3)fail();
  const evidence=JSON.parse(await readFile(process.argv[2],'utf8'));const report=reconcileBilling(evidence);
  console.log(JSON.stringify(report,null,2));process.exitCode=report.status==='review_required'?2:0;
 }catch{console.error('Invalid billing reconciliation evidence. It must be an operator-normalized aggregate.');process.exitCode=3;}
}
