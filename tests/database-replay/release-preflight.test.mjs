import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createVoiceFixture } from './voice-fixture.mjs';

test('read-only release preflight identifies the exact missing grant without broadening privileges', async()=>{
  const f=await createVoiceFixture();
  try{
    const sql=await readFile(new URL('../../docs/reliability/phase-4-5-voice-preflight.sql',import.meta.url),'utf8');
    async function inspect(){
      await f.db.exec('BEGIN READ ONLY');
      try{return (await f.db.query(sql)).rows[0];}
      finally{await f.db.exec('ROLLBACK');}
    }
    const before=await inspect();
    assert.equal(before.lesson_required_read,false);
    assert.equal(before.attempt_required_read,false);
    for(const k of ['lessons_rls','attempts_rls','converse_rls','lesson_voice_rls'])assert.equal(before[k],true,k);
    assert.equal(Object.keys(before.voice_rpc_privileges).length,5);
    for(const p of Object.values(before.voice_rpc_privileges))assert.deepEqual(p,{exists:true,anon_execute:false,authenticated_execute:false,service_execute:true,definer:false});
    await f.applyReviewGrant();
    const after=await inspect();
    assert.deepEqual(after,{...before,lesson_required_read:true,attempt_required_read:true});
    for(const k of ['lesson_broad_read','attempt_broad_read','attempt_transcript_read','lesson_write_access'])assert.equal(after[k],false,k);
    assert.deepEqual(f.calls,[]);
    assert.deepEqual(f.unexpected,[]);
  }finally{await f.close();}
});
