// Persistent founder-only pilot: no keys, active connections or paid calls
// until explicitly enabled. The existing Edge deployment stays independent.
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {WebSocket,WebSocketServer} from 'ws';
import {attachPilotClient,createSupabaseAdapter} from '../../supabase/functions/_shared/converse-live-pilot-gateway.mjs';

export function createPilotServer({enabled=false,origins=new Set(),db,openProvider,heartbeatMs=15000}={}){
 if(enabled&&(!db||typeof openProvider!=='function'||!origins.size||[...origins].some(o=>!/^https:\/\/[^/]+$/.test(o))))throw Error('pilot configuration incomplete');
 let draining=false;
 const server=createServer((req,res)=>{
  const health=req.method==='GET'&&req.url==='/health';
  res.writeHead(health?(draining?503:200):404,{'content-type':'application/json','cache-control':'no-store'});
  res.end(JSON.stringify(health?{ok:!draining,enabled:enabled&&!draining}:{error:'not_found'}));
 });
 const wss=new WebSocketServer({noServer:true,maxPayload:10000,perMessageDeflate:false});
 const clients=new Map();
 server.on('upgrade',(req,socket,head)=>{
  if(draining||!enabled||req.url!=='/v1/converse/pilot'||!origins.has(req.headers.origin)||clients.size>=4){socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');return;}
  wss.handleUpgrade(req,socket,head,client=>wss.emit('connection',client));
 });
 wss.on('connection',client=>{
  const entry={controller:null,alive:true};clients.set(client,entry);
  client.on('pong',()=>{entry.alive=true;});
  entry.controller=attachPilotClient(client,{enabled,db,openProvider,onFinished:()=>clients.delete(client)});
 });
 const heartbeat=setInterval(()=>{
  for(const [client,entry] of clients){
   if(client.readyState!==WebSocket.OPEN||!entry.alive){entry.controller?.stop('client_disconnected');continue;}
   entry.alive=false;try{client.ping();}catch{entry.controller?.stop('client_error');}
  }
 },heartbeatMs);heartbeat.unref();
 function shutdown(){
  if(draining)return;draining=true;clearInterval(heartbeat);
  for(const entry of clients.values())entry.controller?.stop('service_shutdown');
  server.close();wss.close();
 }
 return {server,shutdown};
}

function main(){
 const enabled=process.env.CONVERSE_LIVE_PILOT_ENABLED==='true';
 const origin='https://www.nahtive.com';
 const url='https://vhjnjajxfvpxvvdfxzmo.supabase.co';
 const key=process.env.OPENAI_API_KEY;
 if(enabled&&(!key||process.env.CONVERSE_LIVE_PILOT_ACK!=='founder-only'||process.env.SUPABASE_URL!==url))throw Error('pilot configuration incomplete');
 const db=enabled?createSupabaseAdapter({url,anonKey:process.env.SUPABASE_ANON_KEY,serviceKey:process.env.SUPABASE_SERVICE_ROLE_KEY,reserveRpc:'converse_live_reserve_v2'}):null;
 const {server,shutdown}=createPilotServer({enabled,origins:new Set([origin]),db,openProvider:({user})=>new WebSocket('wss://api.openai.com/v1/live/sessions',{
  headers:{Authorization:'Bearer '+key,'OpenAI-Safety-Identifier':createHash('sha256').update(user).digest('hex')},
  handshakeTimeout:10000,maxPayload:262144,perMessageDeflate:false,followRedirects:false
 })});
 server.listen(Number(process.env.PORT)||8787,'0.0.0.0',()=>console.info('persistent pilot listening; enabled='+enabled));
 function terminate(){shutdown();setTimeout(()=>process.exit(0),7500).unref();}
 process.on('SIGTERM',terminate);process.on('SIGINT',terminate);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main();
