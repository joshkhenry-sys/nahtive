import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {C,L,createVoiceFixture} from './voice-fixture.mjs';

test('isolated grant rehearsal restores exact original ACLs including pre-existing narrow grants',async()=>{
  const f=await createVoiceFixture();
  try{
    // Simulate a partial pre-existing grant. Never blindly revoke all columns.
    await f.db.exec('GRANT SELECT (id) ON public.generated_lessons TO service_role');
    const preflight=await readFile(new URL('../../docs/reliability/phase-4-5-voice-preflight.sql',import.meta.url),'utf8');
    const catalog=async()=>(await f.db.query(preflight)).rows[0];
    const acl=async()=>(await f.db.query(`SELECT c.relname, c.relacl::text AS table_acl,
      a.attname,a.attacl::text AS column_acl
      FROM pg_class c JOIN pg_namespace n ON c.relnamespace=n.oid
      JOIN pg_attribute a ON a.attrelid=c.oid
      WHERE n.nspname='public' AND c.relname IN ('generated_lessons','learner_generated_attempts')
      AND a.attnum>0 AND NOT a.attisdropped ORDER BY c.relname,a.attnum`)).rows;
    const before=await catalog(),beforeAcl=await acl();
    assert.equal(before.lesson_required_read,false);
    assert.equal(before.attempt_required_read,false);
    await f.db.exec('BEGIN');
    await f.applyReviewGrant();
    const after=await catalog();
    assert.deepEqual(after,{...before,lesson_required_read:true,attempt_required_read:true});
    await f.db.exec('ROLLBACK');
    assert.deepEqual(await catalog(),before);
    assert.deepEqual(await acl(),beforeAcl);
    // Commit in the disposable fixture and selectively reverse only the delta.
    // This is NOT an executable production rollback: real ACL grantors and
    // dependencies must be independently reviewed immediately before changes.
    await f.applyReviewGrant();
    const lesson=await f.start(L,11);assert.equal(lesson.status,200);
    const c=await f.start(C,12);assert.equal(c.status,200);
    assert.equal((await f.turn(C,13,c.body.sessionId)).status,429);
    await f.db.exec('REVOKE SELECT (user_id,lesson_data,created_at) ON public.generated_lessons FROM service_role; REVOKE SELECT (user_id,lesson_id) ON public.learner_generated_attempts FROM service_role;');
    assert.deepEqual(await catalog(),before);
    // PG can represent revoked column ACL as {} instead of null. Exact effective
    // grants must match; normalize only those empty ACL representations.
    const normalize=rows=>rows.map(r=>({...r,column_acl:r.column_acl==='{}'?null:r.column_acl}));
    assert.deepEqual(normalize(await acl()),normalize(beforeAcl));
    assert.equal((await f.db.query("SELECT has_column_privilege('service_role','public.generated_lessons','id','SELECT') AS retained")).rows[0].retained,true);
    const failed=await f.start(L,14);assert.equal(failed.status,503);
    assert.equal((await f.start(C,15)).status,200);
  }finally{await f.close();}
});
