// The browser socket is Deno's WebSocket; the gateway owns the primary provider
// connection. No paid start is possible without the existing auth + lease RPCs.
import {Buffer} from 'node:buffer';
import {attachPilotClient,createSupabaseAdapter} from '../_shared/converse-live-pilot-gateway.mjs';
export function adaptBrowserSocket(socket) {
 socket.binaryType='arraybuffer';
 return {
  get readyState(){return socket.readyState;},
  get bufferedAmount(){return socket.bufferedAmount;},
  send(data){socket.send(typeof data==='string'?data:new Uint8Array(data));},
  terminate(){if(socket.readyState<2)socket.close(1000,'pilot ended');},
  on(name,callback){
   socket.addEventListener(name,event=>{
    if(name!=='message'){callback(event);return;}
    const data=event.data;
    if(typeof data==='string')callback(Buffer.from(data),false);
    else if(data instanceof ArrayBuffer)callback(Buffer.from(data),true);
    else callback(Buffer.alloc(0),true);
   });
  }
 };
}
export function createEdgeHandler({origin,url,anonKey,serviceKey,enabled,upgrade,keepAlive,openProvider,db=null,now=Date.now,schedule=setTimeout,cancel=clearTimeout,budgetScope='pilot',concurrentRollout=false,monitoring=false,telemetrySink}){
 if(!['pilot','subscriber'].includes(budgetScope))throw Error('invalid_budget_scope');
 if(concurrentRollout&&budgetScope!=='subscriber')throw Error('invalid_concurrency_scope');
 const allowed=new Set(Array.isArray(origin)?origin:[origin]);
 const backing=db||(enabled?createSupabaseAdapter({url,anonKey,serviceKey,budgetScope,concurrentRollout}):null);
 const boundedDb=backing&&{
  authenticate:backing.authenticate,
  reserve:async(...args)=>{const r=await backing.reserve(...args);if(r?.allowed&&r.session_seconds>90)throw Error('edge_lease_too_long');return r;},
  bind:backing.bind,finalize:backing.finalize,
  ...(concurrentRollout?{markUnconfirmed:backing.markUnconfirmed}:{})
 };
 // Global or account-scoped reservations are enforced in Postgres. This small
 // local limit also reduces abusive unauthenticated sockets per isolate.
 let connections=0;
 return function handle(req){
  if(req.method!=='GET'||req.headers.get('upgrade')?.toLowerCase()!=='websocket')return new Response('WebSocket required',{status:426});
  if(!enabled||!allowed.has(req.headers.get('origin'))||connections>=4)return new Response('Pilot unavailable',{status:403});
  // Deno upgrade is synchronous, gateway handlers are registered before open.
  let result;
  try{result=upgrade(req);}catch{return new Response('Upgrade rejected',{status:400});}
  const {socket,response}=result;connections++;
  let finish,controller,hardTimer,finished=false;
  const lifetime=new Promise(resolve=>{finish=resolve;});
  const cleanup=()=>{if(finished)return;finished=true;connections--;if(hardTimer!==undefined)cancel(hardTimer);finish();};
  try{
   keepAlive(lifetime); // Supabase worker stays available for closure reconciliation.
   controller=attachPilotClient(adaptBrowserSocket(socket),{enabled,db:boundedDb,openProvider,now,schedule,cancel,onFinished:cleanup,budgetScope,concurrentRollout,monitoring,telemetrySink});
   // A private Edge session is deliberately shorter than the free-worker
   // lifetime. The gateway independently enforces its database lease + grace.
   hardTimer=schedule(()=>controller.stop('edge_runtime_limit'),110000);
  }catch{try{socket.close();}catch{}cleanup();}
  return response;
 };
}
