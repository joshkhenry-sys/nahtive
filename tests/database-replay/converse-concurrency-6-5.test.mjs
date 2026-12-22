import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const baseline=await readFile(new URL('../../supabase/migrations/20261221202800_converse_live_pilot_edge_budget.sql',import.meta.url),'utf8');
const candidate=await readFile(new URL('../../docs/reliability/phase-6-3-subscriber-budget-candidate.sql',import.meta.url),'utf8');
const v4=await readFile(new URL('../../docs/reliability/phase-6-5-concurrent-budget-candidate.sql',import.meta.url),'utf8');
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
 await db.exec(v4);
 const reserve=(u,l)=>call('converse_live_reserve_v4',[u,l]),pilot=(u,l)=>call('converse_live_reserve_v1',[u,l]),bind=(l,p)=>call('converse_live_bind_v4',[l,p]),finalize=(l,p,s)=>call('converse_live_finalize_v1',[l,p,s]);
 const enable=async(...users)=>{await db.exec('UPDATE public.converse_live_subscriber_policy_v3 SET enabled=true');for(const user of users)await db.query('INSERT INTO public.converse_live_subscriber_users_v3(user_id,enabled) VALUES($1,true)',[user]);};
 const close=async(l,p,s)=>{assert.equal((await bind(l,p)).may_stream,true);assert.equal((await finalize(l,p,s)).ok,true);};
 await run({db,as,call,reserve,pilot,bind,finalize,enable,close,status:()=>call('converse_live_rollout_status_v4'),legacy:(u,l)=>call('converse_live_reserve_v3',[u,l]),mark:l=>call('converse_live_mark_unconfirmed_v4',[l]),cap:n=>db.query('UPDATE public.converse_live_subscriber_policy_v3 SET max_parallel_sessions=$1',[n])});
 }finally{await db.close();}
}
test('disabled by default; capacity defaults to one and requires paid enrollment',()=>fixture(async f=>{
 assert.equal((await f.reserve(A,id(10))).code,'subscriber_rollout_disabled');
 assert.equal((await f.status()).max_parallel_sessions,1);
 await f.enable(A,B,FREE,FOUNDER);
 assert.equal((await f.reserve(FREE,id(12))).code,'subscriber_not_enabled');
 assert.equal((await f.reserve(FOUNDER,id(13))).code,'subscriber_not_enabled');
 assert.equal((await f.reserve(A,id(10))).allowed,true);
 assert.equal((await f.reserve(B,id(11))).code,'subscriber_capacity_reached');
 assert.equal((await f.reserve(A,id(12))).code,'subscriber_session_active');
 await assert.rejects(f.cap(6),e=>e.code==='23514');
}));
test('three distinct live leases, no double sessions or mixed legacy access; release only with confirmed closure',()=>fixture(async f=>{
 await f.enable(A,B,C,D);await f.cap(3);
 for(const [u,l] of [[A,id(10)],[B,id(11)],[C,id(12)]])assert.equal((await f.reserve(u,l)).reserved_seconds,105);
 assert.equal((await f.status()).reserved_seconds,315);
 assert.equal((await f.status()).pending_v4,3);assert.equal((await f.status()).uncertain_pending,0);
 assert.equal((await f.reserve(A,id(14))).code,'subscriber_session_active');
 assert.equal((await f.reserve(D,id(15))).code,'subscriber_capacity_reached');
 assert.equal((await f.pilot(FOUNDER,id(16))).code,'pilot_session_unconfirmed');
 assert.equal((await f.legacy(D,id(17))).code,'pilot_session_unconfirmed');
 assert.equal((await f.call('converse_live_bind_v3',[id(10),'wrong-gateway'])).code,'lease_unknown');
 await f.close(id(10),'a',74.2);
 assert.equal((await f.status()).confirmed_seconds,75);
 assert.equal((await f.status()).reserved_seconds,210);
 assert.equal((await f.reserve(D,id(15))).allowed,true);
 assert.equal((await f.status()).shared_remaining_seconds,210);
}));
test('all active reservations share the 600-second ceiling including overhead',()=>fixture(async f=>{
 await f.enable(A,B,C,D,E,F);await f.cap(5);
 for(const [i,u] of [A,B,C,D,E].entries())assert.equal((await f.reserve(u,id(10+i))).reserved_seconds,105);
 await f.close(id(10),'a',90);
 assert.equal((await f.status()).shared_remaining_seconds,90);
 const r=await f.reserve(F,id(15));assert.equal(r.session_seconds,75);assert.equal(r.reserved_seconds,90);
 assert.equal((await f.status()).shared_remaining_seconds,0);
 assert.equal((await f.status()).reserved_seconds,510);
 await f.close(id(11),'b',90);
 assert.equal((await f.reserve(A,id(16))).code,'live_allowance_reached');
 assert.equal((await f.status()).confirmed_seconds,180);
}));
test('explicit uncertainty retains the charge and pauses admissions until provider closure',()=>fixture(async f=>{
 await f.enable(A,B,C);await f.cap(3);
 await f.reserve(A,id(10));await f.reserve(B,id(11));
 assert.equal((await f.bind(id(10),'a')).may_stream,true);
 assert.equal((await f.mark(id(10))).recorded,true);
 assert.equal((await f.mark(id(10))).recorded,true);
 assert.equal((await f.status()).uncertain_pending,1);
 assert.equal((await f.status()).reserved_seconds,210);
 assert.equal((await f.reserve(C,id(12))).code,'pilot_session_unconfirmed');
 assert.equal((await f.bind(id(11),'b')).may_stream,false);
 assert.equal((await f.finalize(id(10),'wrong',0)).ok,false);
 assert.equal((await f.finalize(id(10),'a',30)).ok,true);
 assert.equal((await f.mark(id(10))).code,'already_closed');
 assert.equal((await f.status()).uncertain_pending,0);
 assert.equal((await f.reserve(C,id(12))).allowed,true);
 assert.equal((await f.status()).reserved_seconds,210);
}));
test('expired or deleted-account pending leases prohibit admission; actual overrun pauses all new starts',()=>fixture(async f=>{
 await f.enable(A,B,C);await f.cap(3);
 await f.reserve(A,id(10));await f.reserve(B,id(11));
 await f.db.query("UPDATE public.converse_live_leases_v1 SET created_at=created_at-interval '1 hour',stop_at=stop_at-interval '1 hour' WHERE id=$1",[id(10)]);
 assert.equal((await f.reserve(C,id(12))).code,'pilot_session_unconfirmed');
 assert.equal((await f.bind(id(10),'a')).may_stream,false);
 assert.equal((await f.finalize(id(10),'a',20)).ok,true);
 await f.db.query('DELETE FROM auth.users WHERE id=$1',[B]);
 assert.equal((await f.reserve(C,id(12))).code,'pilot_session_unconfirmed');
 assert.equal((await f.status()).uncertain_pending,1);
 assert.equal((await f.bind(id(11),'b')).may_stream,false);
 assert.equal((await f.finalize(id(11),'b',106)).overrun,true);
 assert.equal((await f.reserve(C,id(12))).code,'pilot_overrun_review');
 assert.equal((await f.pilot(FOUNDER,id(13))).code,'pilot_overrun_review');
}));
test('legacy session remains exclusive; policy and new RPCs are inaccessible to app clients',()=>fixture(async f=>{
 await f.enable(A,B);await f.cap(3);await f.legacy(A,id(10));
 assert.equal((await f.reserve(B,id(11))).code,'pilot_session_unconfirmed');
 assert.equal((await f.bind(id(10),'v4')).code,'lease_unknown');
 for(const role of ['anon','authenticated'])for(const [sql,args] of [['SELECT public.converse_live_reserve_v4($1,$2)',[B,id(11)]],['SELECT public.converse_live_bind_v4($1,$2)',[id(10),'x']],['SELECT public.converse_live_mark_unconfirmed_v4($1)',[id(10)]],['SELECT public.converse_live_rollout_status_v4()',[]]])await assert.rejects(f.as(role,sql,args),e=>e.code==='42501');
 await assert.rejects(f.as('service_role','UPDATE public.converse_live_subscriber_policy_v3 SET max_parallel_sessions=5'),e=>e.code==='42501');
}));
test('review candidate refuses schema changes with unresolved existing leases',()=>fixture(()=>{},{pendingBeforeMigration:true}));
