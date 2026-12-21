'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),os=require('node:os'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {verifyRecovery,compareMigrations}=require('../scripts/reliability/backend-recovery.cjs');
const {buildCandidate}=require('../scripts/reliability/catalog-bootstrap.cjs');
const ref='aaaaaaaaaaaaaaaaaaaa',sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const facts=s=>({sha256:sha(s),bytes:Buffer.byteLength(s)});
function fixture(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'nahtive-recovery-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const put=(p,s)=>{const dest=path.join(root,p);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,typeof s==='string'?s:JSON.stringify(s));};
  const functions=[{slug:'example',version:1,status:'ACTIVE',verifyJwt:true,files:[{name:'index.ts',...facts('source')}]}];
  const migrations=[{version:'20261220000000',name:'fixture',statementCount:1,...facts('SELECT 1;')}];
  const manifest={formatVersion:1,projectRef:ref,functions,migrations,supportFiles:[{path:'README.md',...facts('fixture')}]};
  put('manifest.json',manifest);put('edge-functions/example/index.ts','source');put('migrations/20261220000000_fixture.sql','SELECT 1;');put('README.md','fixture');
  return {root,put,manifest,expected:{schemaVersion:1,projectRef:ref,functions:structuredClone(functions),migrations:structuredClone(migrations)}};
}
const verify=f=>verifyRecovery(f.root,{expectedProject:ref,expectedInventory:f.expected});
test('verified source recovery matches every file against an independent inventory',t=>{
  const f=fixture(t),r=verify(f);assert.deepEqual([r.integrityVerified,r.externalInventoryMatched,r.functions,r.functionSourceFiles,r.migrations,r.verifiedFiles],[true,true,1,1,1,3]);
});
test('tampered or unexpectedly added file cannot pass recovery verification',t=>{
  const f=fixture(t);f.put('edge-functions/example/index.ts','modified');assert.throws(()=>verify(f),/bytes do not match/);
  f.put('edge-functions/example/index.ts','source');f.put('unexpected.sql','arbitrary');assert.throws(()=>verify(f),/Unexpected or omitted/);
});
test('self-consistent edited manifest is not enough to match independent evidence',t=>{
  const f=fixture(t);f.put('migrations/20261220000000_fixture.sql','SELECT 2;');Object.assign(f.manifest.migrations[0],facts('SELECT 2;'));f.put('manifest.json',f.manifest);assert.throws(()=>verify(f),/External migration inventory drift/);
});
test('gateway JWT differences and duplicate external inventory rows fail closed',t=>{
  const f=fixture(t);f.expected.functions[0].verifyJwt=false;assert.throws(()=>verify(f),/External function inventory drift/);
  f.expected.functions[0].verifyJwt=true;f.expected.functions.push(structuredClone(f.expected.functions[0]));assert.throws(()=>verify(f),/incompatible/);
});
test('unsafe paths, duplicate historical IDs and symlinks are rejected',t=>{
  const f=fixture(t);f.manifest.supportFiles[0].path='../outside';f.put('manifest.json',f.manifest);assert.throws(()=>verify(f),/Invalid supporting file/);
  f.manifest.supportFiles[0].path='README.md';f.manifest.migrations.push(structuredClone(f.manifest.migrations[0]));f.put('manifest.json',f.manifest);assert.throws(()=>verify(f),/ambiguous/);
  f.manifest.migrations.pop();f.put('manifest.json',f.manifest);fs.unlinkSync(path.join(f.root,'README.md'));fs.symlinkSync('manifest.json',path.join(f.root,'README.md'));assert.throws(()=>verify(f),/Symlink/);
});
test('comparison distinguishes exact IDs, outer whitespace, aliases and changed SQL without applying any',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'nahtive-compare-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  for(const d of ['repo','live'])fs.mkdirSync(path.join(root,d));
  const write=(d,v,n,s)=>fs.writeFileSync(path.join(root,d,v+'_'+n+'.sql'),s);
  write('repo','20261220000000','same','SELECT 1;\n');write('live','20261220000000','same','SELECT 1;');
  write('repo','20261220000001','alias',"SELECT 'a b';");write('live','20261220000002','alias',"SELECT 'a  b';");
  write('repo','20261220000003','new','SELECT 3;');write('live','20261220000004','missing','SELECT 4;');
  const result=compareMigrations(path.join(root,'repo'),path.join(root,'live'));
  assert.deepEqual(result.rows.map(r=>[r.alignment,r.bytes]),[['same-id','outer-whitespace-only'],['same-name-different-id','different'],['no-match','unavailable']]);
  assert.deepEqual(result.liveOnly.map(x=>x.version),['20261220000002','20261220000004']);assert.deepEqual(result.repositoryOnly.map(x=>x.version),['20261220000001','20261220000003']);
  assert.equal(fs.readFileSync(path.join(root,'repo/20261220000001_alias.sql'),'utf8'),"SELECT 'a b';");
});
function catalogFixture(){
  const catalog={relations:[{name:'fixture',rls_enabled:true,force_rls:false,anon_select:false,authenticated_select:false,policies:0}],policies:[],triggers:[],constraints:[{relation:'fixture',name:'fixture_pkey',type:'p',definition:'PRIMARY KEY (id)'}],indexes:[{relation:'fixture',name:'fixture_pkey',is_valid:true,is_unique:true,definition:'CREATE UNIQUE INDEX fixture_pkey ON public.fixture USING btree (id)'}]};
  const metadata={tableOptions:[{relation:'fixture',kind:'r',persistence:'p',is_partition:false,options:null,access_method:'heap',owner:'postgres',rls:true,force_rls:false,inheritance_count:0}],columnDefinitions:[{relation:'fixture',ordinal:1,name:'id',type:'uuid',not_null:true,identity:'',generated:'',custom_collation:null,column_acl:false,default_expression:'gen_random_uuid()'}],grants:['postgres','service_role'].map(grantee=>({relation:'fixture',grantee,grantor:'postgres',grantable:false,privilege:'SELECT'})),sequenceDependencies:[]};
  return {catalog,metadata};
}
test('catalog candidate preserves defaults, RLS, primary key and service-only grants',()=>{
  const f=catalogFixture(),sql=buildCandidate(f.catalog,f.metadata);
  assert.match(sql,/REVIEW ONLY/);assert.match(sql,/CREATE TABLE public\."fixture"/);assert.match(sql,/uuid DEFAULT gen_random_uuid\(\) NOT NULL/);assert.match(sql,/CONSTRAINT "fixture_pkey" PRIMARY KEY/);
  assert.ok(sql.indexOf('ENABLE ROW LEVEL SECURITY')<sql.indexOf('GRANT SELECT'));assert.match(sql,/REVOKE ALL PRIVILEGES .* FROM PUBLIC, anon, authenticated, service_role/);assert.match(sql,/TO "service_role"/);assert.doesNotMatch(sql,/CREATE UNIQUE INDEX/);
});
test('catalog candidate refuses broader grants, absent RLS and unsupported DDL',()=>{
  let f=catalogFixture();f.metadata.grants[1].grantee='authenticated';assert.throws(()=>buildCandidate(f.catalog,f.metadata),/Unexpected grant/);
  f=catalogFixture();f.catalog.relations[0].rls_enabled=false;assert.throws(()=>buildCandidate(f.catalog,f.metadata),/RLS evidence/);
  f=catalogFixture();f.metadata.columnDefinitions[0].default_expression='now(); ALTER TABLE fixture DISABLE ROW LEVEL SECURITY';assert.throws(()=>buildCandidate(f.catalog,f.metadata),/Unsupported SQL fragment/);
  f=catalogFixture();f.metadata.sequenceDependencies.push({relation:'fixture'});assert.throws(()=>buildCandidate(f.catalog,f.metadata),/sequence inventory/);
});
