// REVIEW CANDIDATE — not deployed. Contains no new secrets or public access.
// Do not set activation flags or deploy without database/client release gates.
import {WebSocket as ProviderSocket} from 'npm:ws@8.18.3';
import {createHash} from 'node:crypto';
import {createSubscriberEdgeHandler} from './edge.mjs';

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void };
const env=(key:string)=>Deno.env.get(key)||'';
const key=env('OPENAI_API_KEY');
const handler=createSubscriberEdgeHandler({
 url:env('SUPABASE_URL'),anonKey:env('SUPABASE_ANON_KEY'),serviceKey:env('SUPABASE_SERVICE_ROLE_KEY'),
 enabled:env('CONVERSE_LIVE_SUBSCRIBER_ENABLED')==='true'&&Boolean(key),
 rolloutAck:env('CONVERSE_LIVE_SUBSCRIBER_ACK'),
 concurrencyEnabled:env('CONVERSE_LIVE_SUBSCRIBER_CONCURRENCY_ENABLED')==='true',
 concurrencyAck:env('CONVERSE_LIVE_SUBSCRIBER_CONCURRENCY_ACK'),
 upgrade:(req:Request)=>Deno.upgradeWebSocket(req),
 keepAlive:(lifetime:Promise<unknown>)=>EdgeRuntime.waitUntil(lifetime),
 openProvider:({user}:{user:string})=>new ProviderSocket('wss://api.openai.com/v1/live/sessions',{
  headers:{Authorization:'Bearer '+key,'OpenAI-Safety-Identifier':createHash('sha256').update(user).digest('hex')},
  handshakeTimeout:10000,maxPayload:262144,perMessageDeflate:false,followRedirects:false
 })
});
Deno.serve(handler);
