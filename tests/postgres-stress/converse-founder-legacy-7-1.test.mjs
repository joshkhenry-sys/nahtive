import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {newLocalPostgres,installCandidate} from './local-postgres.mjs';
import {validatePilotLease} from '../../supabase/functions/_shared/converse-live-pilot-guard.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const call=async(c,name,args=[])=> (await c.query('SELECT public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') AS result',args)).rows[0].result;
test('legacy mobile Founder exceeds old monthly caps without losing real metering or changing paid access',async()=>{
 const f=await newLocalPostgres();
 try{
  await installCandidate(f.admin);
  for(const name of ['phase-6-8-launch-policy','phase-6-8-founder-allowance','phase-6-9-monitoring-policy','phase-7-1-founder-mobile-compat'])await f.admin.query(await readFile(new URL('../../docs/reliability/'+name+'.sql',import.meta.url),'utf8'));
  await f.admin.query("INSERT INTO auth.users SELECT unnest($1::uuid[])",[[1,2,3].map(id)]);
  await f.admin.query("INSERT INTO public.billing_entitlements VALUES($1,true,'none'),($2,false,'active'),($3,true,'none')",[1,2,3].map(id));
  await f.admin.query('INSERT INTO public.converse_live_pilot_users_v1 VALUES($1,true),($2,true)',[id(1),id(2)]);
  await f.admin.query('UPDATE public.converse_live_subscriber_policy_v3 SET enabled=true,all_active_subscribers=true,include_founder=true,shared_cap_enforced=false,monthly_user_seconds=3600,monthly_shared_seconds=18000,max_parallel_sessions=5');
  const c=await f.client('service_role'),reserve=(u,l)=>call(c,'converse_live_reserve_v1',[id(u),id(l)]);
  let n=100;
  assert.equal((await reserve(3,n++)).code,'pilot_not_enabled');
  for(let k=0;k<41;k++){
   const l=n++,p='founder-'+l,q=await reserve(1,l);assert(q.allowed);assert.equal(q.pilot_remaining_seconds,495);assert.equal(q.session_seconds,90);
   assert.equal(validatePilotLease(q,id(l),Date.now()).reservedSeconds,105);
   assert.equal((await reserve(1,n++)).code,'pilot_session_unconfirmed');
   assert.equal((await call(c,'converse_live_reserve_v4',[id(2),id(n++)])).code,'pilot_session_unconfirmed');
   assert((await call(c,'converse_live_bind_v1',[id(l),p])).may_stream);
   assert((await call(c,'converse_live_finalize_v1',[id(l),p,90])).ok);
  }
  const snapshot=await call(c,'converse_live_operations_snapshot_v5');assert.equal(snapshot.confirmed_seconds,3690);assert.equal(snapshot.reserved_seconds,0);
  assert.equal((await reserve(2,n++)).code,'live_allowance_reached');
  const paid=await call(c,'converse_live_reserve_v4',[id(2),id(n++)]);assert(paid.allowed);assert.equal(paid.user_remaining_seconds,3495);
  await call(c,'converse_live_bind_v4',[paid.lease_id,'paid']);
  await call(c,'converse_live_finalize_v1',[paid.lease_id,'paid',90]);
  const l=n++,p='latest';assert((await reserve(1,l)).allowed);
  await f.admin.query('UPDATE public.converse_live_subscriber_policy_v3 SET enabled=false');
  assert.equal((await call(c,'converse_live_bind_v1',[id(l),p])).may_stream,false);
  await call(c,'converse_live_finalize_v1',[id(l),p,0]);
  assert.equal((await reserve(1,n++)).code,'pilot_not_enabled');
  await f.admin.query('UPDATE public.converse_live_subscriber_policy_v3 SET enabled=true,shared_cap_enforced=true,monthly_shared_seconds=600');
  assert.equal((await reserve(1,n++)).code,'live_allowance_reached');
  const a=await f.client('authenticated');await assert.rejects(call(a,'converse_live_reserve_v1',[id(1),id(n++)]),e=>e.code==='42501');
 }finally{await f.stop();}
});
