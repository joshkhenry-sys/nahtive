import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const root = new URL('../../', import.meta.url);
const migrations = [
  '20261209153829_add_generated_lesson_tracking.sql',
  '20261216180000_server_lesson_quota.sql',
  '20261216183000_paid_ai_service_allowances.sql',
  '20261218025058_protect_free_lesson_speaking_allowances.sql',
  '20261220014851_converse_phase9_session_turn_budgets.sql',
  '20261220021554_lesson_voice_stage5_turn_budgets.sql',
];
const A = '00000000-0000-4000-8000-000000000001';
const B = '00000000-0000-4000-8000-000000000002';

test('isolated PostgreSQL voice permission regression', async t => {
  // PGlite in-memory PostgreSQL. No database URL, networking, providers,
  // external accounts, or deployment credentials are accepted.
  const db = new PGlite();
  await db.waitReady;
  async function as(role, sql, params = [], uid = '') {
    assert(['anon','authenticated','service_role'].includes(role));
    await db.exec('SET ROLE ' + role);
    try {
      await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [uid]);
      return (await db.query(sql, params)).rows;
    } finally {
      await db.exec('RESET ROLE; RESET request.jwt.claim.sub');
    }
  }
  const service = async (sql, params=[]) => (await as('service_role',sql,params))[0].result;
  try {
    await db.exec(`
      CREATE ROLE anon NOLOGIN NOBYPASSRLS;
      CREATE ROLE authenticated NOLOGIN NOBYPASSRLS;
      CREATE ROLE service_role NOLOGIN BYPASSRLS;
      GRANT USAGE ON SCHEMA public TO anon,authenticated,service_role;
      CREATE SCHEMA auth;
      CREATE TABLE auth.users (id uuid PRIMARY KEY);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
        $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      GRANT USAGE ON SCHEMA auth TO anon,authenticated,service_role;
      CREATE TABLE public.billing_entitlements (user_id uuid PRIMARY KEY, founder boolean NOT NULL DEFAULT false, subscription_status text NOT NULL DEFAULT 'none');
      CREATE TABLE public.billing_daily_usage (user_id uuid NOT NULL, day date NOT NULL, used integer NOT NULL, PRIMARY KEY (user_id,day));
      GRANT SELECT ON public.billing_entitlements TO service_role;
      GRANT ALL ON public.billing_daily_usage TO service_role;
    `);
    for (const file of migrations) {
      await db.exec(await readFile(new URL('supabase/migrations/'+file,root),'utf8'));
    }
    await db.query('INSERT INTO auth.users(id) VALUES ($1),($2)',[A,B]);
    await db.query(`INSERT INTO public.generated_lessons(id,user_id,level_code,title,lesson_data) VALUES
      ('a',$1,'A1','Synthetic','{"opiScenario":{"situationEn":"Find a bus stop."}}'),
      ('b',$2,'A1','Synthetic','{}'),
      ('finished',$1,'A1','Synthetic','{}')`,[A,B]);
    await db.query("INSERT INTO public.learner_generated_attempts(user_id,lesson_id) VALUES ($1,'finished')",[A]);
    const start = (uid,id) => service("SELECT public.lesson_voice_start_v1($1,'A1',$2,'Synthetic situation','objective','target') result",[uid,id]);
    const turn = (uid,id) => service('SELECT public.lesson_voice_reserve_turn_v1($1,$2) result',[uid,id]);
    await t.test('RLS active; client only sees its own lessons',async()=>{
      const r=await as('authenticated',"SELECT row_security_active('public.generated_lessons') active",[ ],A);
      assert.equal(r[0].active,true);
      const ls=await as('authenticated','SELECT id FROM public.generated_lessons ORDER BY id',[],A);
      assert.deepEqual(ls.map(x=>x.id),['a','finished']);
    });
    await t.test('ungranted service reads fail closed',async()=>{
      await assert.rejects(start(A,'a'),e=>e.code==='42501' && /generated_lessons/.test(e.message));
      assert.equal((await db.query('SELECT count(*)::int n FROM public.lesson_voice_sessions_v1')).rows[0].n,0);
    });
    // Explicitly execute the candidate ONLY on the in-memory fixture.
    await db.exec(await readFile(new URL('docs/reliability/phase-4-3-voice-read.sql.review',root),'utf8'));
    await t.test('free owned lesson succeeds; account and turn boundaries remain',async()=>{
      const r=await start(A,'a');
      assert.equal(r.allowed,true);assert.equal(r.bucket,'lesson');assert.equal(r.turn_limit,8);
      assert.equal((await turn(B,r.session_id)).allowed,false);
      for(let i=0;i<8;i++)assert.equal((await turn(A,r.session_id)).allowed,true);
      assert.equal((await turn(A,r.session_id)).code,'turn_limit');
      const c=await service("SELECT public.converse_start_v1($1,'A1') result",[A]);
      assert.equal(c.allowed,true);assert.equal(c.bucket,'extra');
    });
    await t.test('legacy lookup stays owned and completed lesson is not protected',async()=>{
      // B's lesson is owned by B, not A. A has already used the extra budget.
      const foreign=await start(A,'b');
      assert.equal(foreign.allowed,false);
      const complete=await start(A,'finished');
      assert.equal(complete.allowed,false);
      const legacy=await service("SELECT public.consume_live_conversation_usage($1,'lesson',null,'Find a bus stop.') result",[A]);
      // Same owned lesson already claimed above, so it cannot create a second protected allowance.
      assert.equal(legacy.allowed,false);
    });
    await t.test('no client RPC elevation, no extra server writes or transcript reads',async()=>{
      await assert.rejects(as('authenticated',"SELECT public.lesson_voice_start_v1($1,'A1','a','test','','')",[A],A),e=>e.code==='42501');
      const r=(await db.query(`SELECT
        has_table_privilege('service_role','public.generated_lessons','SELECT') broad_read,
        has_column_privilege('service_role','public.generated_lessons','lesson_data','SELECT') required_read,
        has_column_privilege('service_role','public.generated_lessons','title','SELECT') title_read,
        has_column_privilege('service_role','public.learner_generated_attempts','transcript','SELECT') transcript_read,
        has_column_privilege('service_role','public.generated_lessons','lesson_data','UPDATE') write_access`)).rows[0];
      assert.deepEqual(r,{broad_read:false,required_read:true,title_read:false,transcript_read:false,write_access:false});
    });
  } finally { await db.close(); }
});
