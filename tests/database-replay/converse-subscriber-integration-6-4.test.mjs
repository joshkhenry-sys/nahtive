import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {createSubscriberEdgeHandler,ROLLOUT_ACK} from '../../supabase/functions/converse-live-subscriber/edge.mjs';
const baseline=await readFile(new URL('../../supabase/migrations/20261221202800_converse_live_pilot_edge_budget.sql',import.meta.url),'utf8');
const candidate=await readFile(new URL('../../docs/reliability/phase-6-3-subscriber-budget-candidate.sql',import.meta.url),'utf8');
const PAID='00000000-0000-4000-8000-000000000001',OTHER='00000000-0000-4000-8000-000000000002';
const waitFor=async f=>{for(let i=0;i<200;i++){const v=f();if(v)return v;await new Promise(r=>setTimeout(r,10));}throw Error('fixture timed out');};
test('subscriber Edge gateway and actual SQL policy: denied by default, explicit cohort only, confirmed accounting',async()=>{
 const db=new PGlite();await db.waitReady;
 try{
 await db.exec(`
 CREATE ROLE anon NOLOGIN NOBYPASSRLS;CREATE ROLE authenticated NOLOGIN NOBYPASSRLS;
 CREATE ROLE service_role NOLOGIN BYPASSRLS;GRANT USAGE ON SCHEMA public TO anon,authenticated,service_role;
 CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY);
 CREATE TABLE public.billing_entitlements(user_id uuid PRIMARY KEY,founder boolean NOT NULL DEFAULT false,subscription_status text NOT NULL);
 GRANT SELECT (user_id,founder,subscription_status) ON public.billing_entitlements TO service_role;
 `);
 await db.query('INSERT INTO auth.users VALUES($1),($2)',[PAID,OTHER]);await db.query("INSERT INTO public.billing_entitlements VALUES($1,false,'active'),($2,false,'active')",[PAID,OTHER]);
 await db.exec(baseline);await db.exec(candidate);
 async function call(name,args){
  await db.exec('SET ROLE service_role');
  try{return(await db.query('SELECT public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') AS result',args)).rows[0].result;}finally{await db.exec('RESET ROLE');}
 }
 let providerDials=0;
 function connection(user){
  const socket=new EventTarget();socket.readyState=1;socket.bufferedAmount=0;socket.sent=[];
  socket.send=data=>socket.sent.push(typeof data==='string'?JSON.parse(data):data);
  socket.close=()=>{if(socket.readyState===3)return;socket.readyState=3;socket.dispatchEvent(new Event('close'));};
  const upstream=new EventEmitter();upstream.readyState=0;upstream.bufferedAmount=0;upstream.sent=[];
  upstream.send=x=>upstream.sent.push(JSON.parse(x));upstream.terminate=()=>{if(upstream.readyState===3)return;upstream.readyState=3;upstream.emit('close');};
  const event=(type,rest)=>upstream.emit('message',Buffer.from(JSON.stringify({type,...rest})),false);
  const send=data=>socket.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(data)}));
  let lifetime;
  const handler=createSubscriberEdgeHandler({enabled:true,rolloutAck:ROLLOUT_ACK,budgetScope:'pilot',origin:'https://evil.example.org', // cannot override wrapper
    db:{authenticate:async()=>user,reserve:(u,id)=>call('converse_live_reserve_v3',[u,id]),bind:(id,p)=>call('converse_live_bind_v3',[id,p]),finalize:(id,p,s)=>call('converse_live_finalize_v1',[id,p,s])},
    upgrade:()=>({socket,response:new Response('mock')}),keepAlive:p=>{lifetime=p;},openProvider:()=>{providerDials++;return upstream;}});
  const req=new Request('https://test.example.org/functions/v1/converse-live-subscriber',{headers:{Origin:'capacitor://localhost',Upgrade:'websocket'}});
  assert.equal(handler(req).status,200);
  send({type:'authenticate',token:'test.token.abcdefghijklmnop',level:'A2'});
  return{socket,upstream,send,event,lifetime};
 }
 const disabled=connection(PAID);await disabled.lifetime;assert.equal(providerDials,0);assert.equal(disabled.socket.sent.at(-1).code,'subscriber_rollout_disabled');
 await db.exec('UPDATE public.converse_live_subscriber_policy_v3 SET enabled=true');
 await db.query('INSERT INTO public.converse_live_subscriber_users_v3 VALUES($1,true)',[PAID]);
 const uninvited=connection(OTHER);await uninvited.lifetime;assert.equal(providerDials,0);assert.equal(uninvited.socket.sent.at(-1).code,'subscriber_not_enabled');
 const c=connection(PAID);await waitFor(()=>providerDials===1);
 const pre=(await db.query('SELECT state,charged_seconds,subscriber_v3 FROM public.converse_live_leases_v1')).rows;assert.deepEqual(pre,[{state:'reserved',charged_seconds:105,subscriber_v3:true}]);
 c.upstream.readyState=1;c.upstream.emit('open');assert.equal(c.upstream.sent[0].session.model,'gpt-live-1.2');
 c.event('session.started',{session:{id:'synthetic-provider',model:'gpt-live-1.2'}});await waitFor(()=>c.socket.sent.some(x=>x.type==='ready'));
 c.send({type:'stop'});assert.equal(c.upstream.sent.at(-1).type,'session.close');
 c.event('session.closed',{session:{id:'synthetic-provider'},usage:{seconds:57.2},reason:'close_requested'});
 await c.lifetime;const final=c.socket.sent.at(-1);assert.deepEqual(final.usage,{scope:'subscriber',chargedSeconds:58,overrun:false,userRemainingSeconds:3542});
 assert(!JSON.stringify(final).includes('shared'));assert(!JSON.stringify(final).includes('synthetic-provider'));
 const ledger=(await db.query('SELECT state,charged_seconds FROM public.converse_live_leases_v1')).rows;assert.deepEqual(ledger,[{state:'closed',charged_seconds:58}]);
 const readiness=await call('converse_live_rollout_status_v3',[]);assert.equal(readiness.shared_remaining_seconds,542);assert.equal(readiness.unresolved,0);
 }finally{await db.close();}
});
