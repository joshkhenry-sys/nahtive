// Persistent Node server. Run only in isolated staging. Never expose keys to
// browser or Capacitor. The service is disabled unless the operator opts in.
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {WebSocket,WebSocketServer} from 'ws';
import {attachPilotClient,createSupabaseAdapter} from './gateway.mjs';

export function createPilotServer({enabled=false,origins=new Set(),db,openProvider}={}){
 if(enabled&&(!db||typeof openProvider!=='function'||!origins.size||origins.has('*')))throw Error('pilot configuration incomplete');
 const server=createServer((req,res)=>{res.writeHead(req.url==='/health'?200:404,{'content-type':'application/json'});res.end(JSON.stringify(req.url==='/health'?{ok:true,enabled}:{error:'not_found'}));});
 const wss=new WebSocketServer({noServer:true,maxPayload:10000,perMessageDeflate:false});
 const clients=new Set();let draining=false;
 server.on('upgrade',(req,socket,head)=>{
  if(draining||!enabled||req.url!=='/v1/converse/pilot'||!origins.has(req.headers.origin)||clients.size>=4){socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');return;}
  wss.handleUpgrade(req,socket,head,client=>wss.emit('connection',client));
 });
 wss.on('connection',client=>{
  const controller=attachPilotClient(client,{enabled,db,openProvider,onFinished:()=>clients.delete(controller)});
  clients.add(controller);
 });
 function shutdown(){if(draining)return;draining=true;for(const c of clients)c.stop('service_shutdown');server.close();}
 return {server,shutdown};
}

function main(){
 const enabled=process.env.CONVERSE_LIVE_PILOT_ENABLED==='true';
 const origins=new Set((process.env.CONVERSE_LIVE_PILOT_ORIGINS||'').split(',').map(x=>x.trim()).filter(Boolean));
 const db=enabled?createSupabaseAdapter({url:process.env.SUPABASE_URL,anonKey:process.env.SUPABASE_ANON_KEY,serviceKey:process.env.SUPABASE_SERVICE_ROLE_KEY}):null;
 const key=process.env.OPENAI_API_KEY;
 if(enabled&&(!key||process.env.CONVERSE_LIVE_PILOT_STAGING_ACK!=='isolated-staging-only'))throw Error('pilot configuration incomplete');
 const {server,shutdown}=createPilotServer({enabled,origins,db,openProvider:({user})=>new WebSocket('wss://api.openai.com/v1/live/sessions',{
  headers:{Authorization:'Bearer '+key,'OpenAI-Safety-Identifier':createHash('sha256').update(user).digest('hex')},
  handshakeTimeout:10000,maxPayload:262144,perMessageDeflate:false,followRedirects:false
 })});
 server.listen(Number(process.env.PORT)||8787,'0.0.0.0');
 function terminate(){shutdown();setTimeout(()=>process.exit(0),6500).unref();}
 process.on('SIGTERM',terminate);process.on('SIGINT',terminate);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main();
