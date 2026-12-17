'use strict';
// Native cold-start branding. Never copies website files or changes sign-in,
// microphone permissions, the learner dashboard, billing or launcher icon.
const fs=require('node:fs');
const path=require('node:path');
const marker='id="nahtive-wordmark-launch-v1"';
const color='#0B1D36';
const style=`<style id="nahtive-wordmark-launch-v1">
#nahtive-native-startup{display:none}
html.nahtive-native #nahtive-native-startup{
  display:grid;place-items:center;position:fixed;inset:0;z-index:2147483646;
  box-sizing:border-box;background:#0B1D36;color:#FFF;
  font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif;
  text-align:center;touch-action:none;overscroll-behavior:none;
  transform:translate3d(0,0,0);backface-visibility:hidden;
  will-change:transform;transition:transform 300ms cubic-bezier(.76,0,.24,1);
}
html.nahtive-native #nahtive-native-startup .nahtive-startup-wordmark{
  font-size:clamp(39px,11vw,56px);line-height:1.14;
  font-weight:800;letter-spacing:-.06em;white-space:nowrap;
  margin:0;color:#FFF;transform:translateY(-7px);
}
html.nahtive-native #nahtive-native-startup[data-exiting="true"]{
  transform:translate3d(0,-101%,0);pointer-events:none;
}
@media(prefers-reduced-motion:reduce){
  html.nahtive-native #nahtive-native-startup{transition:none!important}
}
</style>`;
const startupMarkup=`<div id="nahtive-native-startup" aria-hidden="true"><span class="nahtive-startup-wordmark">Ñahtive</span></div>`;
function startupRuntime(){
  const overlay=document.getElementById('nahtive-native-startup');
  if(!overlay)return;
  if(!document.documentElement.classList.contains('nahtive-native')){overlay.remove();return;}
  let finished=false;
  let safetyTimer;
  let exitTimer;
  const reduced=()=>typeof window.matchMedia==='function'&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cleanup=()=>{
    clearTimeout(safetyTimer);clearTimeout(exitTimer);
    document.removeEventListener('visibilitychange',handleVisibility);
    overlay.remove();
  };
  function handleVisibility(){
    // Do not replay when the user returns to an already-open app.
    if(document.visibilityState==='hidden'&&finished)cleanup();
  }
  const finish=()=>{
    if(finished)return;
    finished=true;clearTimeout(safetyTimer);
    if(reduced()||document.visibilityState==='hidden'){cleanup();return;}
    // The bootstrap has already drawn its UI. Give the compositor one
    // opportunity to paint it, then move the splash out of its way.
    requestAnimationFrame(()=>{
      if(!overlay.isConnected)return;
      overlay.dataset.exiting='true';
      overlay.addEventListener('transitionend',cleanup,{once:true});
      exitTimer=setTimeout(cleanup,450);
    });
  };
  window.nahtiveNativeLaunchReady=finish;
  document.addEventListener('visibilitychange',handleVisibility);
  // Emergency escape only if the existing initializer never settles.
  // This class is cosmetic; never change account/session/entitlement state.
  safetyTimer=setTimeout(()=>{
    if(!finished){document.documentElement.classList.remove('session-restoring');finish();}
  },10000);
}
function one(s,pattern,to,label){
  const matches=typeof pattern==='string'?s.split(pattern).length-1:[...s.matchAll(pattern)].length;
  if(matches!==1)throw Error('Expected one '+label+'; no changes made.');
  return s.replace(pattern,()=>to);
}
function transform(source){
  if(source.includes(marker))return source;
  if(!source.includes('id="nahtive-mobile-shell-v1"')||!source.includes('nahtive-native'))throw Error('Native app shell not found; nothing was changed.');
  let s=one(source,'</head>',style+'\n</head>','HTML head');
  const body=s.match(/<body\b[^>]*>/g);
  if(!body||body.length!==1)throw Error('Expected one body element.');
  s=one(s,body[0],body[0]+'\n'+startupMarkup+'\n<script>('+startupRuntime.toString()+')();</script>','body');
  // Fire only after existing account/session restoration and the first
  // home/lesson render complete. Do not sleep or postpone the bootstrap.
  const finishPattern=/\}finally\{document\.documentElement\.classList\.remove\(["']session-restoring["']\);\}/g;
  const found=[...s.matchAll(finishPattern)];
  if(found.length!==1)throw Error('Startup completion hook not found. No files were changed.');
  s=one(s,found[0][0],'}finally{document.documentElement.classList.remove("session-restoring");window.nahtiveNativeLaunchReady?.();}','startup completion hook');
  return s;
}
function planAndroidTheme(root){
  const res=path.join(root,'android','app','src','main','res');
  const file=path.join(res,'values','styles.xml');
  if(!fs.existsSync(file))throw Error('Missing Android startup styles. No changes made.');
  const source=fs.readFileSync(file,'utf8');
  const re=/<style\b[^>]*\bname\s*=\s*["']AppTheme\.NoActionBarLaunch["'][^>]*>[\s\S]*?<\/style>/g;
  const matches=[...source.matchAll(re)];
  if(matches.length!==1||!/parent\s*=\s*["']Theme\.SplashScreen(?:\.IconBackground)?["']/.test(matches[0][0]))throw Error('Unexpected Android startup theme. No changes made.');
  for(const d of fs.readdirSync(res,{withFileTypes:true})){
    if(!d.isDirectory()||!d.name.startsWith('values-'))continue;
    for(const f of fs.readdirSync(path.join(res,d.name))){
      if(f.endsWith('.xml')&&[...fs.readFileSync(path.join(res,d.name,f),'utf8').matchAll(re)].length)throw Error('Custom Android startup style '+d.name+'/'+f+' needs a manual review.');
    }
  }
  let startup=matches[0][0];
  function item(name,value,existingOnly=false){
    const escaped=name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    const itemRe=new RegExp('<item\\s+name\\s*=\\s*["\']'+escaped+'["\']\\s*>[\\s\\S]*?<\\/item>','g');
    const items=[...startup.matchAll(itemRe)];
    if(items.length>1)throw Error('Duplicate startup theme item: '+name);
    const entry='<item name="'+name+'">'+value+'</item>';
    if(items.length===1)startup=startup.replace(items[0][0],entry);
    else if(!existingOnly)startup=startup.replace('</style>','    '+entry+'\n    </style>');
  }
  // Android's mandatory system splash may precede WebView content. Render a
  // plain navy surface here; the web layer draws the full white wordmark.
  item('windowSplashScreenBackground',color);
  item('windowSplashScreenAnimatedIcon','@drawable/nahtive_startup_blank');
  item('windowSplashScreenIconBackgroundColor',color);
  item('android:background',color);
  item('android:windowSplashScreenBackground',color,true);
  item('android:windowSplashScreenAnimatedIcon','@drawable/nahtive_startup_blank',true);
  item('android:windowSplashScreenIconBackgroundColor',color,true);
  const blank='<?xml version="1.0" encoding="utf-8"?>\n<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="288dp" android:height="288dp" android:viewportWidth="108" android:viewportHeight="108"><path android:fillColor="#00000000" android:pathData="M0,0 L108,0 L108,108 L0,108 Z"/></vector>\n';
  return new Map([[file,source.replace(matches[0][0],()=>startup)],[path.join(res,'drawable','nahtive_startup_blank.xml'),blank]]);
}
function install(root){
  const file=path.join(root,'www','index.html');
  if(!fs.existsSync(path.join(root,'capacitor.config.json'))||!fs.existsSync(file))throw Error('Run from your existing Ñahtive Android project.');
  const source=fs.readFileSync(file,'utf8');
  if(!source.includes('SocialLogin')||!source.includes('signInWithIdToken'))throw Error('Working Android sign-in setup not detected. No files were changed.');
  // Plan and validate every update before touching the project.
  const writes=planAndroidTheme(root);
  writes.set(file,transform(source));
  const backup=path.join(root,'.nahtive-wordmark-launch-backup');
  fs.mkdirSync(backup,{recursive:true});
  const applied=[];
  try{
    for(const [target,next] of writes){
      const old=fs.existsSync(target)?fs.readFileSync(target,'utf8'):null;
      if(old===next)continue;
      if(old!==null){
        const copy=path.join(backup,path.relative(root,target));
        fs.mkdirSync(path.dirname(copy),{recursive:true});
        if(!fs.existsSync(copy))fs.writeFileSync(copy,old,{flag:'wx'});
      }
      fs.mkdirSync(path.dirname(target),{recursive:true});
      const tmp=target+'.nahtive-startup-tmp';
      fs.writeFileSync(tmp,next);fs.renameSync(tmp,target);
      applied.push([target,old]);
    }
  }catch(e){
    for(const [target,old] of applied.reverse()){
      if(old===null)fs.rmSync(target,{force:true});else fs.writeFileSync(target,old);
    }
    throw e;
  }
  console.log('Ñahtive wordmark launch installed. The app reveals itself in 300 ms when startup is ready.');
  console.log('Launcher icon, sign-in and lesson files preserved. Backups: '+backup);
}
module.exports={transform,planAndroidTheme,startupRuntime,install};
if(require.main===module)install(process.cwd());
