import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {prepare} from '../scripts/reliability/prepare-voice-staging.mjs';
import {validateTarget,smoke} from '../scripts/reliability/smoke-voice-staging.mjs';

const fakeKey=role=>'header.'+Buffer.from(JSON.stringify({role})).toString('base64url')+'.signature';

test('staging package is isolated, copies exact handlers, refuses overwrite and has JWT checks',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'nahtive-staging-kit-'));
  try{
    const out=join(dir,'stack');
    await prepare(out);
    await assert.rejects(prepare(out),/EEXIST/);
    const manifest=JSON.parse(await readFile(join(out,'LOCAL-STAGING.json')));
    const config=JSON.parse(await readFile(join(out,'supabase/config.jsonc')));
    assert.equal(config.api.port,56321);
    assert.equal(config.api.auto_expose_new_tables,false);
    assert.equal(config.auth.enable_anonymous_sign_ins,false);
    assert.deepEqual(Object.keys(config.functions),['converse-turn','lesson-voice-turn']);
    for(const n of manifest.handlers){
      assert.equal(config.functions[n].verify_jwt,true);
      const b=await readFile(join(out,'supabase/functions',n,'handler.ts'));
      const source=await readFile(new URL('../supabase/functions/'+n+'/index.ts',import.meta.url));
      assert.deepEqual(b,source);
      assert.equal(createHash('sha256').update(b).digest('hex'),manifest.hashes[n]);
    }
    assert.deepEqual((await readdir(join(out,'supabase/functions'))).sort(),['.env','_shared','converse-turn','lesson-voice-turn']);
    const seed=await readFile(join(out,'supabase/seed.sql'),'utf8');
    assert.ok(seed.includes(manifest.fixtureId));
    assert.match(seed,/GRANT SELECT \(id, user_id, lesson_data, created_at\)/);
    const key=fakeKey('anon');
    assert.equal(validateTarget(manifest,{API_URL:manifest.api,ANON_KEY:key}),key);
    assert.throws(()=>validateTarget(manifest,{API_URL:'https://vhjnjajxfvpxvvdfxzmo.supabase.co',ANON_KEY:key}),/Unexpected local API/);
    assert.throws(()=>validateTarget(manifest,{API_URL:manifest.api,ANON_KEY:fakeKey('service_role')}),/privileged key/);
    const calls=[];
    await assert.rejects(smoke(manifest,{API_URL:manifest.api,ANON_KEY:key},async(u,opts)=>{
      calls.push([u,opts.redirect]);return Response.json('wrong-stack');
    }),/identity mismatch/);
    assert.deepEqual(calls,[[manifest.api+'/rest/v1/rpc/nahtive_local_voice_fixture_id','error']]);
  }finally{await rm(dir,{recursive:true,force:true});}
});

test('staging provider adapter blocks production, unknown hosts, real keys and redirects',async()=>{
  const original=globalThis.fetch,previous=globalThis.Deno;
  const env={NAHTIVE_STAGING_ONLY:'local-voice-fixture-v1',SUPABASE_URL:'https://vhjnjajxfvpxvvdfxzmo.supabase.co',OPENAI_API_KEY:'fixture-only',AZURE_SPEECH_KEY:'fixture-only',AZURE_SPEECH_REGION:'fixture'};
  const f=new URL('../scripts/reliability/staging/provider-guard.ts',import.meta.url);
  const calls=[];
  globalThis.fetch=async(u,o)=>{calls.push([u,o.redirect]);return Response.json({id:'local-only'});};
  globalThis.Deno={env:{get:k=>env[k]}};
  try{
    await assert.rejects(import(f.href+'?production'),/Refusing/);
    env.SUPABASE_URL='http://kong:8000';
    await import(f.href+'?local');
    await assert.rejects(fetch('https://example.com/'),/blocked/);
    await assert.rejects(fetch('http://kong:8000/rest/v1/other',{method:'POST'}),/blocked/);
    await assert.rejects(fetch('https://api.openai.com/v1/audio/speech',{method:'POST',headers:{Authorization:'Bearer real-key'}}),/credential rejected/);
    const s=await fetch('https://api.openai.com/v1/audio/speech',{method:'POST',headers:{Authorization:'Bearer fixture-only'}});
    assert.equal(Buffer.from(await s.arrayBuffer()).subarray(0,4).toString(),'RIFF');
    assert.deepEqual(calls,[]);
    await fetch('http://kong:8000/auth/v1/user',{redirect:'follow'});
    assert.deepEqual(calls,[['http://kong:8000/auth/v1/user','error']]);
  }finally{globalThis.fetch=original;globalThis.Deno=previous;}
});
