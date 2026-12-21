#!/usr/bin/env node
'use strict';
// Offline-only source restoration rehearsal. Never deploys, executes SQL,
// creates a git ref, or writes to the checkout or private recovery directory.
const fs=require('node:fs'), path=require('node:path'), os=require('node:os'), crypto=require('node:crypto');
const {verifyRecovery}=require('./backend-recovery.cjs');
const VOICE=['converse-turn','create-live-token','lesson-voice-turn'];
const SHARED='_shared/voice-integration.ts';
const EXPECTED_PROJECT='vhjnjajxfvpxvvdfxzmo';
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const safeRel=p=>typeof p==='string'&&p.split('/').every(x=>/^[A-Za-z0-9_.-]+$/.test(x)&&x!=='.'&&x!=='..');
function safeRead(root,rel){
  if(!safeRel(rel))throw Error('Unsafe source path');
  let f=path.resolve(root);
  if(fs.lstatSync(f).isSymbolicLink())throw Error('Source root symlink');
  for(const p of rel.split('/')){f=path.join(f,p);if(fs.lstatSync(f).isSymbolicLink())throw Error('Source symlink');}
  if(!fs.statSync(f).isFile())throw Error('Expected a source file');
  return fs.readFileSync(f);
}
function fingerprint(root){
  const out={};
  function walk(dir,prefix=''){
    for(const ent of fs.readdirSync(dir,{withFileTypes:true})){
      const name=prefix+ent.name;
      if(!safeRel(name)||ent.isSymbolicLink())throw Error('Unexpected restore tree entry');
      if(ent.isDirectory())walk(path.join(dir,ent.name),name+'/');
      else if(ent.isFile())out[name]=hash(fs.readFileSync(path.join(dir,ent.name)));
      else throw Error('Unexpected restore tree entry');
    }
  }
  walk(root);return Object.fromEntries(Object.entries(out).sort(([a],[b])=>a.localeCompare(b)));
}
function assertSame(a,b,msg){if(JSON.stringify(a)!==JSON.stringify(b))throw Error(msg);}
function rehearsal({candidateRoot,recoveryRoot,inventory}){
  if(!inventory)throw Error('Independent recovery inventory required');
  const checked=verifyRecovery(recoveryRoot,{expectedProject:EXPECTED_PROJECT,expectedInventory:inventory});
  const manifest=JSON.parse(safeRead(recoveryRoot,'manifest.json'));
  const candidate={};
  for(const f of [...VOICE.map(n=>n+'/index.ts'),SHARED])candidate[f]=safeRead(candidateRoot,'supabase/functions/'+f);
  // This tool rehearses a precisely scoped voice-only source change. If a
  // candidate adds files/imports, update the scope explicitly before release.
  for(const n of VOICE){
    const dir=path.join(candidateRoot,'supabase/functions',n);
    const names=fs.readdirSync(dir).filter(f=>!f.endsWith('.test.ts')).sort();
    if(JSON.stringify(names)!==JSON.stringify(['index.ts']))throw Error('Voice function layout changed; review scope');
    if(!candidate[n+'/index.ts'].toString().includes('../_shared/voice-integration.ts'))throw Error('Expected shared integration dependency missing');
  }
  const original={};
  for(const f of manifest.functions)for(const e of f.files){
    const rel=f.slug+'/'+e.name;
    const bytes=safeRead(recoveryRoot,'edge-functions/'+rel);
    if(hash(bytes)!==e.sha256)throw Error('Recovery source changed after verification');
    original[rel]=bytes;
  }
  const expected=Object.fromEntries(Object.entries(original).map(([k,v])=>[k,hash(v)]).sort(([a],[b])=>a.localeCompare(b)));
  const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'nahtive-rollback-rehearsal-'));
  const root=path.join(scratch,'functions');
  const write=(rel,bytes)=>{const f=path.join(root,rel);fs.mkdirSync(path.dirname(f),{recursive:true,mode:0o700});fs.writeFileSync(f,bytes,{mode:0o600});};
  try{
    fs.mkdirSync(root,{mode:0o700});
    for(const [rel,bytes] of Object.entries(original))write(rel,bytes);
    assertSame(fingerprint(root),expected,'Initial restore differs from verified archive');
    for(const f of VOICE)fs.rmSync(path.join(root,f),{recursive:true});
    for(const [rel,bytes] of Object.entries(candidate))write(rel,bytes);
    const after=fingerprint(root);
    const planned=Object.fromEntries(Object.entries({...Object.fromEntries(Object.entries(expected).filter(([r])=>!VOICE.includes(r.split('/')[0]))),...Object.fromEntries(Object.entries(candidate).map(([r,b])=>[r,hash(b)]))}).sort(([a],[b])=>a.localeCompare(b)));
    assertSame(after,planned,'Candidate replacement did not match scoped source');
    if(VOICE.every(n=>after[n+'/index.ts']===expected[n+'/index.ts']))throw Error('Candidate contains no changed voice handlers');
    // Simulated rollback: replace only touched directories and remove the new
    // shared module if it was not present before. Untouched sources stay put.
    for(const n of VOICE)fs.rmSync(path.join(root,n),{recursive:true});
    fs.rmSync(path.join(root,SHARED),{force:true});
    for(const [rel,bytes] of Object.entries(original))if(VOICE.includes(rel.split('/')[0])||rel===SHARED)write(rel,bytes);
    assertSame(fingerprint(root),expected,'Rollback did not recover the exact original source set');
    return {kind:'source-rollback-rehearsal',passed:true,functions:checked.functions,sourceFiles:checked.functionSourceFiles,verifiedRecoveryFiles:checked.verifiedFiles,
      touchedFunctions:VOICE,restoredExactly:true,candidateHashes:Object.fromEntries(Object.entries(candidate).map(([rel,b])=>[rel,hash(b)])),
      limitations:'Local byte-level rehearsal only; does not restore a hosted Edge version, web deployment, database, secrets or native build.'};
  }finally{fs.rmSync(scratch,{recursive:true,force:true});}
}
if(require.main===module){
  try{
    const [candidateRoot,recoveryRoot,inv,...rest]=process.argv.slice(2);
    if(!candidateRoot||!recoveryRoot||!inv||rest.length)throw Error('Usage: node rollback-rehearsal.cjs CANDIDATE_CHECKOUT RECOVERY_DIR INDEPENDENT_INVENTORY_JSON');
    console.log(JSON.stringify(rehearsal({candidateRoot,recoveryRoot,inventory:JSON.parse(fs.readFileSync(inv,'utf8'))}),null,2));
  }catch(e){console.error('REHEARSAL BLOCKED: '+e.message);process.exitCode=2;}
}
module.exports={rehearsal};
