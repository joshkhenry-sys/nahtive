// Additive pilot on the existing Supabase project. No client-side provider keys.
import {WebSocket as ProviderSocket} from 'npm:ws@8.18.3';
import {createHash} from 'node:crypto';
import {createEdgeHandler} from './edge.mjs';

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void };
const env = (key: string) => Deno.env.get(key) || '';
const origins = ['https://www.nahtive.com','https://nahtive-git-reliability-converse-live-pilot-joshkhenry-7156.vercel.app','capacitor://localhost','https://localhost'];
const key = env('OPENAI_API_KEY');
const handler = createEdgeHandler({
  origin: origins,
  url: env('SUPABASE_URL'),
  anonKey: env('SUPABASE_ANON_KEY'),
  serviceKey: env('SUPABASE_SERVICE_ROLE_KEY'),
  enabled: Boolean(key),
  upgrade: (req: Request) => Deno.upgradeWebSocket(req),
  keepAlive: (lifetime: Promise<unknown>) => EdgeRuntime.waitUntil(lifetime),
  openProvider: ({user}: {user: string}) => new ProviderSocket('wss://api.openai.com/v1/live/sessions', {
    headers: {Authorization: 'Bearer '+key, 'OpenAI-Safety-Identifier': createHash('sha256').update(user).digest('hex')},
    handshakeTimeout: 10000, maxPayload: 262144, perMessageDeflate: false, followRedirects: false
  })
});
Deno.serve(handler);
