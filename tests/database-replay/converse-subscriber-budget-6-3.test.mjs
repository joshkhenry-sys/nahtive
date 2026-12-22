import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const baseline=await readFile(new URL('../../supabase/migrations/20261221202800_converse_live_pilot_edge_budget.sql',import.meta.url),'utf8');
const candidate=await readFile(new URL('../../docs/reliability/phase-6-3-subscriber-budget-candidate.sql',import.meta.url),'utf8');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const A=id(1),B=id(2),FREE=id(3),FOUNDER=id(4);
async function fixture(run){
 const db=new PGlite();await db.waitReady;
 try{
 await db.exec(`
 CREATE ROLE anon NOLOGIN NOBYPASSRLS;
 CREATE ROLE authenticated NOLOGIN NOBYPASSRLS;
 CREATE ROLE service_role NOLOGIN BYPASSRLS;
 GRANT USAGE ON SCHEMA public TO anon,authenticated,service_role;
 CREATE SCHEMA auth;
 CREATE TABLE auth.users(id uuid PRIMARY KEY);
 CREATE TABLE public.billing_entitlements(user_id uuid PRIMARY KEY, founder boolean NOT NULL DEFAULT false, subscription_status text NOT NULL);
 GRANT SELECT (user_id, founder, subscription_status) ON public.billing_entitlements TO service_role;
 `);
 await db.query('INSERT INTO auth.users(id) VALUES ($1),($2),($3),($4)',[A,B,FREE,FOUNDER]);
 await db.query("INSERT INTO public.billing_entitlements VALUES ($1,false,'active'),($2,false,'active'),($3,false,'none'),($4,true,'none')",[A,B,FREE,FOUNDER]);
 await db.exec(baseline);
 await db.query('INSERT INTO public.converse_live_pilot_users_v1(user_id,enabled) VALUES ($1,true)',[FOUNDER]);
 await db.exec(candidate);
 async function as(role,sql,args=[]){await db.exec('SET ROLE '+role);try{return(await db.query(sql,args)).rows;}finally{await db.exec('RESET ROLE');}}
 const call=async(name,args=[])=>(await as('service_role','SELECT public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') AS result',args))[0].result;
 const reserve=(u,l)=>call('converse_live_reserve_v3',[u,l]),pilot=(u,l)=>call('converse_live_reserve_v1',[u,l]),bind=(l,p)=>call('converse_live_bind_v3',[l,p]),finalize=(l,p,s)=>call('converse_live_finalize_v1',[l,p,s]);
 const enable=async(...users)=>{await db.exec('UPDATE public.converse_live_subscriber_policy_v3 SET enabled=true');for(const user of users)await db.query('INSERT INTO public.converse_live_subscriber_users_v3(user_id,enabled) VALUES($1,true)',[user]);};
 const close=async(l,p,s)=>{assert.equal((await bind(l,p)).may_stream,true);assert.equal((await finalize(l,p,s)).ok,true);};
 await run({db,as,call,reserve,pilot,bind,finalize,enable,close,status:()=>call('converse_live_rollout_status_v3')});
 }finally{await db.close();}
}
test('disabled by default and independently requires paid membership; founder pilot remains unchanged',()=>fixture(async f=>{
 assert.equal((await f.reserve(A,id(10))).code,'subscriber_rollout_disabled');
 assert.equal((await f.status()).enabled,false);assert.equal((await f.status()).monthly_shared_seconds,600);assert.equal((await f.status()).enabled_paid_subscribers,0);
 await f.enable(A,FREE,FOUNDER);
 assert.equal((await f.reserve(B,id(11))).code,'subscriber_not_enabled');
 assert.equal((await f.reserve(FREE,id(12))).code,'subscriber_not_enabled');
 assert.equal((await f.reserve(FOUNDER,id(13))).code,'subscriber_not_enabled');
 assert.equal((await f.pilot(A,id(14))).code,'pilot_not_enabled');
 const p=await f.pilot(FOUNDER,id(15));assert.equal(p.allowed,true);assert.equal(p.session_seconds,90);assert.equal(p.pilot_remaining_seconds,495);
}));
test('clients cannot execute spending RPCs, inspect global readiness, or alter policy; service role cannot enroll itself',()=>fixture(async f=>{
 for(const role of ['anon','authenticated']){
  for(const [sql,args] of [['SELECT public.converse_live_reserve_v3($1,$2)',[A,id(10)]],['SELECT public.converse_live_bind_v3($1,$2)',[id(10),'fake']],['SELECT public.converse_live_rollout_status_v3()',[]],['SELECT * FROM public.converse_live_subscriber_policy_v3',[]],['SELECT * FROM public.converse_live_subscriber_users_v3',[]]])await assert.rejects(f.as(role,sql,args),e=>e.code==='42501');
 }
 await assert.rejects(f.as('service_role','UPDATE public.converse_live_subscriber_policy_v3 SET enabled=true'),e=>e.code==='42501');
 await assert.rejects(f.as('service_role','INSERT INTO public.converse_live_subscriber_users_v3 VALUES ($1,true)',[A]),e=>e.code==='42501');
 const r=(await f.db.query("SELECT relrowsecurity FROM pg_class WHERE relname IN ('converse_live_subscriber_policy_v3','converse_live_subscriber_users_v3')")).rows;assert.equal(r.length,2);assert(r.every(x=>x.relrowsecurity));
}));
test('reserves 15 seconds overhead, shares the founder ledger, refuses duplicate/global concurrent leases',()=>fixture(async f=>{
 await f.enable(A,B);
 const q=await f.reserve(A,id(10));assert.equal(q.allowed,true);assert.equal(q.budget_scope,'subscriber');assert.equal(q.session_seconds,90);assert.equal(q.reserved_seconds,105);assert.equal(q.user_remaining_seconds,3495);assert.equal(q.shared_remaining_seconds,495);
 assert.equal((await f.status()).reserved_seconds,105);assert.equal((await f.status()).unresolved,1);
 assert.equal((await f.reserve(A,id(10))).code,'duplicate_request');
 assert.equal((await f.reserve(A,id(11))).code,'pilot_session_unconfirmed');assert.equal((await f.reserve(B,id(12))).code,'pilot_session_unconfirmed');assert.equal((await f.pilot(FOUNDER,id(13))).code,'pilot_session_unconfirmed');
 await f.close(id(10),'v3-10',74.2);const r=await f.status();assert.equal(r.confirmed_seconds,75);assert.equal(r.reserved_seconds,0);assert.equal(r.shared_remaining_seconds,525);
 const p=await f.pilot(FOUNDER,id(14));assert.equal(p.pilot_remaining_seconds,420);
}));
test('per-user and global monthly ceilings shrink the last session and reject further starts',()=>fixture(async f=>{
 await f.enable(A,B);
 await f.db.exec('UPDATE public.converse_live_subscriber_policy_v3 SET monthly_user_seconds=600,monthly_shared_seconds=900');
 for(let n=0;n<6;n++){assert.equal((await f.reserve(A,id(20+n))).session_seconds,90);await f.close(id(20+n),'user-a-'+n,90);}
 const last=await f.reserve(A,id(26));assert.equal(last.session_seconds,45);assert.equal(last.reserved_seconds,60);
 await f.close(id(26),'user-a-last',45);assert.equal((await f.reserve(A,id(27))).code,'live_allowance_reached');
 for(let n=0;n<3;n++){assert.equal((await f.reserve(B,id(30+n))).session_seconds,90);await f.close(id(30+n),'user-b-'+n,90);}
 const q=await f.reserve(B,id(33));assert.equal(q.session_seconds,30);assert.equal(q.reserved_seconds,45);assert.equal(q.shared_remaining_seconds,0);
 await f.close(id(33),'user-b-last',30);assert.equal((await f.reserve(B,id(34))).code,'live_allowance_reached');assert.equal((await f.status()).confirmed_seconds,885);
}));
test('subscription revocation or kill switch before bind records provider for settlement but prevents streaming',()=>fixture(async f=>{
 await f.enable(A,B);await f.reserve(A,id(10));await f.db.query("UPDATE public.billing_entitlements SET subscription_status='canceled' WHERE user_id=$1",[A]);
 const b=await f.bind(id(10),'late-provider');assert.equal(b.ok,true);assert.equal(b.may_stream,false);
 assert.equal((await f.finalize(id(10),'wrong',0)).ok,false);assert.equal((await f.finalize(id(10),'late-provider',2)).ok,true);
 await f.reserve(B,id(11));await f.db.exec('UPDATE public.converse_live_subscriber_policy_v3 SET enabled=false');assert.equal((await f.bind(id(11),'disabled-provider')).may_stream,false);assert.equal((await f.finalize(id(11),'disabled-provider',1)).ok,true);assert.equal((await f.reserve(B,id(12))).code,'subscriber_rollout_disabled');
}));
test('provider-confirmed overrun is recorded and pauses both rollout and founder starts; expired unconfirmed never releases',()=>fixture(async f=>{
 await f.enable(A,B);await f.reserve(A,id(10));
 await f.db.query("UPDATE public.converse_live_leases_v1 SET created_at=created_at-interval '1 hour',stop_at=stop_at-interval '1 hour' WHERE id=$1",[id(10)]);
 assert.equal((await f.reserve(B,id(11))).code,'pilot_session_unconfirmed');
 assert.equal((await f.bind(id(10),'late')).may_stream,false);const r=await f.finalize(id(10),'late',105.1);assert.deepEqual(r,{ok:true,charged_seconds:106,overrun:true});
 assert.equal((await f.status()).overruns,1);assert.equal((await f.reserve(B,id(12))).code,'pilot_overrun_review');assert.equal((await f.pilot(FOUNDER,id(13))).code,'pilot_overrun_review');
}));
test('v3 binding cannot claim a v1 founder lease',()=>fixture(async f=>{
 await f.enable(A);await f.pilot(FOUNDER,id(10));assert.equal((await f.bind(id(10),'subscriber-claim')).code,'lease_unknown');
 assert.equal((await f.call('converse_live_bind_v1',[id(10),'founder'])).may_stream,true);
}));
