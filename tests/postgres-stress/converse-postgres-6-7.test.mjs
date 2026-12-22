import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {newLocalPostgres,installCandidate} from './local-postgres.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const users=Array.from({length:30},(_,i)=>id(i+1)),founder=id(80);
const hardening=await readFile(new URL('../../docs/reliability/phase-6-7-isolation-candidate.sql',import.meta.url),'utf8');
let f,service;
const call=async(c,name,args=[])=> (await c.query('SELECT public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') AS result',args)).rows[0].result;
const reserve=(c,u,l,version=4)=>call(c,'converse_live_reserve_v'+version,[u,l]);
const bind=(c,l,p,version=4)=>call(c,'converse_live_bind_v'+version,[l,p]);
const finalize=(c,l,p,s)=>call(c,'converse_live_finalize_v1',[l,p,s]);
const status=()=>call(service,'converse_live_operations_snapshot_v5');
async function reset({cap=5,shared=600,user=3600}={}){
 // Only our newly-created disposable cluster has these fixtures.
 await f.admin.query('TRUNCATE public.converse_live_leases_v1');
 await f.admin.query('UPDATE public.billing_entitlements SET subscription_status=\'active\' WHERE NOT founder');
 await f.admin.query('UPDATE public.converse_live_subscriber_policy_v3 SET enabled=true,max_parallel_sessions=$1,monthly_shared_seconds=$2,monthly_user_seconds=$3',[cap,shared,user]);
}
before(async()=>{
 f=await newLocalPostgres();await installCandidate(f.admin,{hardening:false});
 await f.admin.query('INSERT INTO auth.users SELECT unnest($1::uuid[])',[[...users,founder]]);
 await f.admin.query("INSERT INTO public.billing_entitlements SELECT id,false,'active' FROM auth.users WHERE id<>$1",[founder]);
 await f.admin.query("INSERT INTO public.billing_entitlements VALUES ($1,true,'none')",[founder]);
 await f.admin.query('INSERT INTO public.converse_live_subscriber_users_v3 SELECT id,true FROM auth.users WHERE id<>$1',[founder]);
 await f.admin.query('INSERT INTO public.converse_live_pilot_users_v1 VALUES ($1,true)',[founder]);
 service=await f.client('service_role');console.log('Real PostgreSQL '+f.version+' isolated test cluster');
});
after(async()=>{if(f)await f.stop();});

// Confirm all independent backend queries are waiting on the same advisory
// lock before release. This is not Promise.all on a single connection.
async function race(jobs){
 const clients=await Promise.all(jobs.map(()=>f.client('service_role')));
 const pids=clients.map(c=>c.processID);
 assert.equal(new Set(pids).size,jobs.length);
 let results,held=false;
 try{
  await f.admin.query('BEGIN');held=true;
  await f.admin.query('SELECT pg_advisory_xact_lock(4367398801::bigint)');
  results=Promise.allSettled(jobs.map((job,i)=>job(clients[i])));
  const until=Date.now()+4000;let waiting=0;
  while(Date.now()<until){
   waiting=(await f.admin.query("SELECT count(*)::int AS n FROM pg_locks WHERE locktype='advisory' AND NOT granted AND pid=ANY($1::int[])",[pids])).rows[0].n;
   if(waiting===jobs.length)break;await new Promise(r=>setTimeout(r,10));
  }
  assert.equal(waiting,jobs.length,'workers must genuinely contend on the advisory lock');
  await f.admin.query('COMMIT');held=false;
  const all=await results;return all.map(r=>{if(r.status==='rejected')throw r.reason;return r.value;});
 }finally{
  if(held)await f.admin.query('ROLLBACK');
  if(results)await results;
  await Promise.allSettled(clients.map(c=>f.close(c)));
 }
}
test('reproduce stale transaction over-admission in 6.5, then install corrective candidate',async()=>{
 await reset({cap:1});
 const a=await f.client('service_role'),b=await f.client('service_role');
 try{
  for(const c of [a,b])await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ; SELECT count(*) FROM public.converse_live_leases_v1');
  assert.equal((await reserve(a,users[0],id(100))).allowed,true);await a.query('COMMIT');
  assert.equal((await reserve(b,users[1],id(101))).allowed,true);await b.query('COMMIT');
  assert.equal((await status()).pending_total,2); // Demonstrated flaw in undeployed candidate.
  await assert.rejects(f.admin.query(hardening),/Resolve all existing voice leases/);await f.admin.query('ROLLBACK');
 }finally{await f.close(a);await f.close(b);}
 await reset();await f.admin.query(hardening);
 assert.equal((await status()).pending_total,0);
});
test('24 distinct paid accounts waiting simultaneously: only 5 reservations admitted',async()=>{
 await reset({cap:5});
 const accounts=users.slice(0,24),results=await race(accounts.map((u,i)=>c=>reserve(c,u,id(200+i))));
 const accepted=results.filter(r=>r.allowed);assert.equal(accepted.length,5);
 assert(results.filter(r=>!r.allowed).every(r=>r.code==='subscriber_capacity_reached'));
 const s=await status();assert.equal(s.pending_total,5);assert.equal(s.reserved_seconds,525);assert.equal(s.shared_remaining_seconds,75);
});
test('24 overlapping starts by one account: exactly one reservation',async()=>{
 await reset();
 const r=await race(Array.from({length:24},(_,i)=>c=>reserve(c,users[0],id(300+i))));
 assert.equal(r.filter(x=>x.allowed).length,1);assert(r.filter(x=>!x.allowed).every(x=>x.code==='subscriber_session_active'));
 assert.equal((await status()).reserved_seconds,105);
});
test('remaining-budget contention: four-way race can only reserve one final 45-second lease',async()=>{
 await reset({cap:5});
 // 555 seconds already settled: six genuine provider-confirmed closures.
 for(let i=0;i<6;i++){
  const l=id(400+i),p='provider-'+i;
  assert.equal((await reserve(service,users[i],l)).allowed,true);assert.equal((await bind(service,l,p)).may_stream,true);
  assert.equal((await finalize(service,l,p,i<5?93:90)).ok,true); // 465+90=555
 }
 const s=await status();assert.equal(s.confirmed_seconds,555);assert.equal(s.shared_remaining_seconds,45);
 const r=await race(users.slice(6,10).map((u,i)=>c=>reserve(c,u,id(410+i))));
 assert.equal(r.filter(x=>x.allowed).length,1);assert.equal(r.find(x=>x.allowed).reserved_seconds,45);
 assert(r.filter(x=>!x.allowed).every(x=>x.code==='live_allowance_reached'));assert.equal((await status()).shared_remaining_seconds,0);
});
test('mixed legacy-versus-concurrent admissions never overlap',async()=>{
 await reset();
 const r=await race([c=>reserve(c,founder,id(500),1),...users.slice(0,12).map((u,i)=>c=>reserve(c,u,id(501+i)))]);
 const s=await status();assert(s.pending_total<=5);if(r[0].allowed){assert.equal(s.pending_total,1);assert.equal(s.legacy_pending,1);}else{assert.equal(s.legacy_pending,0);assert.equal(r[0].code,'pilot_session_unconfirmed');}
 assert(s.reserved_seconds<=600);
});
test('settlement racing new admissions preserves total budget and no mixed lease state',async()=>{
 await reset({cap:1});
 const l=id(600);assert((await reserve(service,users[0],l)).allowed);assert((await bind(service,l,'s-600')).may_stream);
 const results=await race([c=>finalize(c,l,'s-600',30),...users.slice(1,16).map((u,i)=>c=>reserve(c,u,id(601+i)))]);
 assert.equal(results[0].ok,true);
 const s=await status();assert.equal(s.confirmed_seconds,30);assert(s.pending_total<=1);assert(s.confirmed_seconds+s.reserved_seconds<=600);
});
test('disconnected DB worker: rollback of in-flight reservation, committed lease retained until confirmed closure',async()=>{
 await reset({cap:1});
 const a=await f.client('service_role');await a.query('BEGIN');assert((await reserve(a,users[0],id(700))).allowed);await f.close(a);
 // Server rolls back the uncommitted insert when its connection vanishes.
 const b=await f.client('service_role');const l=id(701);assert((await reserve(b,users[1],l)).allowed);assert((await bind(b,l,'b-701')).may_stream);await f.close(b);
 assert.equal((await status()).reserved_seconds,105);
 assert.equal((await reserve(service,users[2],id(702))).code,'subscriber_capacity_reached');
 await call(service,'converse_live_mark_unconfirmed_v4',[l]);assert.equal((await reserve(service,users[2],id(703))).code,'pilot_session_unconfirmed');
 assert.equal((await finalize(service,l,'b-701',12.1)).charged_seconds,13);
 assert.equal((await status()).pending_total,0);assert.equal((await status()).confirmed_seconds,13);
});
test('unsupported transaction isolation denied for all versions; v1 cannot bind a subscriber lease',async()=>{
 await reset({cap:1});
 for(const level of ['REPEATABLE READ','SERIALIZABLE']){
  const a=await f.client('service_role');
  try{await a.query('BEGIN ISOLATION LEVEL '+level);
   for(const version of [1,3,4]){assert.equal((await reserve(a,version===1?founder:users[0],id(800+version),version)).code,'unsupported_isolation');assert.equal((await bind(a,id(800+version),'p',version)).code,'unsupported_isolation');}
   await a.query('COMMIT');
  }finally{await f.close(a);}
 }
 assert.equal((await status()).pending_total,0);
 const l=id(804);assert.equal((await reserve(service,users[0],l)).allowed,true);assert.equal((await bind(service,l,'wrong',1)).code,'lease_unknown');assert.equal((await bind(service,l,'right')).may_stream,true);
});
test('kill switch and subscription revocation stop fresh bind/admission; RPC denied to app roles',async()=>{
 await reset();const l=id(900);assert((await reserve(service,users[0],l)).allowed);
 await f.admin.query("UPDATE public.billing_entitlements SET subscription_status='canceled' WHERE user_id=$1",[users[0]]);
 assert.equal((await bind(service,l,'revoked')).may_stream,false);assert((await finalize(service,l,'revoked',1)).ok);
 await f.admin.query('UPDATE public.converse_live_subscriber_policy_v3 SET enabled=false');
 assert.equal((await reserve(service,users[1],id(901))).code,'subscriber_rollout_disabled');
 for(const role of ['anon','authenticated']){
  const c=await f.client(role);try{for(const version of [1,3,4])await assert.rejects(reserve(c,users[0],id(902),version),e=>e.code==='42501');await assert.rejects(call(c,'converse_live_operations_snapshot_v5'),e=>e.code==='42501');}finally{await f.close(c);}
 }
});
test('near per-account ceiling and duplicate lease IDs remain bounded under contention',async()=>{
 await reset({cap:5,shared:1200,user:600});
 for(let i=0;i<6;i++){
  const l=id(1000+i),p='user-budget-'+i;assert((await reserve(service,users[0],l)).allowed);
  assert((await bind(service,l,p)).may_stream);assert((await finalize(service,l,p,i<5?93:90)).ok);
 }
 const requests=await race(Array.from({length:12},(_,i)=>c=>reserve(c,users[0],id(1010+i))));
 const allowed=requests.filter(x=>x.allowed);assert.equal(allowed.length,1);assert.equal(allowed[0].reserved_seconds,45);assert.equal(allowed[0].user_remaining_seconds,0);
 assert.equal((await status()).confirmed_seconds,555);
 // One identical lease ID from two independent accounts must never double debit.
 const duplicate=await race([c=>reserve(c,users[1],id(1100)),c=>reserve(c,users[2],id(1100))]);
 assert.equal(duplicate.filter(x=>x.allowed).length,1);assert.equal(duplicate.find(x=>!x.allowed).code,'duplicate_request');
 assert.equal((await status()).reserved_seconds,150);
});
