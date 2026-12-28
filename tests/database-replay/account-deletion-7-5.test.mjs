import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const sql=await readFile(new URL('../../docs/privacy/phase-7-5-account-deletion-candidate.sql',import.meta.url),'utf8');
const A='00000000-0000-4000-8000-000000000001', B='00000000-0000-4000-8000-000000000002', MISSING='00000000-0000-4000-8000-000000000003';
test('request intake is isolated, authenticated, idempotent and never deletes or changes membership',async()=>{
 const db=new PGlite();await db.waitReady;
 try{
  await db.exec(`
   create role anon nologin nobypassrls;
   create role authenticated nologin nobypassrls;
   create role service_role nologin bypassrls;
   grant usage on schema public to anon,authenticated,service_role;
   create schema auth;
   create table auth.users(id uuid primary key);
   create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
   grant usage on schema auth to anon,authenticated,service_role;
   create table public.billing_entitlements(user_id uuid primary key references auth.users(id) on delete cascade, subscription_status text not null);
   create table public.learner_profiles(user_id uuid primary key references auth.users(id) on delete cascade);
   alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
  `);
  await db.query('insert into auth.users values ($1),($2)',[A,B]);
  await db.query("insert into public.billing_entitlements values ($1,'active'),($2,'active')",[A,B]);
  await db.query('insert into public.learner_profiles values($1),($2)',[A,B]);
  await db.exec(sql);
  async function as(role,owner,query,args=[]){
   await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner||'']);
   await db.exec('set role '+role);
   try{return (await db.query(query,args)).rows;}
   finally{await db.exec('reset role');}
  }
  const status=(owner)=>as('authenticated',owner,'select public.account_deletion_status_v2() as result').then(x=>x[0].result);
  const submit=(owner,confirmation)=>as('authenticated',owner,'select public.submit_account_deletion_request_v2($1,$2) as result',[confirmation,'delete-web-cancel-now-v1']).then(x=>x[0].result);
  await assert.rejects(as('anon',A,"select public.submit_account_deletion_request_v2('DELETE','delete-web-cancel-now-v1')"),e=>e.code==='42501');
  await assert.rejects(as('authenticated',null,'select public.account_deletion_status_v2()'),e=>e.code==='42501');
  await assert.rejects(submit(A,'delete'),e=>e.code==='22023');
  assert.deepEqual(await status(A),{available:false,pending:false,requested_at:null});
  await assert.rejects(submit(A,'DELETE'),e=>e.code==='55000');
  await assert.rejects(as('authenticated',A,'update nahtive_deletion_private.intake_policy set enabled=true'),e=>e.code==='42501');
  await assert.rejects(as('authenticated',A,'insert into public.account_deletion_requests_v1(user_id) values($1)',[A]),e=>e.code==='42501');
  await db.exec('update nahtive_deletion_private.intake_policy set enabled=true');
  assert.deepEqual(await status(A),{available:true,pending:false,requested_at:null});
  await assert.rejects(as('authenticated',A,"select public.submit_account_deletion_request_v2('DELETE','legacy')"),e=>e.code==='22023');
  await assert.rejects(as('authenticated',A,"select public.submit_account_deletion_request_v2('DELETE')"),e=>e.code==='42883');
  const first=await submit(A,'DELETE');assert.equal(first.pending,true);assert.equal((await db.query('select billing_consent_version from public.account_deletion_requests_v1 where user_id=$1',[A])).rows[0].billing_consent_version,'delete-web-cancel-now-v1');assert.ok(Number.isFinite(Date.parse(first.requested_at)));
  assert.deepEqual(await submit(A,'DELETE'),first);
  assert.deepEqual(await status(B),{available:true,pending:false,requested_at:null});
  assert.deepEqual(await as('authenticated',B,'select user_id from public.account_deletion_requests_v1'),[]);
  await assert.rejects(as('authenticated',B,'insert into public.account_deletion_requests_v1(user_id) values($1)',[A]),e=>e.code==='42501');
  await assert.rejects(as('authenticated',B,"insert into public.account_deletion_requests_v1(user_id,requested_at) values($1,'2000-01-01')",[B]),e=>e.code==='42501');
  await assert.rejects(as('authenticated',A,'delete from public.account_deletion_requests_v1'),e=>e.code==='42501');
  await assert.rejects(as('authenticated',A,'update public.account_deletion_requests_v1 set requested_at=now()'),e=>e.code==='42501');
  await assert.rejects(submit(MISSING,'DELETE'),e=>e.code==='23503');
  assert.equal((await as('service_role',null,'select user_id from public.account_deletion_requests_v1')).length,1);
  assert.equal((await db.query('select * from auth.users')).rows.length,2);
  assert.equal((await db.query("select * from public.billing_entitlements where subscription_status='active'")).rows.length,2);
  assert.equal((await db.query('select * from public.learner_profiles')).rows.length,2);
  // Fixture only: independent administrator's actual Auth deletion cascades the pending queue entry.
  await db.query('delete from auth.users where id=$1',[A]);
  assert.equal((await as('service_role',null,'select user_id from public.account_deletion_requests_v1')).length,0);
  assert.equal((await db.query('select * from auth.users')).rows.length,1);
 }finally{await db.close();}
});
