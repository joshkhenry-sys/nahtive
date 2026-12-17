#!/usr/bin/env node
'use strict';
// Rebrand assets in place; never replace the locally modified app's lesson/auth code.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{execFileSync}=require('node:child_process');
const VERSION='20261217-mark2';
const BRAND=/(\/(?:assets\/brand\/(?:icon(?:-\d+|-square)?|mark|wordmark(?:-accent|-light)?|launch-2732)\.(?:svg|png)|favicon\.(?:svg|ico)|apple-touch-icon\.png|nahtive-gold\.svg))(?:\?v=[-\w.]+)?/g;
function transform(source){
 return source.replace(/<div class="phone-brand" aria-hidden="true"><strong>Ñ<\/strong>ahtive <span>/g,'<div class="phone-brand" aria-hidden="true"><img src="/assets/brand/wordmark.svg" alt="Ñahtive" style="width:96px;height:auto;display:block"><span>')
  .replace(/<span class="nahtive-startup-wordmark">Ñahtive<\/span>/g,'<img class="nahtive-startup-wordmark" src="/assets/brand/wordmark-light.svg" alt="Ñahtive" style="width:clamp(160px,59vw,270px);height:auto;">')
  .replace(/<div class="native-welcome-brand"><span class="native-mark" aria-hidden="true">Ñ<\/span><span>Ñahtive<\/span><\/div>/g,'<div class="native-welcome-brand"><img class="nahtive-wordmark" src="/assets/brand/wordmark-light.svg" alt="Ñahtive"></div>')
  .replace(BRAND,(_match,url)=>url+'?v='+VERSION);
}
function htmlFiles(root){
 const ret=[];
 for(const e of fs.readdirSync(root,{withFileTypes:true})){
   if(e.name.startsWith('.')||['node_modules','android','ios','www','assets','supabase','mobile','tests','docs'].includes(e.name))continue;
   const p=path.join(root,e.name);
   if(e.isDirectory())ret.push(...htmlFiles(p));
   else if(e.name==='index.html'||e.name==='manifest.webmanifest')ret.push(p);
 }
 return ret;
}
function android(root,mark,plan){
 const a=path.join(root,'android/app/src/main'),res=path.join(a,'res'),manifest=path.join(a,'AndroidManifest.xml');
 if(!fs.existsSync(manifest))return false;
 const gold='#F5B800',ink='#0B1D36',round='M250 0 H1004 Q1254 0 1254 250 V1004 Q1254 1254 1004 1254 H250 Q0 1254 0 1004 V250 Q0 0 250 0 Z';
 const p=(fill,d)=>'  <path android:fillColor="'+fill+'" android:pathData="'+d+'"/>\n';
 const wrap=(dp,c)=>'<?xml version="1.0" encoding="utf-8"?>\n<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="'+dp+'dp" android:height="'+dp+'dp" android:viewportWidth="1254" android:viewportHeight="1254">\n'+c+'\n</vector>\n';
 const foreground=wrap(108,'  <group android:pivotX="627" android:pivotY="627" android:scaleX="0.76" android:scaleY="0.76">\n'+p(ink,mark)+'  </group>');
 const legacy=wrap(48,p(gold,round)+p(ink,mark));
 const splash=wrap(288,'  <group android:pivotX="627" android:pivotY="627" android:scaleX="0.60" android:scaleY="0.60">\n'+p(gold,round)+p(ink,mark)+'  </group>');
 const adaptive='<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android"><background android:drawable="@color/nahtive_launcher_gold"/><foreground android:drawable="@drawable/nahtive_launcher_foreground"/></adaptive-icon>\n';
 let xml=fs.readFileSync(manifest,'utf8');
 const app=xml.match(/<application\b[^>]*>/g)||[];
 if(app.length!==1)throw Error('Unexpected Android manifest: application element.');
 const set=(s,key,v)=>new RegExp('\\b'+key+'="[^"]*"').test(s)?s.replace(new RegExp('\\b'+key+'="[^"]*"'),key+'="'+v+'"'):s.slice(0,-1)+' '+key+'="'+v+'">';
 plan.set(manifest,xml.replace(app[0],set(set(app[0],'android:icon','@mipmap/nahtive_launcher'),'android:roundIcon','@mipmap/nahtive_launcher')));
 for(const [name,data] of Object.entries({'drawable/nahtive_launcher_foreground.xml':foreground,'drawable/nahtive_splash_icon.xml':splash,'mipmap-anydpi/nahtive_launcher.xml':legacy,'mipmap-anydpi-v26/nahtive_launcher.xml':adaptive,'values/nahtive_brand_colors.xml':'<?xml version="1.0" encoding="utf-8"?>\n<resources><color name="nahtive_launcher_gold">'+gold+'</color><color name="nahtive_splash_navy">'+ink+'</color></resources>\n'}))plan.set(path.join(res,name),data);
 return true;
}
function pngDimensions(file){
 const b=fs.readFileSync(file);
 if(b.length<24||b.subarray(1,4).toString()!=='PNG')return null;
 return [b.readUInt32BE(16),b.readUInt32BE(20)];
}
function scaledPng(master,w,h){
 const [mw,mh]=pngDimensions(master);
 if(w===mw&&h===mh)return fs.readFileSync(master);
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'nahtive-icon-'));
 try{const out=path.join(temp,'asset.png');execFileSync('/usr/bin/sips',['-z',String(h),String(w),master,'--out',out],{stdio:'pipe'});return fs.readFileSync(out);}
 finally{fs.rmSync(temp,{recursive:true,force:true});}
}
function ios(root,plan){
 const base=path.join(root,'ios/App/App/Assets.xcassets');
 if(!fs.existsSync(base))return {icon:false,splash:false};
 let sizes=0,launch=0;
 for(const [dir,master,isIcon] of [['AppIcon.appiconset','icon-1024.png',true],['Splash.imageset','launch-2732.png',false]]){
   const dirPath=path.join(base,dir),contents=path.join(dirPath,'Contents.json');
   if(!fs.existsSync(contents))continue;
   const json=JSON.parse(fs.readFileSync(contents,'utf8'));
   for(const entry of json.images||[]){
     // Unassigned slots remain unassigned; add a universal slot only when none are assigned below.
     if(!entry.filename)continue;
     if(path.basename(entry.filename)!==entry.filename)throw Error('Unexpected iOS asset name.');
     const dest=path.join(dirPath,entry.filename),src=path.join(root,'assets/brand',master);
     let dims=fs.existsSync(dest)?pngDimensions(dest):null;
     if(!dims&&entry.size){const [w,h]=entry.size.split('x').map(Number);const scale=parseFloat(entry.scale||'1');dims=[Math.round(w*scale),Math.round(h*scale)];}
     if(!dims||dims.some(n=>!Number.isFinite(n)||n<=0))dims=pngDimensions(src);
     plan.set(dest,scaledPng(src,...dims));if(isIcon)sizes++;else launch++;
   }
   if(isIcon&&!sizes){
     json.images=[{filename:'NahtiveAppIcon.png',idiom:'universal',platform:'ios',size:'1024x1024'}];
     plan.set(path.join(dirPath,'NahtiveAppIcon.png'),fs.readFileSync(path.join(root,'assets/brand/icon-1024.png')));
     plan.set(contents,JSON.stringify(json,null,2)+'\n');sizes++;
   }
 }
 return {icon:sizes>0,splash:launch>0};
}
function install(root){
 const www=path.join(root,'www'),svg=path.join(root,'assets/brand/icon-square.svg');
 if(!fs.existsSync(path.join(www,'index.html'))||!fs.existsSync(svg))throw Error('Run from the existing Ñahtive project with the new brand assets.');
 const mark=fs.readFileSync(svg,'utf8').match(/<path fill="#0B1D36" d="([^"]+)"/)?.[1];
 if(!mark||!mark.includes('M506 891 C506 944'))throw Error('The final symmetric master is missing. Fetch assets before continuing.');
 const plan=new Map();
 for(const f of [...htmlFiles(root),...htmlFiles(www)]){const before=fs.readFileSync(f,'utf8'),next=transform(before);if(before!==next)plan.set(f,next);}
 const files=['favicon.svg','favicon.ico','nahtive-gold.svg','apple-touch-icon.png',...fs.readdirSync(path.join(root,'assets/brand')).filter(f=>/\.(?:svg|png)$/.test(f)).map(f=>'assets/brand/'+f)];
 for(const f of files)plan.set(path.join(www,f),fs.readFileSync(path.join(root,f)));
 const hasAndroid=android(root,mark,plan),hasIOS=ios(root,plan);
 const backup=path.join(root,'.nahtive-final-mark-backup'),applied=[];
 try{
  for(const [file,next] of plan){
   const data=Buffer.isBuffer(next)?next:Buffer.from(next),old=fs.existsSync(file)?fs.readFileSync(file):null;
   if(old?.equals(data))continue;
   if(old){const b=path.join(backup,path.relative(root,file));fs.mkdirSync(path.dirname(b),{recursive:true});if(!fs.existsSync(b))fs.writeFileSync(b,old,{flag:'wx'});}
   fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file+'.mark-tmp',data);fs.renameSync(file+'.mark-tmp',file);applied.push([file,old]);
  }
 }catch(e){for(const [file,old] of applied.reverse()){if(old)fs.writeFileSync(file,old);else fs.rmSync(file,{force:true});}throw e;}
 console.log('Final Ñahtive mark applied. '+applied.length+' branding files updated. Sign-in, audio and lesson code preserved.');
 console.log('Android launcher and splash assets: '+(hasAndroid?'updated':'not found'));
 console.log('iOS app icon: '+(hasIOS.icon?'updated':'not found')+'; launch artwork: '+(hasIOS.splash?'updated':'not found'));
 console.log('Backups: '+backup);
}
module.exports={transform,install,android,ios};
if(require.main===module)install(process.cwd());
