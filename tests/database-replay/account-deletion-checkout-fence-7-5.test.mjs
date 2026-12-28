import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const intake=await readFile(new URL('../../docs/privacy/phase-7-5-account-deletion-candidate.sql',import.meta.url),'utf8');
const fence=await readFile(new URL('../../docs/privacy/phase-7-5-checkout-fence-candidate.sql',import.meta.url),'utf8');
const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002',O='00000000-0000-4000-8000-000000000003',P='00000000-0000-4000-8000-000000000004',Q='00000000-0000-4000-8000-000000000005';
test('checkout admission fence records in-flight Stripe calls and blocks new checkout after explicit deletion',async()=>{
 const db=new PGlite();await db.waitReady;
 try{
  await db.exec(`create role anon nologin nobypassrls;
   create role authenticated nologin nobypassrls;
   create role service_role nologin bypassrls;
   grant usage on schema public to anon,authenticated,service_role;
   create schema auth;
   create table auth.users(id uuid primary key);
   create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
   grant usage on schema auth to anon,authenticated,service_role;`);
  await db.query('insert into auth.users values ($1),($2)',[A,B]);
  await db.exec(intake);await db.exec(fence);
  await db.exec('update nahtive_deletion_private.intake_policy set enabled=true');
  async function as(role,owner,query,args=[]){
   await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner||'']);await db.exec('set role '+role);
   try{return (await db.query(query,args)).rows;}finally{await db.exec('reset role');}
  }
  const rpc=async(name,args)=>(await as('service_role',null,'select public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') as out',args))[0].out;
  const begin=(owner,op,kind='checkout')=>rpc('begin_deletion_checkout_admission_v1',[owner,op,kind]);
  const record=(owner,op,provider)=>rpc('record_deletion_checkout_admission_v1',[owner,op,provider]);
  const close=(owner,op,provider)=>rpc('close_deletion_checkout_admission_v1',[owner,op,provider]);
  const state=owner=>rpc('deletion_checkout_admission_state_v1',[owner]);
  await assert.rejects(as('authenticated',A,'select public.begin_deletion_checkout_admission_v1($1,$2,$3)',[A,O,'checkout']),e=>e.code==='42501');
  await assert.rejects(as('service_role',null,'select * from nahtive_deletion_private.checkout_admissions'),e=>e.code==='42501');
  assert.equal(await begin(A,O),true);
  assert.equal(await begin(A,P),false);
  assert.equal(await begin(B,P,'portal'),true);
  await as('authenticated',A,"select public.submit_account_deletion_request_v2('DELETE','delete-web-cancel-now-v1')");
  assert.equal(await begin(A,Q),false);
  assert.deepEqual(await state(A),{pending_deletion:true,unresolved_admissions:1});
  assert.equal(await record(B,O,'cs_test_syntheticA'),false);
  assert.equal(await record(A,O,'cs_test_syntheticA'),true);
  assert.equal(await record(A,O,'cs_test_syntheticOther'),false);
  assert.equal(await close(B,O,'cs_test_syntheticA'),false);
  assert.equal(await close(A,O,'cs_test_wrong'),false);
  assert.equal(await close(A,O,'cs_test_syntheticA'),true);
  assert.deepEqual(await state(A),{pending_deletion:true,unresolved_admissions:0});
  assert.equal(await begin(A,Q),false);
  assert.equal(await record(B,P,'bps_syntheticPortal'),true);
  assert.equal(await close(B,P,'bps_syntheticPortal'),false);
  assert.deepEqual(await state(B),{pending_deletion:false,unresolved_admissions:1});
  // Live delta preserves normal billing retries after abandoned sessions,
  // while pending deletion continues to block all new provider admissions.
  await db.exec(await readFile(new URL('../../docs/privacy/phase-7-5-account-deletion-worker-candidate.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../../docs/privacy/phase-7-5-billing-admission-live.sql',import.meta.url),'utf8'));
  assert.equal(await begin(B,Q),true);
  assert.equal(await begin(A,'00000000-0000-4000-8000-000000000006'),false);
  assert.equal(await begin(B,Q),false);
  await db.exec('update public.account_deletion_worker_policy_v1 set enabled=true');
  await as('authenticated',B,"select public.submit_account_deletion_request_v2('DELETE','delete-web-cancel-now-v1')");
  const job=(await as('service_role',null,'select public.claim_account_deletion_job_v1() as j'))[0].j;
  assert.equal(job.user_id,A);
  assert.equal(await rpc('account_deletion_billing_admissions_v1',[B,job.job_id,job.claim_token]),null);
  assert.equal(await rpc('account_deletion_billing_admissions_v1',[A,job.job_id,Q]),null);
  assert.deepEqual((await rpc('account_deletion_billing_admissions_v1',[A,job.job_id,job.claim_token])).admissions,[]);
  await assert.rejects(as('authenticated',A,'select public.account_deletion_billing_admissions_v1($1,$2,$3)',[A,job.job_id,job.claim_token]),e=>e.code==='42501');
  // Fixture only: stale token after hard deletion cannot create an admission.
  await db.query('delete from auth.users where id=$1',[A]);
  assert.equal(await begin(A,Q),false);
 }finally{await db.close();}
});
