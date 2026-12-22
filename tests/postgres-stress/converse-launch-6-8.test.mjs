import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {newLocalPostgres,installCandidate} from './local-postgres.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const call=async(c,name,args=[])=> (await c.query('SELECT public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') AS result',args)).rows[0].result;
test('6.8 real PostgreSQL launch policy: paid automatic access, denied opt-out/free/trial, explicit founder and kill switch',async()=>{
 const f=await newLocalPostgres();
 try{
  await installCandidate(f.admin);
  await f.admin.query(await readFile(new URL('../../docs/reliability/phase-6-8-launch-policy.sql',import.meta.url),'utf8'));
  await f.admin.query(await readFile(new URL('../../docs/reliability/phase-6-8-founder-allowance.sql',import.meta.url),'utf8'));
  await f.admin.query("INSERT INTO auth.users SELECT unnest($1::uuid[]) ",[[1,2,3,4,5,6].map(id)]);
  await f.admin.query("INSERT INTO public.billing_entitlements VALUES($1,false,'active'),($2,false,'trialing'),($3,false,'none'),($4,true,'none'),($5,true,'none'),($6,false,'active')",[1,2,3,4,5,6].map(id));
  await f.admin.query('INSERT INTO public.converse_live_pilot_users_v1 VALUES($1,true)',[id(4)]);
  await f.admin.query('INSERT INTO public.converse_live_subscriber_users_v3 VALUES($1,false)',[id(6)]);
  const c=await f.client('service_role'),reserve=(u,l)=>call(c,'converse_live_reserve_v4',[id(u),id(l)]),bind=(l,p)=>call(c,'converse_live_bind_v4',[id(l),p]);
  assert.equal((await reserve(1,10)).code,'subscriber_rollout_disabled');
  await f.admin.query('UPDATE public.converse_live_subscriber_policy_v3 SET enabled=true,all_active_subscribers=true,monthly_shared_seconds=18000,monthly_user_seconds=3600,max_parallel_sessions=5');
  for(const u of [2,3,4,5,6])assert.equal((await reserve(u,10+u)).code,'subscriber_not_enabled');
  const a=await reserve(1,10);assert.equal(a.allowed,true);assert.equal(a.user_remaining_seconds,3495);assert.equal(a.shared_remaining_seconds,17895);
  await f.admin.query('UPDATE public.converse_live_subscriber_policy_v3 SET include_founder=true');
  const founder=await reserve(4,14);assert.equal(founder.allowed,true);assert.equal(founder.founder_unlimited,true);assert.equal(founder.user_remaining_seconds,null);assert.equal((await reserve(5,15)).code,'subscriber_not_enabled');
  assert.equal((await bind(14,'founder-provider')).may_stream,true);
  await f.admin.query("UPDATE public.billing_entitlements SET subscription_status='canceled' WHERE user_id=$1",[id(1)]);
  assert.equal((await bind(10,'paid-provider')).may_stream,false);
  await f.admin.query('UPDATE public.converse_live_subscriber_policy_v3 SET enabled=false');
  assert.equal((await reserve(4,20)).code,'subscriber_rollout_disabled');
  const snapshot=await call(c,'converse_live_operations_snapshot_v5');
  assert.equal(snapshot.subscriber_enabled,false);assert.equal(snapshot.eligible_founders,1);assert.equal(snapshot.enabled_paid_subscribers,0);assert.equal(snapshot.reserved_seconds,210);
  // The owner can cross 3600 confirmed seconds without an individual cap,
  // while every session is still reserved from the shared 18000-second budget.
  await call(c,'converse_live_finalize_v1',[id(10),'paid-provider',1]);
  await call(c,'converse_live_finalize_v1',[id(14),'founder-provider',1]);
  await f.admin.query('UPDATE public.converse_live_subscriber_policy_v3 SET enabled=true');
  for(let i=0;i<42;i++){const l=100+i,p='founder-'+i;const q=await reserve(4,l);assert(q.allowed);assert.equal(q.user_remaining_seconds,null);assert((await bind(l,p)).may_stream);assert((await call(c,'converse_live_finalize_v1',[id(l),p,90])).ok);}
  const used=await call(c,'converse_live_operations_snapshot_v5');assert.equal(used.confirmed_seconds,3782);assert.equal(used.shared_remaining_seconds,14218);
  const anon=await f.client('anon');await assert.rejects(call(anon,'converse_live_subscriber_eligible_v6',[id(1)]),e=>e.code==='42501');
 }finally{await f.stop();}
});
