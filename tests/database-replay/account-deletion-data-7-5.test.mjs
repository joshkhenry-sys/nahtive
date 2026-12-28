import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {createDeletionDataReader} from '../../supabase/functions/_shared/account-deletion-data.mjs';
const read=async name=>readFile(new URL('../../docs/privacy/phase-7-5-'+name+'-candidate.sql',import.meta.url),'utf8');
const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002';
test('job-scoped database inventory detects residual data, schema drift and real cascades without touching shared assets',async()=>{
 const db=new PGlite();await db.waitReady;
 try{
  await db.exec(`
   create role anon nologin nobypassrls;
   create role authenticated nologin nobypassrls;
   create role service_role nologin bypassrls;
   create schema auth; create schema storage;
   create table auth.users(id uuid primary key);
   create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
   grant usage on schema auth,public to anon,authenticated,service_role;
   alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
   create table public.billing_entitlements(user_id uuid primary key references auth.users(id) on delete cascade,subscription_status text not null);
   create table storage.objects(owner uuid,owner_id text,name text);
   create table storage.buckets(owner uuid,owner_id text);
   create table storage.s3_multipart_uploads(owner_id text);
   create table storage.s3_multipart_uploads_parts(owner_id text);
   create table auth.scim_users(user_id uuid references auth.users(id) on delete set null);
   create table public.converse_live_leases_v1(user_id uuid references auth.users(id) on delete set null);
   create table auth.flow_state(user_id uuid);
   create table auth.refresh_tokens(user_id text);
   create table public.ai_service_daily_usage(actor text);
  `);
  const inventory=await read('data-inventory');
  const cascadeList=inventory.match(/cascade_tables constant text\[\]:=array\[([\s\S]*?)\];/)[1].match(/'[^']+'/g).map(s=>s.slice(1,-1));
  for(const table of cascadeList.filter(t=>!['public.billing_entitlements','public.account_deletion_requests_v1','nahtive_deletion_private.checkout_admissions'].includes(t))){
   await db.exec('create table '+table+'(user_id uuid references auth.users(id) on delete cascade)');
  }
  await db.exec(await read('account-deletion'));await db.exec(await read('account-deletion-worker'));await db.exec(await read('checkout-fence'));await db.exec(inventory);
  await db.exec(await readFile(new URL('../../docs/privacy/phase-7-5-legacy-live-admission.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../../docs/privacy/phase-7-5-legacy-live-inventory.sql',import.meta.url),'utf8'));
  await db.query('insert into auth.users values($1),($2)',[A,B]);
  await db.query("insert into public.billing_entitlements values($1,'none'),($2,'none')",[A,B]);
  await db.query('insert into public.learner_profiles values($1),($2)',[A,B]);
  await db.query("insert into storage.objects values(null,null,'shared/audio.mp3'),($1::uuid,$1::uuid::text,'private.mp3')",[B]);
  const opA='00000000-0000-4000-8000-000000000011',opB='00000000-0000-4000-8000-000000000012';
  assert.equal((await db.query("select public.begin_deletion_legacy_live_v1($1,$2,'lesson') as ok",[A,opA])).rows[0].ok,true);
  assert.equal((await db.query("select public.begin_deletion_legacy_live_v1($1,$2,'assessment') as ok",[B,opB])).rows[0].ok,true);
  await db.exec('update nahtive_deletion_private.intake_policy set enabled=true');
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[A]);await db.exec('set role authenticated');
  await db.query("select public.submit_account_deletion_request_v2('DELETE','delete-web-cancel-now-v1')");await db.exec('reset role');
  await db.exec('update public.account_deletion_worker_policy_v1 set enabled=true');
  const rpc=async(name,args=[])=>{await db.exec('set role service_role');try{return (await db.query('select public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') as out',args)).rows[0].out;}finally{await db.exec('reset role');}};
  const job=await rpc('claim_account_deletion_job_v1');
  const snapshot=()=>rpc('account_deletion_data_inventory_v1',[job.job_id,job.claim_token]);
  const adapter=createDeletionDataReader({queue:{stillOwned:async()=>true},db:{rpc:async(n,a)=>({data:await rpc(n,[a.p_job_id,a.p_claim])})}});
  assert.equal((await snapshot()).schemaKnown,true);
  assert.equal((await snapshot()).residualRows,1);
  assert.equal(await rpc('begin_deletion_legacy_live_v1',[A,opB,'lesson']),false);
  assert.equal(await rpc('bind_deletion_legacy_live_v1',[A,opA,'live_fixture_A']),true);
  assert.equal(await rpc('bind_deletion_legacy_live_v1',[A,opA,'live_fixture_wrong']),false);
  assert.equal(await rpc('finish_deletion_legacy_live_v1',[B,opA,'live_fixture_A']),false);
  assert.equal(await rpc('finish_deletion_legacy_live_v1',[A,opA,'live_fixture_wrong']),false);
  assert.equal((await snapshot()).residualRows,1);
  assert.equal(await rpc('finish_deletion_legacy_live_v1',[A,opA,'live_fixture_A']),true);
  assert.equal((await snapshot()).residualRows,0);
  assert.equal((await db.query('select count(*)::int as n from nahtive_deletion_private.legacy_live_admissions where user_id=$1',[B])).rows[0].n,1);
  assert.equal((await adapter(job)).storageCleared,true);
  await db.query('insert into public.ai_service_daily_usage values($1),($2)',[A,B]);
  await db.query("insert into storage.objects values(null,null,$1)",[A+'/orphan.mp3']);
  assert.equal((await adapter(job)).nonCascadeCleared,false);
  assert.equal((await adapter(job)).storageCleared,false);
  await db.exec('create table public.new_personal_data(user_id uuid references auth.users(id) on delete cascade)');
  assert.equal((await adapter(job)).known,false);
  await db.exec('drop table public.new_personal_data');
  await db.exec('set role authenticated');
  try{await assert.rejects(db.query('select public.account_deletion_data_inventory_v1($1,$2)',[job.job_id,job.claim_token]),e=>e.code==='42501');await assert.rejects(db.query('select public.finish_deletion_legacy_live_v1($1,$2,$3)',[B,opB,'anything']),e=>e.code==='42501');}finally{await db.exec('reset role');}
  assert.equal(await rpc('account_deletion_data_inventory_v1',[job.job_id,B]),null);
  // Test-only cleanup and hard Auth deletion, no provider or production calls.
  await db.query('delete from public.ai_service_daily_usage where actor=$1',[A]);
  await db.query('delete from storage.objects where name=$1',[A+'/orphan.mp3']);
  assert.equal((await adapter(job)).nonCascadeCleared,true);
  assert.equal((await adapter(job)).associatedDataRemoved,false);
  await db.query('delete from auth.users where id=$1',[A]);
  assert.equal((await adapter(job)).associatedDataRemoved,true);
  assert.deepEqual((await db.query('select user_id from public.learner_profiles')).rows,[{user_id:B}]);
  assert.equal((await db.query('select count(*)::int as n from storage.objects')).rows[0].n,2);
  assert.deepEqual((await db.query('select actor from public.ai_service_daily_usage')).rows,[{actor:B}]);
 }finally{await db.close();}
});
