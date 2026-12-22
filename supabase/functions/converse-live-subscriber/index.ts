// Phase 6.8 production subscriber route. The owner-controlled DB policy is
// the admission switch; installation starts with that policy disabled.
// Optional explicit environment false is an additional emergency stop.
import {WebSocket as ProviderSocket} from 'npm:ws@8.18.3';
import {createHash} from 'node:crypto';
import {createSubscriberEdgeHandler,ROLLOUT_ACK,CONCURRENCY_ACK} from './edge.mjs';

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void };
const env=(key:string)=>Deno.env.get(key)||'';
const key=env('OPENAI_API_KEY');
const handler=createSubscriberEdgeHandler({
 url:env('SUPABASE_URL'),anonKey:env('SUPABASE_ANON_KEY'),serviceKey:env('SUPABASE_SERVICE_ROLE_KEY'),
 enabled:Boolean(key)&&env('CONVERSE_LIVE_SUBSCRIBER_ENABLED')!=='false',
 rolloutAck:ROLLOUT_ACK,
 concurrencyEnabled:true,
 concurrencyAck:CONCURRENCY_ACK,
 upgrade:(req:Request)=>Deno.upgradeWebSocket(req),
 keepAlive:(lifetime:Promise<unknown>)=>EdgeRuntime.waitUntil(lifetime),
 openProvider:({user}:{user:string})=>new ProviderSocket('wss://api.openai.com/v1/live/sessions',{
  headers:{Authorization:'Bearer '+key,'OpenAI-Safety-Identifier':createHash('sha256').update(user).digest('hex')},
  handshakeTimeout:10000,maxPayload:262144,perMessageDeflate:false,followRedirects:false
 })
});
Deno.serve(handler);
