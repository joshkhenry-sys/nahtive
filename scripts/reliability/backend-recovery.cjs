#!/usr/bin/env node
'use strict';
// Local read-only verification/reconciliation. Never executes SQL or deploys.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const validHash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const validRef=x=>typeof x==='string'&&/^[a-z0-9]{20}$/.test(x);
const validName=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]+$/.test(x);
const validRel=x=>typeof x==='string'&&x.length>0&&x.split('/').every(p=>/^[a-zA-Z0-9_.-]+$/.test(p)&&p!=='.'&&p!=='..');
function fileBytes(root,rel){
  if(!validRel(rel))throw Error('Unsafe archive path');
  let p=path.resolve(root);
  if(fs.lstatSync(p).isSymbolicLink())throw Error('Recovery root is a symlink');
  for(const segment of rel.split('/')){
    p=path.join(p,segment);
    if(fs.lstatSync(p).isSymbolicLink())throw Error('Symlink in recovery package: '+rel);
  }
  if(!fs.statSync(p).isFile())throw Error('Not a file: '+rel);
  return fs.readFileSync(p);
}
function listFiles(root,at=''){
  const result=[];
  for(const ent of fs.readdirSync(path.join(root,at),{withFileTypes:true})){
    const rel=at?at+'/'+ent.name:ent.name;
    if(!validRel(rel)||ent.isSymbolicLink())throw Error('Unsafe archive entry: '+rel);
    if(ent.isDirectory())result.push(...listFiles(root,rel));
    else if(ent.isFile())result.push(rel);
    else throw Error('Unsupported archive entry: '+rel);
  }
  return result.sort();
}
function verifyRecovery(root,{expectedProject,expectedInventory}={}){
  if(!validRef(expectedProject))throw Error('Explicit expected source project reference required');
  const manifest=JSON.parse(fileBytes(root,'manifest.json').toString('utf8'));
  if(manifest.formatVersion!==1||manifest.projectRef!==expectedProject||!Array.isArray(manifest.functions)||!manifest.functions.length||!Array.isArray(manifest.migrations)||!manifest.migrations.length||!Array.isArray(manifest.supportFiles))throw Error('Incomplete manifest or wrong source project');
  const files=new Map(),functions=new Map(),migrations=new Map();
  const include=(rel,e)=>{
    if(files.has(rel)||!validHash(e.sha256)||!Number.isSafeInteger(e.bytes)||e.bytes<1)throw Error('Invalid or repeated checksum entry: '+rel);
    const body=fileBytes(root,rel);
    if(body.length!==e.bytes||hash(body)!==e.sha256)throw Error('Recovery bytes do not match manifest: '+rel);
    files.set(rel,e.sha256);
  };
  for(const f of manifest.functions){
    if(!validName(f.slug)||functions.has(f.slug)||!Number.isSafeInteger(f.version)||f.version<1||typeof f.verifyJwt!=='boolean'||f.status!=='ACTIVE'||!Array.isArray(f.files)||!f.files.length)throw Error('Invalid function metadata');
    functions.set(f.slug,f);
    const names=new Set();
    for(const e of f.files){
      if(!validRel(e.name)||names.has(e.name))throw Error('Invalid function source name');
      names.add(e.name);include('edge-functions/'+f.slug+'/'+e.name,e);
    }
    if(!names.has('index.ts')&&!names.has('index.js'))throw Error('Missing recognized function entry point: '+f.slug);
  }
  for(const m of manifest.migrations){
    if(!/^\d{14}$/.test(m.version)||!validName(m.name)||migrations.has(m.version)||m.statementCount!==1)throw Error('Unexpected or ambiguous historical migration record');
    migrations.set(m.version,m);include('migrations/'+m.version+'_'+m.name+'.sql',m);
  }
  for(const e of manifest.supportFiles){
    if(!validRel(e.path)||e.path==='manifest.json'||e.path.startsWith('migrations/')||e.path.startsWith('edge-functions/'))throw Error('Invalid supporting file');
    include(e.path,e);
  }
  const actual=listFiles(root),listed=['manifest.json',...files.keys()].sort();
  if(JSON.stringify(actual)!==JSON.stringify(listed))throw Error('Unexpected or omitted archive files');
  let externalInventoryMatched=false;
  if(expectedInventory){
    const inv=expectedInventory.production??expectedInventory;
    if(inv.schemaVersion!==1||inv.projectRef!==expectedProject||!Array.isArray(inv.functions)||!Array.isArray(inv.migrations)||inv.functions.length!==functions.size||inv.migrations.length!==migrations.size)throw Error('External inventory incompatible with recovery');
    const seenF=new Set(),seenM=new Set();
    for(const f of inv.functions){
      const actual=functions.get(f.slug);
      if(seenF.has(f.slug)||!actual||f.version!==actual.version||f.verifyJwt!==actual.verifyJwt||f.status!==actual.status||!Array.isArray(f.files)||f.files.length!==actual.files.length)throw Error('External function inventory drift: '+f.slug);
      seenF.add(f.slug);const names=new Set();
      for(const e of f.files){if(names.has(e.name)||actual.files.find(a=>a.name===e.name)?.sha256!==e.sha256)throw Error('External source checksum drift: '+f.slug);names.add(e.name);}
    }
    for(const m of inv.migrations){
      const actual=migrations.get(m.version);
      if(seenM.has(m.version)||!actual||actual.name!==m.name||actual.sha256!==m.sha256)throw Error('External migration inventory drift: '+m.version);
      seenM.add(m.version);
    }
    externalInventoryMatched=true;
  }
  return {integrityVerified:true,externalInventoryMatched,functions:functions.size,functionSourceFiles:[...functions.values()].reduce((n,f)=>n+f.files.length,0),migrations:migrations.size,verifiedFiles:files.size,warning:'Integrity and inventory comparison only. Never replay this archive on production; schema reconstruction and authorization still require isolated database testing.'};
}
function outerAsciiWhitespace(buffer){
  // Do not normalize SQL strings, comments, statement boundaries, or internal whitespace.
  let start=0,end=buffer.length;
  const whitespace=n=>n===9||n===10||n===11||n===12||n===13||n===32;
  while(start<end&&whitespace(buffer[start]))start++;
  while(end>start&&whitespace(buffer[end-1]))end--;
  return buffer.subarray(start,end);
}
function migrationDirectory(dir){
  const map=new Map();
  if(fs.lstatSync(dir).isSymbolicLink())throw Error('Migration directory symlink');
  for(const e of fs.readdirSync(dir,{withFileTypes:true})){
    const m=e.name.match(/^(\d{12,14})_([a-zA-Z0-9_-]+)\.sql$/);
    if(!e.isFile()||e.isSymbolicLink()||!m||map.has(m[1]))throw Error('Unexpected or duplicate migration: '+e.name);
    map.set(m[1],{version:m[1],name:m[2],file:e.name,body:fs.readFileSync(path.join(dir,e.name))});
  }
  if(!map.size)throw Error('Migration directory is empty');
  return map;
}
function compareMigrations(repositoryDir,recoveredDir){
  const repo=migrationDirectory(repositoryDir),live=migrationDirectory(recoveredDir);
  const rows=[];
  for(const r of repo.values()){
    const same=live.get(r.version);
    const aliases=[...live.values()].filter(x=>x.name===r.name);
    const m=same??(aliases.length===1?aliases[0]:null);
    let alignment=same?(same.name===r.name?'same-id':'same-id-name-mismatch'):m?'same-name-different-id':aliases.length>1?'ambiguous-name':'no-match';
    let bytes='unavailable';
    if(m)bytes=r.body.equals(m.body)?'identical':outerAsciiWhitespace(r.body).equals(outerAsciiWhitespace(m.body))?'outer-whitespace-only':'different';
    rows.push({repositoryVersion:r.version,repositoryName:r.name,liveVersion:m?.version??null,liveName:m?.name??null,alignment,bytes});
  }
  rows.sort((a,b)=>a.repositoryVersion.localeCompare(b.repositoryVersion));
  return {rows,liveOnly:[...live.values()].filter(x=>!repo.has(x.version)).map(x=>({version:x.version,name:x.name})).sort((a,b)=>a.version.localeCompare(b.version)),repositoryOnly:[...repo.values()].filter(x=>!live.has(x.version)).map(x=>({version:x.version,name:x.name})).sort((a,b)=>a.version.localeCompare(b.version)),warning:'Same-name/different-ID and byte differences are reconciliation evidence only. Do not repair migration history or replay automatically.'};
}
function cli(argv){
  const args={};
  for(let i=0;i<argv.length;i+=2){const k=argv[i],v=argv[i+1];if(!['--recovery','--expected-project','--expected-inventory','--repository-migrations'].includes(k)||!v||v.startsWith('--')||k in args)throw Error('Invalid recovery verification argument');args[k]=v;}
  if(!args['--recovery']||!args['--expected-project']||!args['--expected-inventory'])throw Error('Provide --recovery, --expected-project and independently captured --expected-inventory');
  const checked=verifyRecovery(args['--recovery'],{expectedProject:args['--expected-project'],expectedInventory:JSON.parse(fs.readFileSync(args['--expected-inventory'],'utf8'))});
  const comparisons=args['--repository-migrations']?compareMigrations(args['--repository-migrations'],path.join(args['--recovery'],'migrations')):undefined;
  console.log(JSON.stringify({checked,comparisons},null,2));
  return 0;
}
module.exports={verifyRecovery,compareMigrations};
if(require.main===module){try{process.exitCode=cli(process.argv.slice(2));}catch(e){console.error('RECOVERY BLOCKED: '+e.message);process.exitCode=2;}}
