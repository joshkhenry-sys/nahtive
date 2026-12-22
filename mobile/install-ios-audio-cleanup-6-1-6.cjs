#!/usr/bin/env node
'use strict';
// Update only an already-working Phase 6.1.5 local iOS installation.
// No app HTML, web assets, Android, authentication or AI settings are changed.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const MARK='// NAHTIVE_IOS_DUPLEX_AUDIO_V1';
const REGISTER='bridge?.registerPluginInstance(NahtiveDuplexAudioPlugin())';
const BASELINE='4112c757c77b155d79c22845706f610a13fe955466c90591c4dc940e22a12f4d';
const normalized=s=>s.replace(/\r\n/g,'\n').trimEnd()+'\n';
const hash=s=>crypto.createHash('sha256').update(normalized(s)).digest('hex');
function inspect(root,source){
 const dir=path.join(root,'ios/App/App');
 const files=fs.readdirSync(dir,{withFileTypes:true}).filter(f=>f.isFile()&&f.name.endsWith('.swift')).map(f=>{const file=path.join(dir,f.name);return{file,old:fs.readFileSync(file,'utf8')};});
 const matches=files.filter(f=>f.old.includes(MARK)||f.old.includes(REGISTER));
 if(matches.length!==1)throw Error('Expected exactly one existing 6.1.5 native audio installation. No files changed.');
 const f=matches[0],i=f.old.indexOf(MARK);
 if(i<0||f.old.split(MARK).length!==2||f.old.split(REGISTER).length!==2||f.old.indexOf(REGISTER)>i)throw Error('Incomplete or ambiguous 6.1.5 installation. No files changed.');
 const candidate=normalized(fs.readFileSync(path.join(source,'mobile/NahtiveDuplexAudio.swift'),'utf8'));
 const suffix=f.old.slice(i);
 if(hash(suffix)!==BASELINE&&hash(suffix)!==hash(candidate))throw Error('Your native duplex code differs from the tested 6.1.5 build. No files changed; send us the Swift file so we can preserve your edits.');
 const prefix=f.old.slice(0,i);
 // In Apple's Xcode 26+ SDK this is the renamed, same HFP option.
 // Leave allowBluetoothA2DP and every other legacy plugin operation intact.
 const legacyFixes=(prefix.match(/\.allowBluetooth(?![A-Za-z0-9_])/g)||[]).length;
 const updatedPrefix=prefix.replace(/\.allowBluetooth(?![A-Za-z0-9_])/g,'.allowBluetoothHFP');
 return {...f,next:updatedPrefix+candidate,legacyFixes};
}
function parseSwift(text){
 const version=spawnSync('xcrun',['--sdk','iphoneos','--show-sdk-version'],{encoding:'utf8'});
 if(version.status!==0||Number.parseInt(version.stdout,10)<26||!Number.isFinite(Number.parseInt(version.stdout,10)))throw Error('This cleanup requires the Xcode 26 or later iOS SDK. No files changed.');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nahtive-swift-cleanup-'));
 try{const f=path.join(dir,'AppAudio.swift');fs.writeFileSync(f,text);const r=spawnSync('xcrun',['swiftc','-frontend','-parse',f],{encoding:'utf8'});if(r.status!==0)throw Error('Native Swift syntax check failed: '+(r.stderr||r.error?.message||'xcrun failed'));}
 finally{fs.rmSync(dir,{recursive:true,force:true});}
}
function install(project='.',source=path.resolve(__dirname,'..'),parse=parseSwift){
 const root=path.resolve(project),f=inspect(root,source);
 if(f.old===f.next)return 'Phase 6.1.6 iOS audio cleanup already installed.';
 parse(f.next);
 const backup=fs.mkdtempSync(path.join(root,'.nahtive-phase-6-1-6-backup-'));
 const dest=path.join(backup,path.relative(root,f.file));
 fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,f.old,{flag:'wx'});
 const temp=f.file+'.'+process.pid+'.tmp';
 try{fs.writeFileSync(temp,f.next,{flag:'wx',mode:fs.statSync(f.file).mode});fs.renameSync(temp,f.file);}
 finally{if(fs.existsSync(temp))fs.unlinkSync(temp);}
 return 'Phase 6.1.6 iOS-only audio cleanup installed. Legacy Bluetooth references updated: '+f.legacyFixes+'\nBackup: '+dest+'\nOpen Xcode and rebuild. Your existing live Converse configuration is unchanged.';
}
if(require.main===module){try{console.log(install(process.argv[2]||'.'));}catch(e){console.error(e.message);process.exitCode=2;}}
module.exports={install,inspect};
