'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {check,inventoryFromCheckout}=require('../scripts/reliability/release-preflight.cjs');
const {inspect}=require('../scripts/reliability/native-preflight.cjs');
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const a='aaaaaaaaaaaaaaaaaaaa',b='bbbbbbbbbbbbbbbbbbbb',now=Date.parse('2026-12-20T12:00:00Z');
const stage={projectRef:b,supabaseUrl:'https://'+b+'.supabase.co',dataMode:'synthetic',authMode:'isolated',billingMode:'test',aiMode:'mock'};
function fixture(){
 const f={slug:'fixture-function',verifyJwt:true,files:[{name:'index.ts',sha256:sha('source')}]},m={version:'20261220100000',name:'fixture_migration',sha256:sha('SQL')};
 const repo={schemaVersion:1,functions:[f],migrations:[m]};
 const live={schemaVersion:1,projectRef:a,capturedAt:'2026-12-20T10:00:00Z',functions:[{...structuredClone(f),version:1,status:'ACTIVE'}],migrations:[structuredClone(m)]};
 return {repo,live};
}
const run=(f,patch={})=>check(f.repo,f.live,{expectedProject:a,stage,now,...patch});
const codes=r=>r.blockers.map(x=>x.code);
test('matching fresh inventories and declared isolated staging contract pass the offline preflight',()=>{const result=run(fixture());assert.equal(result.passed,true);assert.equal(result.counts.exactMigrationSql,1);assert.ok(result.warnings.some(x=>x.includes('declarative')));});
test('missing deployed function, undeployed function, missing file and source change fail closed',()=>{
 const f=fixture();f.live.functions.push({slug:'live-extra',version:1,status:'ACTIVE',verifyJwt:true,files:[{name:'index.ts',sha256:sha('extra')}]});
 f.repo.functions.push({slug:'repo-extra',files:[{name:'index.ts',sha256:sha('extra')}]});f.live.functions[0].files.push({name:'helper.ts',sha256:sha('helper')});f.repo.functions[0].files[0].sha256=sha('modified');
 assert.deepEqual(new Set(codes(run(f))),new Set(['MISSING_FUNCTION_SOURCE','UNDEPLOYED_FUNCTION','MISSING_FUNCTION_FILE','FUNCTION_SOURCE_DRIFT']));
});
test('same migration name with a different version is not counted as applied',()=>{
 const f=fixture();f.repo.migrations[0].version='20261220090000';const r=run(f);assert.equal(r.passed,false);assert.equal(r.counts.exactMigrationIds,0);assert.ok(codes(r).includes('LIVE_MIGRATION_NOT_TRACKED'));assert.ok(codes(r).includes('REPOSITORY_MIGRATION_NOT_APPLIED'));
});
test('same migration ID with different SQL is blocked',()=>{const f=fixture();f.repo.migrations[0].sha256=sha('changed');assert.ok(codes(run(f)).includes('MIGRATION_SQL_DRIFT'));});
test('function verification policy must be explicit and match production',()=>{const f=fixture();delete f.repo.functions[0].verifyJwt;assert.ok(codes(run(f)).includes('JWT_CONFIG_UNVERIFIED'));f.repo.functions[0].verifyJwt=false;assert.ok(codes(run(f)).includes('JWT_CONFIG_DRIFT'));});
test('stale, wrong-project and future inventory cannot approve a release',()=>{
 const f=fixture();f.live.projectRef=b;f.live.capturedAt='2026-12-18T10:00:00Z';assert.deepEqual(codes(run(f)).slice(0,2),['WRONG_LIVE_PROJECT','STALE_INVENTORY']);
 f.live.projectRef=a;f.live.capturedAt='2026-12-21T10:00:00Z';assert.ok(codes(run(f)).includes('STALE_INVENTORY'));
});
test('staging must be separate, with synthetic data and mock AI',()=>{
 assert.ok(codes(run(fixture(),{stage:null})).includes('NO_STAGING_CONTRACT'));
 const r=run(fixture(),{stage:{...stage,projectRef:a,aiMode:'live'}});
 assert.deepEqual(new Set(codes(r)),new Set(['UNSAFE_STAGING_PROJECT','STAGING_URL_MISMATCH','UNSAFE_STAGING_SERVICES']));
});
test('malformed, empty or ambiguous evidence fails closed',()=>{
 const f=fixture();f.live.functions=[];assert.throws(()=>run(f),/incomplete/);
 const g=fixture();g.live.migrations.push({...g.live.migrations[0]});assert.throws(()=>run(g),/duplicate/);
 const h=fixture();h.live.functions[0].files[0].name='../index.ts';assert.throws(()=>run(h),/Malformed/);
});
function temp(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'nahtive-infra-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return {root,put(p,s){p=path.join(root,p);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,typeof s==='string'?s:JSON.stringify(s));}};}
test('local repository inventory hashes production source, excludes test files and fails closed on shared layout',t=>{
 const {root,put}=temp(t);put('supabase/functions/example/index.ts','source');put('supabase/functions/example/index.test.ts','test code');put('supabase/migrations/20261220100000_example.sql','SQL');
 const inv=inventoryFromCheckout(root);assert.deepEqual(inv.functions[0].files,[{name:'index.ts',sha256:sha('source')}]);assert.equal(inv.migrations[0].sha256,sha('SQL'));
 put('supabase/functions/_shared/helper.ts','shared');assert.throws(()=>inventoryFromCheckout(root),/Unsupported/);
});
function nativeFixture(t){
 const {root,put}=temp(t);const deps=Object.fromEntries(['@capacitor/core','@capacitor/cli','@capacitor/android','@capacitor/ios','@capgo/capacitor-social-login','@capacitor-firebase/analytics'].map(n=>[n,'9.2.0']));
 put('package.json',{dependencies:deps});put('package-lock.json',{packages:{'':{dependencies:deps},...Object.fromEntries(Object.keys(deps).map(n=>['node_modules/'+n,{version:deps[n]}]))}});
 for(const n of Object.keys(deps))put('node_modules/'+n+'/package.json',{version:deps[n]});
 put('capacitor.config.json',{appId:'com.example.fixture',webDir:'www'});
 for(const p of ['android/build.gradle','android/app/build.gradle','android/app/src/main/AndroidManifest.xml','ios/App/App.xcodeproj/project.pbxproj','ios/App/App/AppDelegate.swift','ios/App/App/CapacitorView.swift','ios/App/App/Info.plist','ios/App/CapApp-SPM/Package.swift','ios/App/App.xcodeproj/project.xcworkspace/xcshareddata/swiftpm/Package.resolved','android/gradle/wrapper/gradle-wrapper.properties'])put(p,'fixture');
 for(const dir of ['www','ios/App/App/public','android/app/src/main/assets/public']){put(dir+'/index.html','<script src="/src/audio/module.js"></script>');put(dir+'/src/audio/module.js','module');}
 put('android/app/google-services.json','secret-fixture-android');put('ios/App/App/GoogleService-Info.plist','secret-fixture-ios');return {root,put};
}
test('native fixture fingerprints copied HTML and modules without disclosing Firebase config',t=>{
 const {root}=nativeFixture(t),r=inspect(root);assert.equal(r.passed,true);assert.equal(r.checkedAssetCount,2);assert.ok(!JSON.stringify(r).includes('secret-fixture'));assert.ok(!Object.keys(r.files).some(f=>f.includes('GoogleService')||f.includes('google-services')));
});
test('native stale or absent assets and dependency skew are reported without writing files',t=>{
 const {root,put}=nativeFixture(t);put('ios/App/App/public/src/audio/module.js','stale');fs.unlinkSync(path.join(root,'android/app/src/main/assets/public/index.html'));put('node_modules/@capacitor/ios/package.json',{version:'9.1.0'});
 const r=inspect(root);assert.equal(r.passed,false);assert.ok(codes(r).includes('NATIVE_ASSET_DRIFT'));assert.ok(codes(r).includes('NATIVE_ASSET_MISSING'));assert.ok(codes(r).includes('DEPENDENCY_DRIFT'));assert.equal(fs.readFileSync(path.join(root,'ios/App/App/public/src/audio/module.js'),'utf8'),'stale');
});
