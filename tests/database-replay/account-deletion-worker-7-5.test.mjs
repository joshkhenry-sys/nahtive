import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const intake=await readFile(new URL('../../docs/privacy/phase-7-5-account-deletion-candidate.sql',import.meta.url),'utf8');
const worker=await readFile(new URL('../../docs/privacy/phase-7-5-account-deletion-worker-candidate.sql',import.meta.url),'utf8');
const A='00000000-0000-4000-8000-000000000001', B='00000000-0000-4000-8000-000000000002', C='00000000-0000-4000-8000-000000000003';
test('durable queue claims only explicit requests, policy defaults disabled, roles isolated, stages fenced and notification survives deletion',async()=>{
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
   alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
   create table public.billing_entitlements(user_id uuid primary key references auth.users(id) on delete cascade,subscription_status text not null);
  `);
  await db.query('insert into auth.users values ($1),($2)',[A,B]);
  await db.query("insert into public.billing_entitlements values($1,'none'),($2,'canceled')",[A,B]);
  await db.exec(intake);await db.exec(worker);
  await db.exec('update nahtive_deletion_private.intake_policy set enabled=true');
  async function as(role,owner,query,args=[]){
   await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner||'']);
   await db.exec('set role '+role);
   try{return (await db.query(query,args)).rows;}finally{await db.exec('reset role');}
  }
  const rpc=async(name,args=[])=> (await as('service_role',null,'select public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') as out',args))[0].out;
  await as('authenticated',A,"select public.submit_account_deletion_request_v2('DELETE','delete-web-cancel-now-v1')");
  assert.equal(await rpc('claim_account_deletion_job_v1'),null);
  await assert.rejects(as('authenticated',A,'select public.claim_account_deletion_job_v1()'),e=>e.code==='42501');
  await assert.rejects(as('authenticated',A,'select * from public.account_deletion_jobs_v1'),e=>e.code==='42501');
  await assert.rejects(as('service_role',null,'update public.account_deletion_worker_policy_v1 set enabled=true'),e=>e.code==='42501');
  await db.exec('update public.account_deletion_worker_policy_v1 set enabled=true');
  let job=await rpc('claim_account_deletion_job_v1');assert.equal(job.user_id,A);assert.equal(job.phase,'preflight');
  assert.equal(await rpc('claim_account_deletion_job_v1'),null);
  assert.equal(await rpc('advance_account_deletion_job_v1',[job.job_id,C,'preflight','ready_to_delete','test@example.invalid']),false);
  assert.equal(await rpc('advance_account_deletion_job_v1',[job.job_id,job.claim_token,'preflight','verified','test@example.invalid']),false);
  assert.equal(await rpc('advance_account_deletion_job_v1',[job.job_id,job.claim_token,'preflight','ready_to_delete','test@example.invalid']),true);
  const old=job.claim_token;job=await rpc('claim_account_deletion_job_v1');assert.equal(job.phase,'ready_to_delete');
  assert.equal(await rpc('advance_account_deletion_job_v1',[job.job_id,job.claim_token,'ready_to_delete','identity_removed',null]),false);assert.notEqual(job.claim_token,old);
  assert.equal(await rpc('advance_account_deletion_job_v1',[job.job_id,old,'ready_to_delete','identity_removed',null]),false);
  // In-memory fixture only: simulate trusted adapter's hard Auth deletion.
  await db.query('delete from auth.users where id=$1',[A]);
  assert.equal(await rpc('advance_account_deletion_job_v1',[job.job_id,job.claim_token,'ready_to_delete','identity_removed',null]),true);
  job=await rpc('claim_account_deletion_job_v1');assert.equal(job.completion_email,'test@example.invalid');assert.equal(job.phase,'identity_removed');
  assert.equal(await rpc('advance_account_deletion_job_v1',[job.job_id,job.claim_token,'identity_removed','verified',null]),true);
  job=await rpc('claim_account_deletion_job_v1');
  assert.equal(await rpc('finish_account_deletion_job_v1',[job.job_id,job.claim_token]),false);
  assert.ok(await rpc('begin_account_deletion_email_v1',[job.job_id,job.claim_token]));
  assert.equal(await rpc('record_account_deletion_email_v1',[job.job_id,C,C]),false);
  assert.equal(await rpc('record_account_deletion_email_v1',[job.job_id,job.claim_token,C]),true);
  assert.equal(await rpc('record_account_deletion_delivery_v1',[C,'wrong@example.invalid']),false);
  await assert.rejects(as('authenticated',B,"select public.record_account_deletion_delivery_v1($1,$2)",[C,'test@example.invalid']),e=>e.code==='42501');
  assert.equal(await rpc('finish_account_deletion_job_v1',[job.job_id,job.claim_token]),false);
  assert.equal(await rpc('record_account_deletion_delivery_v1',[C,'test@example.invalid']),true);
  assert.equal(await rpc('record_account_deletion_delivery_v1',[C,'test@example.invalid']),true);
  assert.equal(await rpc('finish_account_deletion_job_v1',[job.job_id,job.claim_token]),true);
  assert.equal(await rpc('claim_account_deletion_job_v1'),null);
  assert.equal((await db.query('select * from public.account_deletion_jobs_v1')).rows.length,0);
  assert.deepEqual((await db.query('select id from auth.users')).rows,[{id:B}]);
 }finally{await db.close();}
});
