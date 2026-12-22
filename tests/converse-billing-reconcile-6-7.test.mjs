import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileBilling} from '../scripts/operations/converse-billing-reconcile.mjs';
function evidence(){return{month_utc:'2026-12-01',ledger:{confirmed_sessions:3,charged_seconds:32,pending_sessions:0,overrun_count:0},provider:{billing_unit:'seconds',matched_sessions:3,usage_seconds:30.2,actual_audio_charge_microusd:26000,invoice_final:true},approved_audio_budget_microusd:500000,session_set_verified_by_owner:true};}
test('matched duration totals allow per-session rounding, but never automatically authorize release',()=>{
 const r=reconcileBilling(evidence());assert.equal(r.status,'no_aggregate_mismatch_detected');assert.deepEqual(r.rounding_check,{minimum_seconds:31,maximum_seconds:33,ledger_seconds:32});assert.equal(r.release_decision,'manual_review_required');
});
test('unverified scope, unfinished invoice, unmatched sessions, pending leases, overruns or cost mismatch are flagged',()=>{
 const e=evidence();e.ledger.pending_sessions=1;e.ledger.overrun_count=1;e.provider.matched_sessions=2;e.provider.invoice_final=false;e.session_set_verified_by_owner=false;e.provider.actual_audio_charge_microusd=500001;e.ledger.charged_seconds=27;
 const r=reconcileBilling(e);assert.equal(r.status,'review_required');for(const issue of ['pending_lease_evidence','recorded_overrun','session_count_mismatch','invoice_not_final','session_set_not_verified','audio_budget_exceeded','outside_rounding_range'])assert(r.issues.includes(issue));
});
test('token or mixed billing cannot be treated as comparable seconds',()=>{
 const e=evidence();e.provider.billing_unit='other';e.provider.usage_seconds=null;const r=reconcileBilling(e);assert.equal(r.rounding_check,null);assert(r.issues.includes('noncomparable_billing_unit'));
});
test('rejects raw identifiers, invalid amount and impossible usage evidence',()=>{
 for(const mutate of [e=>e.provider.session_id='private',e=>e.provider.actual_audio_charge_microusd=-1,e=>e.provider.usage_seconds=9999999,e=>e.ledger.charged_seconds=-1,e=>e.month_utc='2026-12-23']){const e=evidence();mutate(e);assert.throws(()=>reconcileBilling(e),/invalid_reconciliation_evidence/);}
});
