import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const load=n=>readFile(new URL('../../docs/privacy/phase-7-5-'+n+'.sql',import.meta.url),'utf8');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),A=id(1),B=id(2);
test('only claimed, settled owner leases are anonymized; cost totals and unrelated accounts are unchanged',async()=>{
 const db=new PGlite();await db.waitReady;
 try{
 await db.exec(`create role anon nologin nobypassrls;create role authenticated nologin nobypassrls;create role service_role nologin bypassrls;
 create schema auth;create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth,public to anon,authenticated,service_role;
 alter default privileges in schema public grant all on tables to service_role;
 create table public.billing_entitlements(user_id uuid,founder boolean,subscription_status text);
 create table auth.sessions(user_id uuid);create table auth.refresh_tokens(user_id text);
 create table public.converse_live_leases_v1(
  id uuid primary key,user_id uuid references auth.users(id) on delete set null,budget_month date not null,
  created_at timestamptz not null,stop_at timestamptz not null,session_seconds int not null,reserved_seconds int not null,
  charged_seconds int not null,state text not null,provider_session_id text unique,closed_at timestamptz,
  uncertain_at timestamptz,subscriber_v3 boolean not null default true,
  constraint converse_live_leases_v1_check2 check ((state='reserved' and provider_session_id is null and closed_at is null and charged_seconds=reserved_seconds) or (state='bound' and provider_session_id is not null and closed_at is null and charged_seconds=reserved_seconds) or (state='closed' and provider_session_id is not null and closed_at is not null)),
  check(stop_at=created_at+session_seconds*interval '1 second'),check(reserved_seconds=session_seconds+15)
 );`);
 await db.query('insert into auth.users values($1),($2)',[A,B]);
 await db.exec(await load('account-deletion-candidate'));await db.exec(await load('account-deletion-worker-candidate'));
 await db.exec(await load('runtime-policy'));
 // Fixture models the already-deployed owner-controlled runtime switch.
 await db.exec("create function nahtive_deletion_private.runtime_ready() returns boolean language sql stable as $$select exists(select 1 from public.account_deletion_worker_policy_v1 where singleton and enabled) and exists(select 1 from nahtive_deletion_private.runtime_policy where singleton and retention_reviewed and retention_disclosed and provider_admissions_verified and billing_admission_verified and native_store_disabled)$$");
 await db.exec(await load('converse-lease-cleanup'));
 const add=(n,owner,state='closed',uncertain=false)=>db.query("insert into public.converse_live_leases_v1(id,user_id,budget_month,created_at,stop_at,session_seconds,reserved_seconds,charged_seconds,state,provider_session_id,closed_at,uncertain_at) values($1,$2,'2026-12-01',now()-interval '30 minutes',now()-interval '29 minutes',60,75,$3,$4,$5,case when $4='closed' then now()-interval '29 minutes' else null end,case when $6 then now()-interval '28 minutes' else null end)",[id(n),owner,state==='closed'?80:75,state,'provider-'+n,uncertain]);
 await add(11,A);await add(12,A,'bound');await add(13,B);await add(14,A,'closed',true);
 await db.query("insert into public.account_deletion_requests_v1(user_id,requested_at,billing_consent_version) values($1,now()-interval '15 minutes','delete-web-cancel-now-v1')",[A]);
 await db.exec('update public.account_deletion_worker_policy_v1 set enabled=true');
 const j=(await db.query('select public.claim_account_deletion_job_v1() as j')).rows[0].j;
 const clean=async(claim=j.claim_token)=>(await db.query('select public.clean_account_deletion_converse_v1($1,$2) as r',[j.job_id,claim])).rows[0].r;
 assert.equal(await clean(),null);
 await db.exec("update nahtive_deletion_private.runtime_policy set billing_admission_verified=true,native_store_disabled=true,provider_admissions_verified=true,retention_reviewed=true,retention_disclosed=true");
 assert.equal(await clean(),null);
 await db.exec('update public.account_deletion_jobs_v1 set billing_verified_at=now()');
 assert.equal(await clean(B),null);assert.equal(await clean(),null);
 await db.query("update public.converse_live_leases_v1 set state='closed',closed_at=now()-interval '29 minutes' where id=$1",[id(12)]);
 assert.equal(await clean(),null);
 await db.query("update public.converse_live_leases_v1 set uncertain_at=null where id=$1",[id(14)]);
 const before=(await db.query('select sum(charged_seconds)::int as charged,sum(reserved_seconds)::int as reserved,count(*)::int as sessions,count(*) filter(where charged_seconds>reserved_seconds)::int as overruns from public.converse_live_leases_v1')).rows[0];
 assert.deepEqual(await clean(),{owner:A,jobId:j.job_id,settledLeasesAnonymized:3,converseResidualCleared:true});
 const after=(await db.query('select sum(charged_seconds)::int as charged,sum(reserved_seconds)::int as reserved,count(*)::int as sessions,count(*) filter(where charged_seconds>reserved_seconds)::int as overruns from public.converse_live_leases_v1')).rows[0];
 assert.deepEqual(after,before);
 assert.equal((await db.query("select count(*)::int as n from public.converse_live_leases_v1 where deletion_anonymized and user_id is null and provider_session_id is null and created_at=(budget_month::timestamp at time zone 'UTC') and closed_at=stop_at")).rows[0].n,3);
 assert.equal((await db.query("select count(*)::int as n from public.converse_live_leases_v1 where id in ($1,$2,$3)",[id(11),id(12),id(14)])).rows[0].n,0);
 assert.equal((await db.query("select provider_session_id from public.converse_live_leases_v1 where user_id=$1",[B])).rows[0].provider_session_id,'provider-13');
 assert.equal((await clean()).settledLeasesAnonymized,0);
 await db.exec('set role authenticated');try{await assert.rejects(db.query('select public.clean_account_deletion_converse_v1($1,$2)',[j.job_id,j.claim_token]),e=>e.code==='42501');}finally{await db.exec('reset role');}
 }finally{await db.close();}
});
