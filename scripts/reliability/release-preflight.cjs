#!/usr/bin/env node
'use strict';
// Read-only, offline release preflight. This tool never connects to a provider,
// runs SQL, installs packages, builds, deploys, or mutates the checked directory.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const isHash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const validRef=x=>typeof x==='string'&&/^[a-z0-9]{20}$/.test(x);
const validSlug=x=>typeof x==='string'&&/^[a-z0-9][a-z0-9_-]*$/.test(x);
const validFile=x=>typeof x==='string'&&x.length>0&&!x.startsWith('/')&&!x.split('/').some(p=>!p||p==='.'||p==='..')&&!x.includes('\\');
const validVersion=x=>typeof x==='string'&&/^\d{12,14}$/.test(x);
const testFile=x=>/\.(test|spec)\.[cm]?[jt]sx?$/.test(x);

function inventoryFromCheckout(root){
  const functions=[],migrations=[];
  const dir=p=>fs.readdirSync(p,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name));
  const walk=(base,at='')=>dir(path.join(base,at)).flatMap(item=>{
    const file=at?at+'/'+item.name:item.name;
    if(item.isSymbolicLink())throw Error('Symlinks not allowed in release source inventory: '+file);
    if(item.isDirectory())return walk(base,file);
    if(!item.isFile())throw Error('Unexpected source entry: '+file);
    return [{name:file,sha256:hash(fs.readFileSync(path.join(base,file)))}];
  });
  for(const f of dir(path.join(root,'supabase','functions'))){
    if(!f.isDirectory()||f.name.startsWith('_')||f.name.startsWith('.')){
      // Shared files cannot be reliably mapped to deployed bundles by this tool.
      throw Error('Unsupported shared or nonfunction source. Review bundle layout before release.');
    }
    const files=walk(path.join(root,'supabase','functions',f.name)).filter(x=>!testFile(x.name));
    functions.push({slug:f.name,files});
  }
  for(const file of dir(path.join(root,'supabase','migrations'))){
    const m=file.name.match(/^(\d{12,14})_([a-zA-Z0-9_-]+)\.sql$/);
    if(!file.isFile()||!m)throw Error('Unrecognized migration filename: '+file.name);
    migrations.push({version:m[1],name:m[2],sha256:hash(fs.readFileSync(path.join(root,'supabase','migrations',file.name)))});
  }
  return {schemaVersion:1,functions,migrations};
}
function validateInventory(inv,live){
  if(!inv||inv.schemaVersion!==1||!Array.isArray(inv.functions)||!inv.functions.length||!Array.isArray(inv.migrations)||!inv.migrations.length)throw Error('Missing or incomplete '+(live?'live':'repository')+' inventory.');
  if(live&&(!validRef(inv.projectRef)||!/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(inv.capturedAt||'')||!Number.isFinite(Date.parse(inv.capturedAt))))throw Error('Live inventory requires project reference and capture date.');
  const slugs=new Set(),versions=new Set();
  for(const f of inv.functions){
    if(!validSlug(f.slug)||slugs.has(f.slug)||!Array.isArray(f.files)||!f.files.length)throw Error('Malformed or duplicate function inventory.');
    if(live&&(!Number.isInteger(f.version)||f.version<1||typeof f.verifyJwt!=='boolean'||typeof f.status!=='string'))throw Error('Missing live function metadata.');
    slugs.add(f.slug);const names=new Set();
    for(const file of f.files){if(!validFile(file.name)||!isHash(file.sha256)||names.has(file.name))throw Error('Malformed or duplicate function file inventory.');names.add(file.name);}
  }
  for(const m of inv.migrations){
    if(!validVersion(m.version)||versions.has(m.version)||typeof m.name!=='string'||!/^[a-zA-Z0-9_-]+$/.test(m.name)||!isHash(m.sha256))throw Error('Malformed or duplicate migration inventory.');
    versions.add(m.version);
  }
}
function check(repo,live,{expectedProject,stage=null,now=Date.now(),maxAgeHours=24}={}){
  validateInventory(repo,false);validateInventory(live,true);
  if(!validRef(expectedProject))throw Error('Explicit production project reference is required.');
  const blockers=[],warnings=[],add=(code,detail)=>blockers.push({code,detail});
  if(live.projectRef!==expectedProject)add('WRONG_LIVE_PROJECT','Inventory project does not match the expected production project.');
  const age=now-Date.parse(live.capturedAt);
  if(!Number.isFinite(age)||age<0||age>maxAgeHours*3600000)add('STALE_INVENTORY','Live inventory must be current and not future-dated.');
  const repoFunctions=new Map(repo.functions.map(x=>[x.slug,x])),liveFunctions=new Map(live.functions.map(x=>[x.slug,x]));
  let matchedFiles=0;
  for(const f of live.functions){
    const r=repoFunctions.get(f.slug);
    if(f.status!=='ACTIVE')add('INACTIVE_FUNCTION',f.slug);
    if(!r){add('MISSING_FUNCTION_SOURCE',f.slug);continue;}
    if(typeof r.verifyJwt!=='boolean')add('JWT_CONFIG_UNVERIFIED',f.slug);
    else if(r.verifyJwt!==f.verifyJwt)add('JWT_CONFIG_DRIFT',f.slug);
    const a=new Map(r.files.map(x=>[x.name,x])),b=new Map(f.files.map(x=>[x.name,x]));
    for(const file of f.files){
      const candidate=a.get(file.name);
      if(!candidate)add('MISSING_FUNCTION_FILE',f.slug+'/'+file.name);
      else if(candidate.sha256!==file.sha256)add('FUNCTION_SOURCE_DRIFT',f.slug+'/'+file.name);
      else matchedFiles++;
    }
    for(const file of r.files)if(!b.has(file.name))add('UNDEPLOYED_FUNCTION_FILE',f.slug+'/'+file.name);
  }
  for(const f of repo.functions)if(!liveFunctions.has(f.slug))add('UNDEPLOYED_FUNCTION',f.slug);
  const repoMigrations=new Map(repo.migrations.map(m=>[m.version,m])),liveMigrations=new Map(live.migrations.map(m=>[m.version,m]));
  let exactIds=0,exactSql=0;
  for(const m of live.migrations){
    const r=repoMigrations.get(m.version);
    if(!r){
      const alias=repo.migrations.find(x=>x.name===m.name);
      add('LIVE_MIGRATION_NOT_TRACKED',m.version+' '+m.name+(alias?' (same name, different version: '+alias.version+')':''));
    }else{
      if(r.name!==m.name)add('MIGRATION_NAME_DRIFT',m.version);
      else exactIds++;
      if(r.sha256!==m.sha256)add('MIGRATION_SQL_DRIFT',m.version+' '+m.name);
      else if(r.name===m.name)exactSql++;
    }
  }
  for(const m of repo.migrations)if(!liveMigrations.has(m.version))add('REPOSITORY_MIGRATION_NOT_APPLIED',m.version+' '+m.name);
  if(!stage)add('NO_STAGING_CONTRACT','No separate staging configuration supplied.');
  else{
    if(!validRef(stage.projectRef)||stage.projectRef===expectedProject||stage.projectRef===live.projectRef)add('UNSAFE_STAGING_PROJECT','Staging must use a different valid Supabase project reference.');
    if(stage.supabaseUrl!=='https://'+stage.projectRef+'.supabase.co')add('STAGING_URL_MISMATCH','Staging requires its own exact HTTPS project URL.');
    if(stage.dataMode!=='synthetic'||stage.authMode!=='isolated'||stage.billingMode!=='test'||stage.aiMode!=='mock')add('UNSAFE_STAGING_SERVICES','Require synthetic data, isolated auth, test billing and mock AI for automated staging checks.');
    warnings.push('Staging configuration is declarative: this check does not verify credentials, live network routing, database grants, or provider mode.');
  }
  warnings.push('Exact migration bytes are conservative: formatting/comment drift requires review; same-name aliases are not applied migrations.');
  warnings.push('This is an inventory preflight, not authorization to deploy or a substitute for staging, signed release and device tests.');
  return {passed:blockers.length===0,counts:{repositoryFunctions:repo.functions.length,liveFunctions:live.functions.length,matchedFunctionFiles:matchedFiles,repositoryMigrations:repo.migrations.length,liveMigrations:live.migrations.length,exactMigrationIds:exactIds,exactMigrationSql:exactSql},blockers,warnings};
}
function cli(argv){
  const args={};
  for(let i=0;i<argv.length;i+=2){const key=argv[i],value=argv[i+1];if(!['--repo','--repo-inventory','--live-inventory','--expected-project','--staging-contract'].includes(key)||!value||value.startsWith('--')||key in args)throw Error('Invalid argument. See docs/reliability/phase-4-1.md.');args[key]=value;}
  if(Boolean(args['--repo'])===Boolean(args['--repo-inventory'])||!args['--live-inventory']||!args['--expected-project'])throw Error('Supply one repository source, a live inventory and expected production reference.');
  const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
  const repo=args['--repo']?inventoryFromCheckout(args['--repo']):read(args['--repo-inventory']);
  const result=check(repo,read(args['--live-inventory']),{expectedProject:args['--expected-project'],stage:args['--staging-contract']?read(args['--staging-contract']):null});
  console.log(JSON.stringify(result,null,2));return result.passed?0:2;
}
module.exports={inventoryFromCheckout,check,cli};
if(require.main===module){try{process.exitCode=cli(process.argv.slice(2));}catch(e){console.error('PREFLIGHT BLOCKED: '+e.message);process.exitCode=2;}}
