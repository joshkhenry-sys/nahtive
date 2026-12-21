import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const SQL=await readFile(new URL('../../supabase/migrations/20261221202800_converse_live_pilot_edge_budget.sql',import.meta.url),'utf8');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const A=id(1),B=id(2),C=id(3),D=id(4);
async function fixture(){
 const db=new PGlite();await db.waitReady;
 await db.exec(`
  CREATE ROLE anon NOLOGIN NOBYPASSRLS;
  CREATE ROLE authenticated NOLOGIN NOBYPASSRLS;
  CREATE ROLE service_role NOLOGIN BYPASSRLS;
  GRANT USAGE ON SCHEMA public TO anon,authenticated,service_role;
  CREATE SCHEMA auth;
  CREATE TABLE auth.users(id uuid PRIMARY KEY);
  CREATE TABLE public.billing_entitlements(user_id uuid PRIMARY KEY, founder boolean NOT NULL DEFAULT false, subscription_status text NOT NULL);
  GRANT SELECT (user_id,founder,subscription_status) ON public.billing_entitlements TO service_role;
 `);
 await db.query('INSERT INTO auth.users(id) VALUES ($1),($2),($3),($4)',[A,B,C,D]);
 await db.query("INSERT INTO public.billing_entitlements VALUES ($1,false,'active'),($2,false,'active'),($3,false,'trialing'),($4,true,'none')",[A,B,C,D]);
 await db.exec(SQL);
 async function as(role,sql,args=[]){
  await db.exec('SET ROLE '+role);
  try{return (await db.query(sql,args)).rows;}finally{await db.exec('RESET ROLE');}
 }
 const call=async(name,args)=>(await as('service_role','SELECT public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') AS result',args))[0].result;
 const reserve=(user,lease)=>call('converse_live_reserve_v1',[user,lease]);
 const bind=(lease,provider)=>call('converse_live_bind_v1',[lease,provider]);
 const finish=(lease,provider,seconds)=>call('converse_live_finalize_v1',[lease,provider,seconds]);
 const enable=async(...users)=>{for(const user of users)await db.query('INSERT INTO public.converse_live_pilot_users_v1(user_id,enabled) VALUES($1,true)',[user]);};
 const close=async(lease,provider,seconds)=>{assert.equal((await bind(lease,provider)).may_stream,true);assert.equal((await finish(lease,provider,seconds)).ok,true);};
 return{db,as,reserve,bind,finish,enable,close};
}
test('pilot disabled by default; paid entitlement and explicit allowlist required',async()=>{
 const f=await fixture();try{
  assert.equal((await f.reserve(A,id(11))).code,'pilot_not_enabled');
  await f.enable(A,C,D);
  assert.equal((await f.reserve(C,id(12))).code,'pilot_not_enabled');
  assert.equal((await f.reserve(B,id(13))).code,'pilot_not_enabled');
  assert.equal((await f.reserve(D,id(14))).allowed,true);
 }finally{await f.db.close();}
});
test('client RPCs and table reads/writes are denied; no broad privilege escalation',async()=>{
 const f=await fixture();try{
  await f.enable(A);
  for(const role of ['anon','authenticated']){
   await assert.rejects(f.as(role,'SELECT public.converse_live_reserve_v1($1,$2)',[A,id(11)]),e=>e.code==='42501');
   await assert.rejects(f.as(role,'SELECT * FROM public.converse_live_leases_v1'),e=>e.code==='42501');
   await assert.rejects(f.as(role,'UPDATE public.converse_live_pilot_users_v1 SET enabled=true'),e=>e.code==='42501');
   await assert.rejects(f.as(role,'SELECT public.converse_live_finalize_v1($1,$2,$3)',[id(11),'x',0]),e=>e.code==='42501');
  }
  await assert.rejects(f.as('service_role','UPDATE public.converse_live_pilot_users_v1 SET enabled=true'),e=>e.code==='42501');
  const r=(await f.db.query("SELECT relrowsecurity AS enabled FROM pg_class WHERE relname IN ('converse_live_pilot_users_v1','converse_live_leases_v1')")).rows;
  assert.equal(r.length,2);assert(r.every(x=>x.enabled));
 }finally{await f.db.close();}
});
test('reserves budget before provider opens; duplicate and simultaneous starts fail closed',async()=>{
 const f=await fixture();try{
  await f.enable(A,B);
  const q=await f.reserve(A,id(11));
  assert.equal(q.allowed,true);assert.equal(q.session_seconds,90);assert.equal(q.reserved_seconds,105);
  assert.equal(q.user_remaining_seconds,3495);assert.equal(q.pilot_remaining_seconds,495);
  assert.equal((await f.reserve(A,id(11))).code,'duplicate_request');
  assert.equal((await f.reserve(A,id(12))).code,'pilot_session_unconfirmed');
  assert.equal((await f.reserve(B,id(13))).code,'pilot_session_unconfirmed');
  // A client disconnect or an expired local timer is not proof of provider closure.
  await f.db.query("UPDATE public.converse_live_leases_v1 SET created_at=created_at-interval '1 hour',stop_at=stop_at-interval '1 hour' WHERE id=$1",[id(11)]);
  assert.equal((await f.reserve(B,id(14))).code,'pilot_session_unconfirmed');
  const b=await f.bind(id(11),'provider-1');assert.equal(b.ok,true);assert.equal(b.may_stream,false);
  assert.equal((await f.bind(id(11),'provider-1')).may_stream,false);
  assert.equal((await f.reserve(B,id(15))).code,'pilot_session_unconfirmed');
 }finally{await f.db.close();}
});
test('only the bound provider closure reconciles exact rounded usage; finalization idempotent',async()=>{
 const f=await fixture();try{
  await f.enable(A);
  await f.reserve(A,id(11));
  assert.equal((await f.finish(id(11),'provider-1',0)).code,'provider_mismatch');
  assert.equal((await f.bind(id(11),'provider-1')).may_stream,true);
  assert.equal((await f.bind(id(11),'provider-2')).ok,false);
  assert.equal((await f.finish(id(11),'wrong',0)).code,'provider_mismatch');
  assert.equal((await f.finish(id(11),'provider-1',-1)).code,'invalid_usage');
  assert.equal((await f.finish(id(11),'provider-1',86401)).code,'invalid_usage');
  const r=await f.finish(id(11),'provider-1',75.2);assert.deepEqual(r,{ok:true,charged_seconds:76,overrun:false});
  assert.equal((await f.finish(id(11),'provider-1',75.2)).ok,true);
  assert.equal((await f.finish(id(11),'provider-1',10)).ok,false);
  assert.equal((await f.reserve(A,id(11))).code,'duplicate_request');
  assert.equal((await f.reserve(A,id(12))).pilot_remaining_seconds,419);
 }finally{await f.db.close();}
});
test('global pilot budget is shared, final session shrinks to remaining budget',async()=>{
 const f=await fixture();try{
  await f.enable(A,B);
  for(let i=0;i<6;i++){
   assert.equal((await f.reserve(i%2===0?A:B,id(11+i))).reserved_seconds,105);
   await f.close(id(11+i),'provider-'+i,90);
  }
  const q=await f.reserve(B,id(17));assert.equal(q.session_seconds,45);assert.equal(q.reserved_seconds,60);assert.equal(q.pilot_remaining_seconds,0);
  await f.close(id(17),'provider-last',45);
  assert.equal((await f.reserve(A,id(18))).code,'live_allowance_reached');
 }finally{await f.db.close();}
});
test('provider overrun records actual usage and blocks new sessions pending operator review',async()=>{
 const f=await fixture();try{
  await f.enable(A,B);await f.reserve(A,id(11));await f.bind(id(11),'provider-1');
  const q=await f.finish(id(11),'provider-1',198.2);assert.deepEqual(q,{ok:true,charged_seconds:199,overrun:true});
  assert.equal((await f.reserve(B,id(12))).code,'pilot_overrun_review');
 }finally{await f.db.close();}
});
test('account deletion does not erase global charge, and revoked pilot membership blocks streaming',async()=>{
 const f=await fixture();try{
  await f.enable(A,B);await f.reserve(A,id(11));
  await f.db.query('UPDATE public.converse_live_pilot_users_v1 SET enabled=false WHERE user_id=$1',[A]);
  assert.equal((await f.bind(id(11),'provider-1')).may_stream,false);
  assert.equal((await f.finish(id(11),'provider-1',60)).ok,true);
  await f.db.query('DELETE FROM auth.users WHERE id=$1',[A]);
  assert.deepEqual((await f.db.query('SELECT user_id,charged_seconds FROM public.converse_live_leases_v1 WHERE id=$1',[id(11)])).rows,[{user_id:null,charged_seconds:60}]);
  assert.equal((await f.reserve(B,id(12))).pilot_remaining_seconds,435);
 }finally{await f.db.close();}
});
test('missing existing entitlement column permission fails closed, creates no reservation',async()=>{
 const f=await fixture();try{
  await f.enable(A);await f.db.exec('REVOKE SELECT(founder) ON public.billing_entitlements FROM service_role');
  await assert.rejects(f.reserve(A,id(11)),e=>e.code==='42501');
  assert.equal((await f.db.query('SELECT count(*)::int AS n FROM public.converse_live_leases_v1')).rows[0].n,0);
 }finally{await f.db.close();}
});
