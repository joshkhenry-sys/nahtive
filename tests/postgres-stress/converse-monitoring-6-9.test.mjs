import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {newLocalPostgres,installCandidate} from './local-postgres.mjs';
import {buildReport} from '../../scripts/operations/converse-report.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const call=async(c,name,args=[])=> (await c.query('SELECT public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') AS result',args)).rows[0].result;
test('6.9 real PostgreSQL: shared warning does not lock customers; personal and accounting limits survive',async()=>{
 const f=await newLocalPostgres();
 try{
  await installCandidate(f.admin);
  for(const name of ['phase-6-8-launch-policy','phase-6-8-founder-allowance','phase-6-9-monitoring-policy'])await f.admin.query(await readFile(new URL('../../docs/reliability/'+name+'.sql',import.meta.url),'utf8'));
  await f.admin.query("INSERT INTO auth.users SELECT unnest($1::uuid[])",[[1,2,3].map(id)]);
  await f.admin.query("INSERT INTO public.billing_entitlements VALUES($1,false,'active'),($2,false,'active'),($3,true,'none')",[1,2,3].map(id));
  await f.admin.query('INSERT INTO public.converse_live_pilot_users_v1 VALUES($1,true)',[id(3)]);
  const c=await f.client('service_role'),reserve=(u,l)=>call(c,'converse_live_reserve_v4',[id(u),id(l)]);
  const set=sql=>f.admin.query('UPDATE public.converse_live_subscriber_policy_v3 SET '+sql);
  await set('enabled=true,all_active_subscribers=true,include_founder=true,monthly_shared_seconds=600,monthly_user_seconds=600,max_parallel_sessions=5');
  let n=100;
  async function spend(u){const l=n++,p='provider-'+l,q=await reserve(u,l);assert(q.allowed);assert((await call(c,'converse_live_bind_v4',[id(l),p])).may_stream);assert((await call(c,'converse_live_finalize_v1',[id(l),p,q.session_seconds])).ok);return q;}
  for(let i=0;i<6;i++)assert.equal((await spend(3)).shared_cap_enforced,true);
  // 540 consumed; the next shortened lease leaves only its safety margin.
  await spend(3);
  assert.equal((await reserve(1,n++)).code,'live_allowance_reached');
  await set('shared_cap_enforced=false');
  for(let i=0;i<7;i++){const q=await spend(1);assert.equal(q.shared_remaining_seconds,null);assert.equal(q.shared_cap_enforced,false);}
  assert.equal((await reserve(1,n++)).code,'live_allowance_reached');
  assert.equal((await spend(2)).allowed,true);
  for(let i=0;i<3;i++){const q=await spend(3);assert.equal(q.founder_unlimited,true);assert.equal(q.user_remaining_seconds,null);}
  const s=await call(c,'converse_live_operations_snapshot_v5');
  assert(s.confirmed_seconds>600);assert.equal(s.shared_remaining_seconds,null);assert.equal(s.shared_warning_seconds,600);
  assert.notEqual(buildReport(s).health,'blocked');
  const l=n++;assert((await reserve(2,l)).allowed);assert.equal((await reserve(2,n++)).code,'subscriber_session_active');
  await call(c,'converse_live_mark_unconfirmed_v4',[id(l)]);
  assert.equal((await reserve(3,n++)).code,'pilot_session_unconfirmed');
  await assert.rejects(c.query('UPDATE public.converse_live_subscriber_policy_v3 SET shared_cap_enforced=true'),e=>e.code==='42501');
  await set('enabled=false');
  assert.equal((await reserve(3,n++)).code,'subscriber_rollout_disabled');
 }finally{await f.stop();}
});
