'use strict';
// A narrow visual update to the existing, installed Android shell.
const fs=require('node:fs');
const path=require('node:path');
const marker='id="nahtive-mobile-home-v2"';
function replaceOne(source, from, to, name){
  if(!source.includes(from)||source.indexOf(from)!==source.lastIndexOf(from))throw new Error('Expected one '+name+'; no changes made.');
  return source.replace(from,()=>to);
}
function transform(source){
  if(source.includes(marker))return source;
  if(!source.includes('id="nahtive-mobile-shell-v1"'))throw new Error('Install the first mobile shell before this update.');
  const match=source.match(/<div class="academy-unit-progress"><div><span>Level mastery<\/span><strong id="academy-mastery-label">[^<]*<\/strong><\/div><progress id="academy-mastery"[^>]*><\/progress><\/div>/g);
  if(!match||match.length!==1)throw new Error('Could not find the existing mastery meter.');
  const meter=match[0];
  let out=replaceOne(source,meter,'','mastery meter');
  out=replaceOne(out,'<div class="learner-level-control"><label for="dashboard-level-select">','<div class="native-level-summary"><div class="learner-level-control"><label for="dashboard-level-select">','level summary');
  out=replaceOne(out,'</select></div></div>\n<section class="learner-next">','</select></div>'+meter+'</div></div>\n<section class="learner-next">','level row');
  out=replaceOne(out,'<p id="daily-free-allowance" class="daily-free-allowance" aria-live="polite"></p>','','daily allowance');
  out=replaceOne(out,'<p id="dashboard-generate-status" role="status"></p>','<p id="daily-free-allowance" class="daily-free-allowance" aria-live="polite"></p><p id="dashboard-generate-status" role="status"></p>','status');
  // Keep the real generation/loading/error status; remove only the idle filler.
  out=replaceOne(out,"? 'Your next session is tailored to this objective.'","? ''",'idle status copy');
  out=replaceOne(out,'<span>YOUR NEXT LESSON</span>','<span>NEXT LESSON</span>','lesson label');
  const css=`<style id="nahtive-mobile-home-v2">
html.nahtive-native #view-home.learner-signed-in:not(.premium-public)>header{min-height:64px!important;padding-top:calc(9px + env(safe-area-inset-top,0px))!important;padding-bottom:9px!important;}
html.nahtive-native #view-home.learner-signed-in:not(.premium-public)>main:not(.public-home){padding-top:19px!important;}
html.nahtive-native #view-home.learner-signed-in:not(.premium-public) #workspace-dashboard:not(.hidden){gap:16px!important;}
html.nahtive-native #view-home #workspace-dashboard .learner-welcome{gap:13px!important;margin-bottom:0!important;}
html.nahtive-native #view-home #workspace-dashboard .learner-welcome h1{font-size:clamp(27px,7vw,36px)!important;letter-spacing:-.04em;}
html.nahtive-native #view-home #workspace-dashboard .native-level-summary{display:grid;grid-template-columns:minmax(0,1.12fr) minmax(0,1fr);align-items:center;gap:17px;width:100%;min-width:0;}
html.nahtive-native #view-home #workspace-dashboard .native-level-summary .learner-level-control{display:block!important;min-width:0!important;width:100%!important;max-width:100%!important;margin:0!important;}
html.nahtive-native #view-home #workspace-dashboard .native-level-summary label{position:absolute!important;width:1px!important;height:1px!important;overflow:hidden!important;clip:rect(0,0,0,0)!important;white-space:nowrap!important;}
html.nahtive-native #view-home #workspace-dashboard .native-level-summary #dashboard-level-select{width:100%!important;min-width:0!important;max-width:100%!important;min-height:44px!important;font-size:13px!important;font-weight:700!important;padding:9px 9px!important;border-radius:10px!important;}
html.nahtive-native #view-home #workspace-dashboard .native-level-summary .academy-unit-progress{margin:0!important;max-width:none!important;width:100%;min-width:0;}
html.nahtive-native #view-home #workspace-dashboard .native-level-summary .academy-unit-progress>div{color:#536174!important;font-size:11.5px!important;line-height:1.3;gap:6px;align-items:center;}
html.nahtive-native #view-home #workspace-dashboard .native-level-summary .academy-unit-progress strong{color:#0b1d36!important;font-size:13px!important;}
html.nahtive-native #view-home #workspace-dashboard .native-level-summary .academy-unit-progress progress{height:5px!important;background:#e1ddd5!important;display:block;margin-top:7px!important;accent-color:#f5b800;}
html.nahtive-native #view-home #workspace-dashboard .native-level-summary .academy-unit-progress progress::-webkit-progress-bar{background:#e1ddd5!important;}
html.nahtive-native #view-home #workspace-dashboard .native-level-summary .academy-unit-progress progress::-webkit-progress-value{background:#a77800!important;}
html.nahtive-native #view-home #workspace-dashboard .native-level-summary .academy-unit-progress progress::-moz-progress-bar{background:#a77800!important;}
html.nahtive-native #view-home #workspace-dashboard section.learner-next{padding:20px!important;gap:8px!important;border-radius:19px!important;}
html.nahtive-native #view-home #workspace-dashboard section.learner-next #dashboard-next-title{font-size:clamp(23px,6.2vw,32px)!important;line-height:1.17!important;margin:5px 0 2px!important;}
html.nahtive-native #view-home #workspace-dashboard section.learner-next #dashboard-next-outcome{font-size:13.5px!important;line-height:1.5!important;margin:0 0 5px!important;}
html.nahtive-native #view-home #workspace-dashboard section.learner-next #dashboard-generate-btn{min-height:50px!important;margin:6px 0 0!important;}
html.nahtive-native #view-home #workspace-dashboard section.learner-next #daily-free-allowance:not([hidden]){margin:4px 0 0!important;font-size:12px!important;text-align:center;color:#cbd5e1!important;}
html.nahtive-native #view-home #workspace-dashboard section.learner-next #daily-free-allowance[hidden],html.nahtive-native #view-home #workspace-dashboard section.learner-next #dashboard-generate-status:empty{display:none!important;}
html.nahtive-native #view-home #workspace-dashboard .native-learn-links button{min-height:65px;padding:10px 0;}
@media(max-width:320px){html.nahtive-native #view-home #workspace-dashboard .native-level-summary{grid-template-columns:1fr;gap:9px;}}
</style>`;
  return replaceOne(out,'</head>',css+'\n</head>','head');
}
if(require.main===module){
  const root=process.cwd(), file=path.join(root,'www','index.html'), backup=path.join(root,'.nahtive-app-home-v1-backup.html');
  if(!fs.existsSync(path.join(root,'capacitor.config.json'))||!fs.existsSync(path.join(root,'android'))||!fs.existsSync(file))throw new Error('Run from your Ñahtive project folder.');
  const source=fs.readFileSync(file,'utf8');
  if(source.includes(marker)){console.log('Home refinements already installed.');process.exit(0);}
  if(!source.includes('SocialLogin')||!source.includes('signInWithIdToken'))throw new Error('Native sign-in code not detected. Nothing changed.');
  const out=transform(source);
  if(!fs.existsSync(backup))fs.writeFileSync(backup,source,{flag:'wx'});
  const temp=file+'.mobile-tmp';fs.writeFileSync(temp,out);fs.renameSync(temp,file);
  console.log('Ñahtive mobile home refined. Your login, lessons, scores and progress are unchanged.');
}
module.exports={transform};
