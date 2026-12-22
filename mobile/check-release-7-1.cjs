#!/usr/bin/env node
'use strict';
// Read-only local preflight: no provider requests, no builds, no writes.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {patch,nativeConfig}=require('./install-native-converse-6-1.cjs');
const SOURCE=path.resolve(__dirname,'..');
const AUDIO=['converse-pilot-client.js','converse-pilot-worklet.js','converse-pilot-ui.js','converse-pilot-native-audio.js','converse-pilot-native-isolation.js'];
const CONFIG='src/audio/converse-pilot-config.js';
const REQUIRED=['index.html',CONFIG,...AUDIO.map(n=>'src/audio/'+n)];
const NATIVE={
 ios:{assets:'ios/App/App/public',config:'ios/App/App/capacitor.config.json'},
 android:{assets:'android/app/src/main/assets/public',config:'android/app/src/main/assets/capacitor.config.json'}
};
const MARK='// NAHTIVE_IOS_DUPLEX_AUDIO_V1',REGISTER='bridge?.registerPluginInstance(NahtiveDuplexAudioPlugin())';
const normalize=s=>s.replace(/\r\n/g,'\n').trimEnd()+'\n';
const hash=b=>createHash('sha256').update(b).digest('hex');
const makeLaunch=s=>s.replace('founderOnly:true,',"founderOnly:true,subscriberEndpoint:'wss://vhjnjajxfvpxvvdfxzmo.supabase.co/functions/v1/converse-live-subscriber',subscriberFounder:true,");
const liveDuplex=nativeConfig.replace('founderOnly:true,','founderOnly:true,nativeDuplexRequired:platform==="ios",nativeDuplexDiagnosticOnly:platform==="ios"&&false,');
const productionPlain=makeLaunch(nativeConfig),productionDuplex=makeLaunch(liveDuplex);
function preflight(project='.',{source=SOURCE,platform='both'}={}){
 if(!['ios','android','both'].includes(platform))throw Error('Choose ios, android, or both.');
 const root=path.resolve(project),checks=[],assets={},platforms=platform==='both'?['ios','android']:[platform];
 const add=(scope,status,code,detail)=>checks.push({scope,status,code,detail});
 const checked=(scope,ok,code,good,bad)=>add(scope,ok?'pass':'block',code,ok?good:bad);
 const read=(base,rel)=>{try{const f=path.join(base,rel);if(!fs.statSync(f).isFile())return null;return fs.readFileSync(f);}catch{return null;}};
 const configOK=(rel,scope)=>{
  const b=read(root,rel);let c;
  try{c=JSON.parse(b?.toString()??'');}catch{}
  const s=c?.server;
  const ok=!!c&&typeof c==='object'&&!Array.isArray(c)&&(!c.webDir||c.webDir==='www')&&(!s||(typeof s==='object'&&!Array.isArray(s)&&!s.url&&(!s.hostname||s.hostname==='localhost')&&(!s.iosScheme||s.iosScheme==='capacitor')&&(!s.androidScheme||s.androidScheme==='https')&&!s.cleartext));
  checked(scope,ok,'capacitor_config','Recognized local Capacitor configuration.','Missing, invalid or custom Capacitor configuration; review before release.');
 };
 // The generated native configurations are authoritative for the installed
 // platforms. A root JSON configuration, if present, must agree as well.
 if(fs.existsSync(path.join(root,'capacitor.config.json')))configOK('capacitor.config.json','www');
 for(const rel of REQUIRED){
  const b=read(root,'www/'+rel);
  assets[rel]=b;
  if(!b)add('www','block','missing_asset','Missing '+rel);
 }
 const config=assets[CONFIG]?.toString();
 const live=config===productionDuplex||config===productionPlain;
 checked('www',live,'production_config','Subscriber route and founder access configured for release.','Install current Phase 6.8+ native assets; pilot-only, diagnostic, or unknown config is not release-ready.');
 if(platforms.includes('ios'))checked('ios',config===productionDuplex,'ios_live_duplex','Live native duplex mode selected; offline tone test disabled.','iOS requires the previously verified live native duplex configuration.');
 const html=assets['index.html']?.toString();
 let patched=false;
 if(html){try{patched=patch(html,source)===html;}catch{}}
 checked('www',patched,'inline_hooks','Converse hooks are current and syntactically valid.','Existing inline Converse hooks are missing, stale or unsupported. Run the reviewed installer.');
 // The current app intentionally supports only private Android Stripe
 // checkout and recognition of existing entitlements. That is not a
 // verified public-store purchase/restore flow.
 if(html?.includes('Private Android preview · Live Stripe checkout')||html?.includes('In-app subscriptions are not enabled in this build'))
  add('release','review','store_billing','Private-preview billing code detected. Public-store purchase, restore, renewal, cancellation and entitlement tests must be completed separately.');
 for(const name of AUDIO){
  const rel='src/audio/'+name,b=assets[rel],expected=read(source,rel);
  checked('www',!!b&&!!expected&&b.equals(expected),'source_asset_match',name+' matches the checked-out source.',name+' is missing or stale relative to the checked-out source.');
 }
 for(const target of platforms){
  const p=NATIVE[target];
  configOK(p.config,target);
  const mismatches=[];
  for(const rel of REQUIRED){const installed=read(root,p.assets+'/'+rel),b=assets[rel];if(!installed||!b||!installed.equals(b))mismatches.push(rel);}
  checked(target,mismatches.length===0,'bundled_assets_match','All seven Converse assets match www.', 'Missing or stale bundled assets: '+mismatches.join(', ')+'. Run npx cap copy '+target+'.');
  if(target==='ios'){
   const dir=path.join(root,'ios/App/App');let matches=[];
   try{matches=fs.readdirSync(dir,{withFileTypes:true}).filter(f=>f.isFile()&&f.name.endsWith('.swift')).map(f=>read(dir,f.name)?.toString()??'').filter(s=>s.includes(MARK)||s.includes(REGISTER));}catch{}
   const swift=matches[0]??'',i=swift.indexOf(MARK),expected=read(source,'mobile/NahtiveDuplexAudio.swift');
   const registered=matches.length===1&&swift.split(MARK).length===2&&swift.split(REGISTER).length===2&&swift.indexOf(REGISTER)<i;
   checked(target,registered,'ios_plugin_registration','A single native duplex plugin is registered.','Native duplex plugin missing or ambiguous. Preserve the working native project; do not reinstall blindly.');
   checked(target,registered&&!!expected&&normalize(swift.slice(i))===normalize(expected.toString()),'ios_native_revision','Native audio source matches the reviewed revision.','Native audio differs from the reviewed revision. Review local changes before building; do not overwrite blindly.');
   const plist=read(root,'ios/App/App/Info.plist')?.toString()??'';
   if(!/<key>\s*NSMicrophoneUsageDescription\s*<\/key>\s*<string>\s*[^<\s][^<]*<\/string>/i.test(plist))add(target,'review','ios_mic_permission','Confirm microphone purpose text in the final built Info.plist (may be supplied by build settings).');
   else add(target,'pass','ios_mic_permission','Microphone purpose text present in source Info.plist.');
  }else{
   const manifest=read(root,'android/app/src/main/AndroidManifest.xml')?.toString()??'';
   for(const permission of ['RECORD_AUDIO','INTERNET']){
    const ok=new RegExp('android:name\\s*=\\s*["\']android\\.permission\\.'+permission+'["\']').test(manifest);
    // Plugins can add permissions at manifest merge; the built manifest
    // must still be inspected manually before uploading a signed bundle.
    add(target,ok?'pass':'review','android_permission_'+permission.toLowerCase(),ok?permission+' present in source manifest.':'Confirm '+permission+' in the final merged manifest.');
   }
  }
 }
 const blockers=checks.filter(c=>c.status==='block').length,manual=checks.filter(c=>c.status==='review').length;
 return {schema:1,phase:'7.1',result:blockers?'blocked':'source_preflight_passed',blockers,manual,platforms,asset_fingerprints:Object.fromEntries(Object.entries(assets).filter(([,b])=>b).map(([name,b])=>[name,hash(b)])),checks,
  note:'Source and copied-assets checks only. Does not compile/sign the app, inspect final archives, verify store billing, run live AI, or publish anything.'};
}
if(require.main===module){
 try{
  const args=process.argv.slice(2),project=args[0]||'.',platform=args[1]||'both';
  if(args.length>2)throw Error('Usage: node mobile/check-release-7-1.cjs [Capacitor project path] [ios|android|both]');
  const r=preflight(project,{platform});
  for(const c of r.checks)console.log('['+c.status.toUpperCase()+'] '+c.scope+' — '+c.detail);
  console.log('\n'+r.result+' · '+r.blockers+' blockers · '+r.manual+' manual reviews.\n'+r.note);
  process.exitCode=r.blockers?2:0;
 }catch(e){console.error('Preflight could not run. '+e.message);process.exitCode=2;}
}
module.exports={preflight};
