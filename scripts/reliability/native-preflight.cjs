#!/usr/bin/env node
'use strict';
// Read-only checks of an existing Capacitor checkout. Never install or sync.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const digest=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const tracked=['@capacitor/core','@capacitor/cli','@capacitor/android','@capacitor/ios','@capgo/capacitor-social-login','@capacitor-firebase/analytics'];
function inspect(root){
  const blockers=[],warnings=[],files={},dependencies={};
  const add=(code,detail)=>blockers.push({code,detail});
  const full=p=>path.join(root,p);
  const exists=p=>{try{return fs.statSync(full(p)).isFile();}catch{return false;}};
  const read=p=>JSON.parse(fs.readFileSync(full(p),'utf8'));
  for(const p of ['package.json','package-lock.json','capacitor.config.json','www/index.html','android/build.gradle','android/app/build.gradle','android/app/src/main/AndroidManifest.xml','ios/App/App.xcodeproj/project.pbxproj','ios/App/App/AppDelegate.swift','ios/App/App/CapacitorView.swift','ios/App/App/Info.plist','ios/App/CapApp-SPM/Package.swift','ios/App/App.xcodeproj/project.xcworkspace/xcshareddata/swiftpm/Package.resolved','android/gradle/wrapper/gradle-wrapper.properties']){
    if(exists(p))files[p]=digest(full(p));else add('FILE_MISSING',p);
  }
  let lock,pkg,config;
  try{lock=read('package-lock.json');pkg=read('package.json');if(!lock.packages?.[''])throw Error('unsupported npm lock');}catch{add('INVALID_LOCK','package.json/package-lock.json missing or invalid');}
  try{config=read('capacitor.config.json');if(typeof config.appId!=='string'||config.webDir!=='www')add('CAPACITOR_CONFIG','Expected a valid app identifier and www web directory.');}catch{add('CAPACITOR_CONFIG','Missing/invalid capacitor.config.json');}
  if(lock&&pkg){
    for(const name of tracked){
      const declared=pkg.dependencies?.[name]??pkg.devDependencies?.[name];
      const lockedDecl=lock.packages?.['']?.dependencies?.[name]??lock.packages?.['']?.devDependencies?.[name];
      const locked=lock.packages?.['node_modules/'+name]?.version;
      let installed;try{installed=read('node_modules/'+name+'/package.json').version;}catch{}
      dependencies[name]={declared:declared??null,locked:locked??null,installed:installed??null};
      if(!declared||declared!==lockedDecl||!locked||locked!==installed)add('DEPENDENCY_DRIFT',name);
    }
    const sdk=tracked.slice(0,4).map(n=>dependencies[n].locked);
    if(!sdk.every(v=>typeof v==='string'&&v===sdk[0]))add('CAPACITOR_VERSION_SKEW','Core, CLI and platform SDK lock versions must align.');
  }
  // Inspect only relative scripts needed by the current HTML. Do not hash or
  // report Google service config, signing files, .env or key values.
  const required=new Set(['index.html']);
  if(exists('www/index.html')){
    const html=fs.readFileSync(full('www/index.html'),'utf8');
    for(const m of html.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)){
      const src=m[1];
      if(/^(?:https?:)?\/\//i.test(src)||/^[a-z][a-z0-9+.-]*:/i.test(src))continue;
      const local=src.replace(/^\/(?!\/)/,'').replace(/^\.\//,'').split(/[?#]/)[0];
      if(!local||local.split('/').some(p=>!p||p==='.'||p==='..')||local.includes('\\')){add('UNSAFE_SCRIPT_PATH','Unrecognized local script reference.');continue;}
      required.add(local);
    }
  }
  for(const asset of required){
    const src='www/'+asset;
    if(!exists(src)){add('WEB_ASSET_MISSING',src);continue;}
    const expected=digest(full(src));
    for(const [platform,dir] of [['ios','ios/App/App/public'],['android','android/app/src/main/assets/public']]){
      const p=dir+'/'+asset;if(!exists(p))add('NATIVE_ASSET_MISSING',platform+': '+asset);
      else if(digest(full(p))!==expected)add('NATIVE_ASSET_DRIFT',platform+': '+asset);
    }
  }
  const firebase={android:exists('android/app/google-services.json'),ios:exists('ios/App/App/GoogleService-Info.plist')};
  if(!firebase.android||!firebase.ios)add('FIREBASE_CONFIG_MISSING','One or both platform config files are absent.');
  warnings.push('Firebase config presence is not target membership, signing, OAuth or analytics verification.');
  warnings.push('This is a read-only fingerprint, not a reproducible build or device test. Build tool versions, signing, entitlements and native audio require further verification.');
  return {passed:blockers.length===0,node:process.version,appId:typeof config?.appId==='string'?config.appId:null,dependencies,files,checkedAssetCount:required.size,firebase,blockers,warnings};
}
module.exports={inspect};
if(require.main===module){try{if(process.argv.length!==4||process.argv[2]!=='--root')throw Error('Usage: node native-preflight.cjs --root /path/to/nahtive');const report=inspect(path.resolve(process.argv[3]));console.log(JSON.stringify(report,null,2));process.exitCode=report.passed?0:2;}catch(e){console.error('NATIVE PREFLIGHT BLOCKED: '+e.message);process.exitCode=2;}}
