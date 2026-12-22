// Separate rollout endpoint. Never change the working founder endpoint's
// configuration or accept a scope supplied by a browser.
import {createEdgeHandler} from '../converse-live-pilot/edge.mjs';
const ORIGINS=Object.freeze(['https://www.nahtive.com','capacitor://localhost','https://localhost']);
export const ROLLOUT_ACK='subscriber-v3-reviewed';
export function createSubscriberEdgeHandler(options={}){
 // Both explicit owner-controlled flags must be present. Even if they are,
 // reserve_v3 independently enforces a disabled-by-default DB policy,
 // active subscription, explicit cohort enrollment and the shared ledger.
 const enabled=options.enabled===true&&options.rolloutAck===ROLLOUT_ACK;
 return createEdgeHandler({...options,origin:ORIGINS,enabled,budgetScope:'subscriber'});
}
