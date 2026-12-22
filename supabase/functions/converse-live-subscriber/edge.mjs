// Separate rollout endpoint. Never change the working founder endpoint's
// configuration or accept a scope supplied by a browser.
import {createEdgeHandler} from '../converse-live-pilot/edge.mjs';
const ORIGINS=Object.freeze(['https://www.nahtive.com','https://nahtive.com','capacitor://localhost','https://localhost']);
export const ROLLOUT_ACK='subscriber-v3-reviewed';
export const CONCURRENCY_ACK='concurrency-v4-reviewed';
export function createSubscriberEdgeHandler(options={}){
 // Both explicit owner-controlled flags must be present. Even if they are,
 // reserve_v3 independently enforces a disabled-by-default DB policy,
 // active subscription, explicit cohort enrollment and the shared ledger.
 const requested=options.concurrencyEnabled===true||Boolean(options.concurrencyAck);
 const concurrentRollout=options.concurrencyEnabled===true&&options.concurrencyAck===CONCURRENCY_ACK;
 // Partial configuration disables admissions instead of silently falling back.
 const enabled=options.enabled===true&&options.rolloutAck===ROLLOUT_ACK&&(!requested||concurrentRollout);
 return createEdgeHandler({...options,origin:ORIGINS,enabled,budgetScope:'subscriber',concurrentRollout,monitoring:true});
}
