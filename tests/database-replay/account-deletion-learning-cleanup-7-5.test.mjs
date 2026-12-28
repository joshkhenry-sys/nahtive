import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const load=n=>readFile(new URL('../../docs/privacy/phase-7-5-'+n+'.sql',import.meta.url),'utf8');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),A=id(1),B=id(2);
test('learning guard denies new writes, allows settlement, anonymizes usage and recomputes only affected groups',async()=>{
 const db=new PGlite();await db.waitReady;
 try{
  await db.exec(`create role anon nologin nobypassrls;create role authenticated nologin nobypassrls;create role service_role nologin bypassrls;
   create schema auth;create table auth.users(id uuid primary key);
   create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
   grant usage on schema auth,public to anon,authenticated,service_role;
   alter default privileges in schema public grant all on tables to service_role;
   create table public.billing_entitlements(user_id uuid,founder boolean,subscription_status text);
   create table public.ai_collective_contributions(user_id uuid,level_code text,skill_code text,pattern_code text,outcome smallint);
   create table public.ai_collective_insights(level_code text,skill_code text,pattern_code text,contributor_count int check(contributor_count>=5),sample_count int,success_rate numeric,updated_at timestamptz,primary key(level_code,skill_code,pattern_code));
   create table public.ai_service_daily_usage(actor text,day date,service text,used int,primary key(actor,day,service));
   create table public.lesson_generation_requests(user_id uuid,status text);
   create table public.lesson_voice_sessions_v1(user_id uuid,expires_at timestamptz);
   create table public.converse_sessions_v1(user_id uuid,expires_at timestamptz);
   create table public.converse_live_leases_v1(user_id uuid,state text,uncertain_at timestamptz);
  `);
  for(const t of ['ai_learning_events','generated_lessons','learner_adaptive_evidence','learner_ai_memory','learner_assessment_evidence','learner_attempts','learner_competency_progress','learner_curriculum_checks_v7','learner_generated_attempts','learner_profiles','learner_retention_cards','curriculum_bank_issues_v8','lesson_speaking_daily_claims'])await db.exec('create table public.'+t+'(user_id uuid)');
  for(let i=1;i<=6;i++)await db.query('insert into auth.users values($1)',[id(i)]);
  await db.exec(await load('account-deletion-candidate'));await db.exec(await load('account-deletion-worker-candidate'));await db.exec(await load('checkout-fence-candidate'));await db.exec(await load('learning-write-cleanup'));
  await db.query("insert into public.ai_service_daily_usage values($1,'2026-12-26','writing',3),($2,'2026-12-26','writing',7),('public-preview','2026-12-26','public_speech',5),('deleted-aggregate','2026-12-26','writing',11)",[A,B]);
  for(let i=1;i<=6;i++){
   await db.query("insert into public.ai_collective_contributions values($1,'A1','grammar','six', $2)",[id(i),i*10]);
   if(i<=5)await db.query("insert into public.ai_collective_contributions values($1,'A1','grammar','five',80)",[id(i)]);
  }
  await db.exec("select public.recompute_deletion_safe_collective_v1('A1','grammar','six');select public.recompute_deletion_safe_collective_v1('A1','grammar','five');");
  await db.query("insert into public.lesson_generation_requests values($1,'pending')",[A]);
  await db.query("insert into public.account_deletion_requests_v1(user_id,requested_at,billing_consent_version) values($1,now()-interval '15 minutes','delete-web-cancel-now-v1')",[A]);
  await db.exec('update public.account_deletion_worker_policy_v1 set enabled=true');
  await assert.rejects(db.query("insert into public.learner_profiles values($1)",[A]),e=>e.code==='55000');
  await assert.rejects(db.query("insert into public.ai_service_daily_usage values($1,current_date,'writing',1)",[A]),e=>e.code==='55000');
  await assert.rejects(db.query("insert into public.ai_service_daily_usage values($1,current_date,'writing',1)",[id(99)]),e=>e.code==='55000');
  await assert.rejects(db.query("insert into public.lesson_generation_requests values($1,'pending')",[A]),e=>e.code==='55000');
  await db.query("insert into public.learner_profiles values($1)",[B]);
  await db.query("insert into public.ai_service_daily_usage values('public-preview',current_date,'public_speech',1) on conflict do nothing");
  const job=(await db.query('select public.claim_account_deletion_job_v1() as j')).rows[0].j;
  const clean=async(claim=job.claim_token)=>(await db.query('select public.clean_account_deletion_learning_v1($1,$2) as r',[job.job_id,claim])).rows[0].r;
  assert.equal(await clean(),null);
  await db.query("update public.lesson_generation_requests set status='completed' where user_id=$1",[A]);
  assert.equal(await clean(B),null);
  const result=await clean();
  assert.equal(result.learningResidualCleared,true);
  assert.equal(result.usageGroups,1);
  assert.equal(result.collectiveGroups,2);
  assert.deepEqual((await db.query("select actor,used from public.ai_service_daily_usage where service='writing' order by actor")).rows,[{actor:B,used:7},{actor:'deleted-aggregate',used:14}]);
  assert.deepEqual((await db.query('select pattern_code,contributor_count,sample_count,success_rate::int as rate from public.ai_collective_insights')).rows,[{pattern_code:'six',contributor_count:5,sample_count:5,rate:40}]);
  assert.equal((await clean()).usageGroups,0);
  await db.exec('set role authenticated');try{await assert.rejects(db.query('select public.clean_account_deletion_learning_v1($1,$2)',[job.job_id,job.claim_token]),e=>e.code==='42501');}finally{await db.exec('reset role');}
 }finally{await db.close();}
});
