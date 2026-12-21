const test=require('node:test'),assert=require('node:assert/strict'),os=require('node:os'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {rehearsal}=require('../scripts/reliability/rollback-rehearsal.cjs');
const ref='vhjnjajxfvpxvvdfxzmo';
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
function fixture(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'nahtive-rollback-fixture-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const put=(rel,body)=>{const p=path.join(root,rel);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,body);};
  const facts=b=>({sha256:hash(b),bytes:Buffer.byteLength(b)});
  const names=['converse-turn','create-live-token','lesson-voice-turn','untouched'];
  const functions=names.map(slug=>{
    const body='old '+slug;put('archive/edge-functions/'+slug+'/index.ts',body);
    if(slug!=='untouched')put('candidate/supabase/functions/'+slug+'/index.ts','import "../_shared/voice-integration.ts"; // new '+slug);
    return {slug,version:1,status:'ACTIVE',verifyJwt:true,files:[{name:'index.ts',...facts(body)}]};
  });
  put('candidate/supabase/functions/_shared/voice-integration.ts','export const sample=1;');
  put('archive/migrations/20261220000000_fixture.sql','SELECT 1;');
  const migrations=[{version:'20261220000000',name:'fixture',statementCount:1,...facts('SELECT 1;')}];
  const manifest={formatVersion:1,projectRef:ref,functions,migrations,supportFiles:[]};
  put('archive/manifest.json',JSON.stringify(manifest));
  return {root,put,args:{candidateRoot:path.join(root,'candidate'),recoveryRoot:path.join(root,'archive'),inventory:{schemaVersion:1,projectRef:ref,functions:structuredClone(functions),migrations:structuredClone(migrations)}}};
}
test('rehearsal restores all recovered bytes without changing either input',t=>{
  const f=fixture(t),result=rehearsal(f.args);
  assert.equal(result.restoredExactly,true);assert.equal(result.sourceFiles,4);
  assert.equal(Object.keys(result.candidateHashes).length,4);
  assert.equal(fs.readFileSync(path.join(f.root,'archive/edge-functions/untouched/index.ts'),'utf8'),'old untouched');
  assert.match(fs.readFileSync(path.join(f.root,'candidate/supabase/functions/converse-turn/index.ts'),'utf8'),/new converse-turn/);
});
test('tampered private archive, unexpected candidate dependency and missing independent inventory stop rehearsal',t=>{
  const f=fixture(t);
  assert.throws(()=>rehearsal({...f.args,inventory:null}),/Independent/);
  f.put('archive/edge-functions/converse-turn/index.ts','tampered');assert.throws(()=>rehearsal(f.args),/bytes do not match/);
  f.put('archive/edge-functions/converse-turn/index.ts','old converse-turn');
  f.put('candidate/supabase/functions/converse-turn/other.ts','unexpected');assert.throws(()=>rehearsal(f.args),/layout changed/);
});
test('candidate shared module symlink is refused',t=>{
  const f=fixture(t),p=path.join(f.args.candidateRoot,'supabase/functions/_shared/voice-integration.ts');
  fs.unlinkSync(p);fs.symlinkSync(path.join(f.args.recoveryRoot,'manifest.json'),p);assert.throws(()=>rehearsal(f.args),/symlink/);
});
