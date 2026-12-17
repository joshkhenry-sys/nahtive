#!/usr/bin/env node
'use strict';
// Update branding only. Run from the local Capacitor project; this patches
// existing packaged www HTML instead of overwriting the Android lesson build.
const fs=require('node:fs'),path=require('node:path');
const VERSION='20261217';
const link='<link id="nahtive-identity-v1" rel="stylesheet" href="/assets/brand/identity.css?v='+VERSION+'">';
const markImg='<img class="nahtive-wordmark" src="/assets/brand/wordmark.svg" alt="Ñahtive">';
const tileImg='<img src="/assets/brand/icon.svg" alt="Ñahtive" width="42" height="42">';
function one(s,pattern,replacement,label){
 const matches=s.match(pattern)||[];
 if(matches.length!==1)throw Error('Expected exactly one '+label+', found '+matches.length);
 return s.replace(pattern,()=>replacement);
}
function transform(source,relative='index.html'){
 if(source.includes('id="nahtive-identity-v1"')) {
   // Keep the cascade last even if another mobile installer added a style.
   return source.replace(/<link id="nahtive-identity-v1"[^>]*>\s*/g,'').replace(/<span class="nahtive-startup-wordmark">Ñahtive<\/span>/g,'<img class="nahtive-startup-wordmark" src="/assets/brand/wordmark-light.svg" alt="Ñahtive">').replace(/<div class="native-welcome-brand"><span class="native-mark" aria-hidden="true">Ñ<\/span><span>Ñahtive<\/span><\/div>/g,'<div class="native-welcome-brand"><img class="nahtive-wordmark" src="/assets/brand/wordmark-light.svg" alt="Ñahtive"></div>').replace('</head>',link+'\n</head>');
 }
 let s=source;
 if(!/<\/head>/i.test(s))throw Error('No HTML head: '+relative);
 // Avoid remote fonts; original font configuration is kept in place except
 // for its font family. This does not alter any application JS behavior.
 s=s.replace(/<link\b[^>]*href=["']https:\/\/fonts\.(?:googleapis|gstatic)\.com[^"']*["'][^>]*>\s*/gi,'');
 s=s.replace(/@import\s+url\(["']https:\/\/fonts\.googleapis\.com[^"']*["']\)\s*;\s*/gi,'');
 s=s.replace(/(<link\b[^>]*\brel=["'](?:shortcut icon|icon)["'][^>]*\bhref=["'])\/(?:favicon\.svg|nahtive-gold\.svg)(?:\?[^"']*)?(["'][^>]*>)/gi,'$1/favicon.svg?v='+VERSION+'$2');
 if(!/<link\b[^>]*\brel=["'](?:shortcut icon|icon)["']/i.test(s))s=s.replace('</head>','<link rel="icon" type="image/svg+xml" href="/favicon.svg?v='+VERSION+'">\n</head>');
 if(!/\/assets\/brand\/icon-48\.png/.test(s))s=s.replace('</head>','<link rel="icon" type="image/png" sizes="48x48" href="/assets/brand/icon-48.png?v='+VERSION+'">\n</head>');
 if(/rel=["']apple-touch-icon["']/.test(s))s=s.replace(/\/apple-touch-icon\.png(?:\?[^"']*)?/g,'/apple-touch-icon.png?v='+VERSION);
 else s=s.replace('</head>','<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png?v='+VERSION+'">\n</head>');
 if(s.includes('id="view-home"')){
   // Retain original div nesting: historic layout selectors rely on it.
   const header=/<header\b[^>]*>\s*<div class="flex items-center gap-3">\s*<div class="[^"]*">\s*Ñ\s*<\/div>\s*<div>\s*<div class="[^"]*">Ñahtive<\/div>\s*<div class="[^"]*">ESPAÑOL<\/div>\s*<\/div>\s*<\/div>/g;
   const matched=s.match(header)||[];
   if(matched.length!==1)throw Error('Unexpected home header markup: '+relative);
   const opening=matched[0].match(/^<header\b[^>]*>/)[0];
   s=one(s,header,opening+'\n      <div class="flex items-center gap-3 nahtive-header-brand" aria-label="Ñahtive"><div class="nahtive-header-icon">'+tileImg+'</div><div class="nahtive-header-text"><div>'+markImg+'</div><div aria-hidden="true">ESPAÑOL</div></div></div>','home header logo');
   s=s.replace(/<div class="[^"]*\bw-11\b[^"]*" aria-hidden="true">Ñ<\/div>/g,'<div class="nahtive-account-icon" aria-hidden="true">'+tileImg+'</div>');
   s=s.replace(/<div class="font-heading font-extrabold text-xl text-ink tracking-tight leading-none">Ñahtive<\/div>/g,'<div>'+markImg+'</div>');
   s=s.replace(/<div class="native-welcome-brand"><span class="native-mark" aria-hidden="true">Ñ<\/span><span>Ñahtive<\/span><\/div>/g,'<div class="native-welcome-brand"><img class="nahtive-wordmark" src="/assets/brand/wordmark-light.svg" alt="Ñahtive"></div>');
   s=s.replace(/<span class="nahtive-startup-wordmark">Ñahtive<\/span>/g,'<img class="nahtive-startup-wordmark" src="/assets/brand/wordmark-light.svg" alt="Ñahtive">');
   s=s.replace(/src="\/apple-touch-icon\.png(?:\?[^"]*)?" alt="" width="92"/g,'src="/assets/brand/icon.svg" alt="" width="92"');
   if(!s.includes('property="og:image"'))s=s.replace('<meta property="og:type"','<meta property="og:image" content="https://www.nahtive.com/assets/brand/icon-512.png" />\n  <meta property="og:type"');
   if(!s.includes('name="twitter:image"'))s=s.replace('<meta name="twitter:card"','<meta name="twitter:image" content="https://www.nahtive.com/assets/brand/icon-512.png" />\n  <meta name="twitter:card"');
   s=s.replace(/heading:\s*\['"Manrope"', 'sans-serif'\]/g,'heading: [\'"Inter"\', \'sans-serif\']');
 }else{
   const dark=/^(privacy|terms)\//.test(relative);
   // All existing editorial headers use one of these five static lockups.
   const re=/<a\b([^>]*\bhref="\/"[^>]*)>(?:<span(?:\s+[^>]*)?>Ñ<\/span>(?:Ñahtive|ahtive)|<strong>Ñahtive<\/strong>|Ñahtive)<\/a>/g;
   const h=s.match(/<header\b[^>]*>[\s\S]*?<\/header>/i);
   if(!h||!(h[0].match(re)||[]).length)throw Error('Expected editorial header logo: '+relative);
   const next=h[0].replace(re,(_all,attrs)=>{
     attrs=/\bclass="[^"]*"/.test(attrs)?attrs.replace(/class="([^"]*)"/,'class="$1 nahtive-site-brand"'):attrs+' class="nahtive-site-brand"';
     if(!/aria-label=/.test(attrs))attrs+=' aria-label="Ñahtive home"';
     return '<a'+attrs+'><img src="/assets/brand/'+(dark?'wordmark-light':'wordmark')+'.svg" alt="Ñahtive"></a>';
   });
   s=s.replace(h[0],()=>next);
 }
 return s.replace('</head>',link+'\n</head>');
}
function listHtml(root,base=root){
 const out=[];
 for(const entry of fs.readdirSync(root,{withFileTypes:true})){
   if(entry.name.startsWith('.')||['node_modules','android','ios','assets','supabase','tests','docs','www','mobile'].includes(entry.name))continue;
   const full=path.join(root,entry.name);
   if(entry.isDirectory())out.push(...listHtml(full,base));
   else if(entry.name==='index.html')out.push([full,path.relative(base,full).replace(/\\/g,'/')]);
 }
 return out;
}
function webPlan(webRoot){
 return new Map(listHtml(webRoot).map(([file,rel])=>[file,transform(fs.readFileSync(file,'utf8'),rel)]));
}
function nativePlan(root){
 const res=path.join(root,'android/app/src/main/res'),manifest=path.join(root,'android/app/src/main/AndroidManifest.xml');
 if(!fs.existsSync(manifest))throw Error('Android project not found.');
 const svg=fs.readFileSync(path.join(root,'assets/brand/icon-square.svg'),'utf8');
 const mark=svg.match(/<path fill="#0B1D36" d="([^"]+)"/)?.[1];
 if(!mark)throw Error('Approved icon master not found.');
 const wrap=(dp,children)=>'<?xml version="1.0" encoding="utf-8"?>\n<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="'+dp+'dp" android:height="'+dp+'dp" android:viewportWidth="1254" android:viewportHeight="1254">\n'+children+'\n</vector>\n';
 const p=(fill,d)=>'  <path android:fillColor="'+fill+'" android:pathData="'+d+'"/>\n';
 const gold='#F5B800',ink='#0B1D36';
 const round='M250 0 H1004 Q1254 0 1254 250 V1004 Q1254 1254 1004 1254 H250 Q0 1254 0 1004 V250 Q0 0 250 0 Z';
 const fg=wrap(108,'  <group android:pivotX="627" android:pivotY="627" android:scaleX="0.76" android:scaleY="0.76">\n'+p(ink,mark)+'  </group>');
 const legacy=wrap(48,p(gold,round)+p(ink,mark));
 const splash=wrap(288,'  <group android:pivotX="627" android:pivotY="627" android:scaleX="0.60" android:scaleY="0.60">\n'+p(gold,round)+p(ink,mark)+'  </group>');
 const adaptive='<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android"><background android:drawable="@color/nahtive_launcher_gold"/><foreground android:drawable="@drawable/nahtive_launcher_foreground"/></adaptive-icon>\n';
 let xml=fs.readFileSync(manifest,'utf8');
 const app=xml.match(/<application\b[^>]*>/g)||[];
 if(app.length!==1)throw Error('Expected one Android application');
 const set=(s,key,v)=>new RegExp('\\b'+key+'="[^"]*"').test(s)?s.replace(new RegExp('\\b'+key+'="[^"]*"'),key+'="'+v+'"'):s.slice(0,-1)+' '+key+'="'+v+'">';
 xml=xml.replace(app[0],set(set(app[0],'android:icon','@mipmap/nahtive_launcher'),'android:roundIcon','@mipmap/nahtive_launcher'));
 return new Map([[manifest,xml],[path.join(res,'drawable/nahtive_launcher_foreground.xml'),fg],[path.join(res,'drawable/nahtive_splash_icon.xml'),splash],[path.join(res,'mipmap-anydpi/nahtive_launcher.xml'),legacy],[path.join(res,'mipmap-anydpi-v26/nahtive_launcher.xml'),adaptive],[path.join(res,'values/nahtive_brand_colors.xml'),'<?xml version="1.0" encoding="utf-8"?>\n<resources><color name="nahtive_launcher_gold">'+gold+'</color><color name="nahtive_splash_navy">'+ink+'</color></resources>\n']]);
}
function install(root){
 const www=path.join(root,'www');
 if(!fs.existsSync(path.join(root,'capacitor.config.json'))||!fs.existsSync(path.join(www,'index.html')))throw Error('Run from existing Ñahtive Capacitor project.');
 const plan=webPlan(www);
 for(const [f,s] of nativePlan(root))plan.set(f,s);
 const assets=['favicon.svg','favicon.ico','nahtive-gold.svg','apple-touch-icon.png','manifest.webmanifest'];
 for(const dir of ['assets/brand','assets/fonts'])for(const name of fs.readdirSync(path.join(root,dir)))assets.push(dir+'/'+name);
 for(const f of assets)plan.set(path.join(www,f),fs.readFileSync(path.join(root,f)));
 const backup=path.join(root,'.nahtive-identity-backup');
 const applied=[];
 try {
  for(const [f,s] of plan){
   const after=Buffer.isBuffer(s)?s:Buffer.from(s);
   const before=fs.existsSync(f)?fs.readFileSync(f):null;
   if(before&&before.equals(after))continue;
   if(before){const b=path.join(backup,path.relative(root,f));fs.mkdirSync(path.dirname(b),{recursive:true});if(!fs.existsSync(b))fs.writeFileSync(b,before,{flag:'wx'});}
   fs.mkdirSync(path.dirname(f),{recursive:true});
   fs.writeFileSync(f+'.nahtive-tmp',after);fs.renameSync(f+'.nahtive-tmp',f);applied.push([f,before]);
  }
 }catch(e){for(const [f,b] of applied.reverse()){if(b)fs.writeFileSync(f,b);else fs.rmSync(f,{force:true})}throw e;}
 console.log('Ñahtive identity installed in existing web assets and Android resources. Existing sign-in and lesson code preserved. Backups: '+backup);
 console.log('Next: npx cap sync android, then rebuild in Android Studio.');
}
if(require.main===module)install(process.cwd());
module.exports={transform,webPlan,nativePlan,install};
