import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {buildReport} from '../../scripts/operations/converse-report.mjs';
import {PGlite} from '@electric-sql/pglite';
const baseline=await readFile(new URL('../../supabase/migrations/20261221202800_converse_live_pilot_edge_budget.sql',import.meta.url),'utf8');
const candidate=await readFile(new URL('../../docs/reliability/phase-6-3-subscriber-budget-candidate.sql',import.meta.url),'utf8');
const v4=await readFile(new URL('../../docs/reliability/phase-6-5-concurrent-budget-candidate.sql',import.meta.url),'utf8');
const v5=await readFile(new URL('../../docs/reliability/phase-6-6-operations-candidate.sql',import.meta.url),'utf8');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const A=id(1),B=id(2),FREE=id(3),FOUNDER=id(4),C=id(5),D=id(6),E=id(7),F=id(8);
async function fixture(run,{pendingBeforeMigration=false}={}){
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
 await db.query('INSERT INTO auth.users(id) VALUES ($1),($2),($3),($4),($5),($6),($7),($8)',[A,B,FREE,FOUNDER,C,D,E,F]);
 await db.query("INSERT INTO public.billing_entitlements VALUES ($1,false,'active'),($2,false,'active'),($3,false,'none'),($4,true,'none'),($5,false,'active'),($6,false,'active'),($7,false,'active'),($8,false,'active')",[A,B,FREE,FOUNDER,C,D,E,F]);
 await db.exec(baseline);
 await db.query('INSERT INTO public.converse_live_pilot_users_v1(user_id,enabled) VALUES ($1,true)',[FOUNDER]);
 await db.exec(candidate);
 async function as(role,sql,args=[]){await db.exec('SET ROLE '+role);try{return(await db.query(sql,args)).rows;}finally{await db.exec('RESET ROLE');}}
 const call=async(name,args=[])=>(await as('service_role','SELECT public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') AS result',args))[0].result;
 if(pendingBeforeMigration){await call('converse_live_reserve_v1',[FOUNDER,id(99)]);await assert.rejects(db.exec(v4),/Resolve all existing voice leases/);await db.exec('ROLLBACK');return;}
 await db.exec(v4);await db.exec(v5);
 const reserve=(u,l)=>call('converse_live_reserve_v4',[u,l]),pilot=(u,l)=>call('converse_live_reserve_v1',[u,l]),bind=(l,p)=>call('converse_live_bind_v4',[l,p]),finalize=(l,p,s)=>call('converse_live_finalize_v1',[l,p,s]);
 const enable=async(...users)=>{await db.exec('UPDATE public.converse_live_subscriber_policy_v3 SET enabled=true');for(const user of users)await db.query('INSERT INTO public.converse_live_subscriber_users_v3(user_id,enabled) VALUES($1,true)',[user]);};
 const close=async(l,p,s)=>{assert.equal((await bind(l,p)).may_stream,true);assert.equal((await finalize(l,p,s)).ok,true);};
 await run({db,as,call,reserve,pilot,bind,finalize,enable,close,snapshot:()=>call('converse_live_operations_snapshot_v5'),status:()=>call('converse_live_rollout_status_v4'),legacy:(u,l)=>call('converse_live_reserve_v3',[u,l]),mark:l=>call('converse_live_mark_unconfirmed_v4',[l]),cap:n=>db.query('UPDATE public.converse_live_subscriber_policy_v3 SET max_parallel_sessions=$1',[n])});
 }finally{await db.close();}
}
test('operations snapshot is disabled by default, read-only, and service-only',()=>fixture(async f=>{
 const s=await f.snapshot();
 assert.equal(s.schema_version,5);assert.equal(s.subscriber_enabled,false);assert.equal(s.max_parallel_sessions,1);
 assert.equal(s.shared_remaining_seconds,600);assert.equal(s.founder_remaining_seconds,600);assert.equal(s.pending_total,0);
 assert.equal(s.confirmed_seconds,0);assert.equal(s.reserved_seconds,0);assert.equal(s.enabled_paid_subscribers,0);assert.equal(buildReport(s).health,'no_detected_blockers');
 for(const role of ['anon','authenticated'])await assert.rejects(f.as(role,'SELECT public.converse_live_operations_snapshot_v5()'),e=>e.code==='42501');
 await f.db.exec('BEGIN READ ONLY');try{assert.equal((await f.snapshot()).schema_version,5);}finally{await f.db.exec('ROLLBACK');}
}));
test('shared and subscriber usage distinguish actual charges, starting, bound and uncertain leases without identities',()=>fixture(async f=>{
 await f.enable(A,B,C);await f.cap(3);
 await f.pilot(FOUNDER,id(19));await f.call('converse_live_bind_v1',[id(19),'private-founder-provider']);await f.finalize(id(19),'private-founder-provider',20);
 await f.reserve(A,id(10));await f.reserve(B,id(11));await f.reserve(C,id(12));
 await f.bind(id(10),'private-a');await f.bind(id(11),'private-b');await f.mark(id(11));
 const s=await f.snapshot();
 assert.equal(s.confirmed_seconds,20);assert.equal(s.subscriber_confirmed_seconds,0);assert.equal(s.reserved_seconds,315);assert.equal(s.subscriber_reserved_seconds,315);
 assert.equal(s.shared_remaining_seconds,265);assert.equal(s.pending_total,3);assert.equal(s.fresh_starting,1);assert.equal(s.fresh_bound,1);assert.equal(s.uncertain_pending,1);assert.equal(s.enabled_paid_subscribers,3);
 assert(!JSON.stringify(s).includes(A));assert(!JSON.stringify(s).includes(id(10)));assert(!JSON.stringify(s).includes('private-'));
 await f.finalize(id(10),'private-a',50);await f.finalize(id(11),'private-b',106);
 const t=await f.snapshot();assert.equal(t.confirmed_seconds,176);assert.equal(t.subscriber_confirmed_seconds,156);assert.equal(t.reserved_seconds,105);
 assert.equal(t.overruns_all_time,1);assert.equal(t.overrun_seconds_month,1);assert.equal(t.confirmed_sessions_month,3);
}));
test('old-month and expired leases remain visible even if current-month usage is zero',()=>fixture(async f=>{
 await f.enable(A);await f.reserve(A,id(10));
 await f.db.query("UPDATE public.converse_live_leases_v1 SET budget_month=(date_trunc('month',now() at time zone 'UTC')-interval '1 month')::date,created_at=created_at-interval '1 month',stop_at=stop_at-interval '1 month' WHERE id=$1",[id(10)]);
 const s=await f.snapshot();assert.equal(s.pending_total,1);assert.equal(s.prior_month_pending,1);assert.equal(s.uncertain_pending,1);
 assert.equal(s.reserved_seconds,0);assert.equal(s.shared_remaining_seconds,600);assert(s.oldest_pending_seconds>86400);assert.equal(buildReport(s).health,'blocked');
}));
