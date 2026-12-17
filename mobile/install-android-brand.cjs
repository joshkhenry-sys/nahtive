'use strict';
// Use the existing Ñahtive gold/navy identity in Android's actual launcher and
// OS startup resources. No npm packages, changes to auth, or assets copied over www.
const fs=require('node:fs');
const path=require('node:path');
const ns='http://schemas.android.com/apk/res/android';
const ink='#0F172A', gold='#F5B800', navy='#0B1D36';
const mark='M37,79 L37,42 L44.5,42 L64,67 L64,42 L71,42 L71,79 L63.5,79 L44,54 L44,79 Z M44,37 L44,32 C44,25 51,25 56,28 L60,30 C62,31.5 64,31.5 64,27 L69,27 L69,32 C69,39 62,40 57,36 L53,34 C50,32 48.5,33 48.5,37 Z';
function vector(size,children){
  return '<?xml version="1.0" encoding="utf-8"?>\n<vector xmlns:android="'+ns+'" android:width="'+size+'dp" android:height="'+size+'dp" android:viewportWidth="108" android:viewportHeight="108">\n'+children+'\n</vector>\n';
}
function fillPath(fill,d){return '  <path android:fillColor="'+fill+'" android:pathData="'+d+'"/>\n';}
const foreground=vector(108,fillPath(ink,mark));
const roundedRect='M25,0 L83,0 Q108,0 108,25 L108,83 Q108,108 83,108 L25,108 Q0,108 0,83 L0,25 Q0,0 25,0 Z';
const legacy=vector(48,fillPath(gold,roundedRect)+'  <group android:scaleX="1.28" android:scaleY="1.28" android:pivotX="54" android:pivotY="54">\n'+fillPath(ink,mark)+'  </group>');
const splashTile='M39,28 L69,28 Q80,28 80,39 L80,69 Q80,80 69,80 L39,80 Q28,80 28,69 L28,39 Q28,28 39,28 Z';
const splash=vector(288,fillPath(gold,splashTile)+'  <group android:scaleX="0.66" android:scaleY="0.66" android:pivotX="54" android:pivotY="54">\n'+fillPath(ink,mark)+'  </group>');
const adaptive='<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="'+ns+'">\n  <background android:drawable="@color/nahtive_launcher_gold"/>\n  <foreground android:drawable="@drawable/nahtive_launcher_foreground"/>\n</adaptive-icon>\n';
const colors='<?xml version="1.0" encoding="utf-8"?>\n<resources>\n  <color name="nahtive_launcher_gold">'+gold+'</color>\n  <color name="nahtive_splash_navy">'+navy+'</color>\n</resources>\n';
const root=process.cwd();
function plan(root){
  const base=path.join(root,'android','app','src','main');
  const manifestFile=path.join(base,'AndroidManifest.xml');
  const stylesFile=path.join(base,'res','values','styles.xml');
  if(!fs.existsSync(path.join(root,'capacitor.config.json'))||!fs.existsSync(manifestFile)||!fs.existsSync(stylesFile))throw new Error('Run this from your existing Ñahtive Capacitor project folder.');
  const manifest=fs.readFileSync(manifestFile,'utf8');
  const styleSource=fs.readFileSync(stylesFile,'utf8');
  if(!manifest.includes('com.nahtive.app')&&!manifest.includes('MainActivity'))throw new Error('Expected Ñahtive native Android manifest.');
  const app=manifest.match(/<application\b[^>]*>/g);
  if(!app||app.length!==1)throw new Error('Android manifest does not have a single application element.');
  const activity=(manifest.match(/<activity\b[^>]*>/g)||[]).find(a=>/android:name\s*=\s*["'](?:[^"']*\.)?MainActivity["']/.test(a));
  if(!activity)throw new Error('MainActivity not found. No changes made.');
  const theme=activity.match(/android:theme\s*=\s*["']@style\/([^"']+)["']/);
  if(!theme||theme[1]!=='AppTheme.NoActionBarLaunch')throw new Error('Unexpected activity startup theme. No changes made.');
  const styleMatches=styleSource.match(/<style\b[^>]*\bname\s*=\s*["']AppTheme\.NoActionBarLaunch["'][^>]*>[\s\S]*?<\/style>/g);
  if(!styleMatches||styleMatches.length!==1||!/[\s]parent\s*=\s*["']Theme\.SplashScreen(?:\.IconBackground)?["']/.test(styleMatches[0]))throw new Error('Expected the Capacitor Theme.SplashScreen template. No changes made.');
  const res=path.join(base,'res');
  for(const entry of fs.readdirSync(res,{withFileTypes:true})){
    if(!entry.isDirectory()||!entry.name.startsWith('values-'))continue;
    for(const f of fs.readdirSync(path.join(res,entry.name))){
      if(!f.endsWith('.xml'))continue;
      if(/<style\b[^>]*\bname\s*=\s*["']AppTheme\.NoActionBarLaunch["']/.test(fs.readFileSync(path.join(res,entry.name,f),'utf8')))throw new Error('Custom startup theme override found: '+entry.name+'/'+f+'. No changes made.');
    }
  }
  function setAttribute(tag,key,value){
    const re=new RegExp('\\b'+key+'\\s*=\\s*["\'][^"\']*["\']');
    return re.test(tag)?tag.replace(re,key+'="'+value+'"'):tag.slice(0,-1)+' '+key+'="'+value+'">';
  }
  const updatedApp=setAttribute(setAttribute(app[0],'android:icon','@mipmap/nahtive_launcher'),'android:roundIcon','@mipmap/nahtive_launcher');
  let updatedStyle=styleMatches[0];
  function item(name,value,onlyIfMissing=false){
    const escaped=name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    const re=new RegExp('<item\\s+name\\s*=\\s*["\']'+escaped+'["\']\\s*>[\\s\\S]*?<\\/item>');
    if(re.test(updatedStyle)){if(!onlyIfMissing)updatedStyle=updatedStyle.replace(re,'<item name="'+name+'">'+value+'</item>');}
    else updatedStyle=updatedStyle.replace('</style>','    <item name="'+name+'">'+value+'</item>\n    </style>');
  }
  item('windowSplashScreenBackground','@color/nahtive_splash_navy');
  item('windowSplashScreenAnimatedIcon','@drawable/nahtive_splash_icon');
  item('windowSplashScreenIconBackgroundColor','@color/nahtive_splash_navy');
  item('android:background','@color/nahtive_splash_navy');
  item('postSplashScreenTheme','@style/AppTheme.NoActionBar',true);
  // Some native templates also specify platform-qualified versions.
  if(updatedStyle.includes('name="android:windowSplashScreenBackground"'))item('android:windowSplashScreenBackground','@color/nahtive_splash_navy');
  if(updatedStyle.includes('name="android:windowSplashScreenAnimatedIcon"'))item('android:windowSplashScreenAnimatedIcon','@drawable/nahtive_splash_icon');
  return new Map([
    [manifestFile,manifest.replace(app[0],updatedApp)],
    [stylesFile,styleSource.replace(styleMatches[0],updatedStyle)],
    [path.join(res,'drawable','nahtive_launcher_foreground.xml'),foreground],
    [path.join(res,'drawable','nahtive_splash_icon.xml'),splash],
    [path.join(res,'mipmap-anydpi','nahtive_launcher.xml'),legacy],
    [path.join(res,'mipmap-anydpi-v26','nahtive_launcher.xml'),adaptive],
    [path.join(res,'values','nahtive_brand_colors.xml'),colors]
  ]);
}
function install(root){
  const writes=plan(root);
  const backup=path.join(root,'.nahtive-native-brand-backup');
  // Validate everything and create backups before touching the Android files.
  fs.mkdirSync(backup,{recursive:true});
  for(const [file,contents] of writes){
    if(!fs.existsSync(file))continue;
    const old=fs.readFileSync(file,'utf8');
    if(old===contents)continue;
    const save=path.join(backup,path.relative(root,file));
    fs.mkdirSync(path.dirname(save),{recursive:true});
    if(!fs.existsSync(save))fs.writeFileSync(save,old,{flag:'wx'});
  }
  const applied=[];
  try{
    for(const [file,contents] of writes){
      const previous=fs.existsSync(file)?fs.readFileSync(file):null;
      if(previous&&previous.toString('utf8')===contents)continue;
      fs.mkdirSync(path.dirname(file),{recursive:true});
      const tmp=file+'.nahtive-tmp';fs.writeFileSync(tmp,contents);fs.renameSync(tmp,file);
      applied.push({file,previous});
    }
  }catch(error){
    for(const {file,previous} of applied.reverse()){if(previous===null)fs.rmSync(file,{force:true});else fs.writeFileSync(file,previous);}
    throw error;
  }
  console.log('Ñahtive Android launcher icon and native startup screen are ready.');
  console.log('Original Android files backed up to '+backup);
}
if(require.main===module)install(root);
module.exports={plan,install};
