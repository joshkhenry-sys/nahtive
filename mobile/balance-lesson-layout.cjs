'use strict';
// Follow-up to focus-lesson-player.cjs. Presentation only.
const fs=require('node:fs');
const path=require('node:path');
const marker='id="nahtive-balanced-lessons-v1"';
const css=`<style id="nahtive-balanced-lessons-v1">
/* Auto margins consume positive space but collapse when content grows.
   This centers short activities without clipping the top of long ones. */
html.nahtive-native #view-lesson:not(.hidden)>main{
  display:flex!important;flex-direction:column!important;justify-content:flex-start!important;
  align-items:stretch!important;min-height:0!important;overflow-y:auto!important;
  padding-top:18px!important;padding-bottom:18px!important;
}
html.nahtive-native #view-lesson:not(.hidden)>main #lesson-stage-card{
  flex:0 0 auto!important;width:100%!important;min-height:0!important;
  margin-top:auto!important;margin-bottom:auto!important;
  margin-left:0!important;margin-right:0!important;
}
html.nahtive-native #view-lesson #lesson-stage-card .native-balanced-stage-title{
  display:flex!important;align-items:center!important;justify-content:space-between!important;
  gap:12px!important;min-width:0!important;
}
html.nahtive-native #view-lesson #lesson-stage-card .native-balanced-stage-title>span:first-child{
  background:transparent!important;color:#536174!important;padding:0!important;
  border:0!important;border-radius:0!important;font-size:13px!important;font-weight:700!important;
  text-transform:none!important;letter-spacing:0!important;line-height:1.35!important;
  overflow-wrap:anywhere;min-width:0;
}
html.nahtive-native #view-lesson #lesson-stage-card .native-balanced-stage-title>button{
  white-space:nowrap!important;flex:0 0 auto!important;min-height:44px!important;
  padding:5px 12px!important;border:1px solid #d9d5cd!important;border-radius:9px!important;
  background:transparent!important;color:#0b1d36!important;text-decoration:none!important;
  font-size:13px!important;font-weight:700!important;
}
html.nahtive-native #view-lesson #lesson-stage-card .native-balanced-assembly{
  display:flex!important;flex-direction:column!important;gap:15px!important;
}
html.nahtive-native #view-lesson #lesson-stage-card .native-balanced-assembly .assembly-label{
  font-size:12px!important;text-transform:none!important;letter-spacing:0!important;
  font-weight:700!important;color:#536174!important;
}
html.nahtive-native #view-lesson #lesson-stage-card .native-balanced-assembly .assembly-response{
  min-height:78px!important;align-content:center!important;align-items:center!important;
  padding:11px!important;
}
html.nahtive-native #view-lesson #lesson-stage-card .native-balanced-assembly .assembly-pool{
  min-height:46px!important;align-content:flex-start!important;align-items:flex-start!important;gap:8px!important;
}
html.nahtive-native #view-lesson #lesson-stage-card .native-balanced-assembly .assembly-pool button{
  min-height:46px!important;padding:9px 12px!important;font-size:15px!important;
}
html.nahtive-native #view-lesson #lesson-stage-card .native-balanced-assembly .assembly-label + div{margin-top:-6px!important;}
/* Keep the response input visible on compact screens and while the keyboard is open. */
@media(max-height:420px){
  html.nahtive-native #view-lesson:not(.hidden)>main{padding-top:9px!important;padding-bottom:9px!important;}
  html.nahtive-native #view-lesson #lesson-stage-card .native-balanced-assembly{gap:10px!important;}
}
</style>`;
function one(s,from,to,label){
  if(!s.includes(from)||s.indexOf(from)!==s.lastIndexOf(from))throw new Error('Expected one '+label+'; no changes made.');
  return s.replace(from,()=>to);
}
function transform(source){
  if(source.includes(marker))return source;
  if(!source.includes('id="nahtive-focused-lessons-v1"'))throw new Error('Install focused lesson mode before this refinement.');
  let s=one(source,'</head>',css+'\n</head>','head');
  const anchor='nativeFocusProcessed.add(root);';
  s=one(s,anchor,anchor+`
      // These headings name the task rather than repeating the progress counter.
      if([1,2,4,5].includes(state.step)){
        const row=root.firstElementChild;
        const name=row?.firstElementChild;
        if(row && name?.tagName==='SPAN'){
          row.classList.add('native-balanced-stage-title');
          name.textContent=state.step===4?'Build the sentence':name.textContent.trim().replace(/^(Stage [0-9]+|[0-9]+)\\s*·\\s*/i,'');
        }
      }
      if(state.step===4){
        root.classList.add('native-balanced-assembly');
        const reset=root.querySelector('button[onclick="resetStage4Tiles()"]');
        if(reset){reset.textContent='Reset';reset.setAttribute('aria-label','Reset word tiles');}
        const labels=root.querySelectorAll('.assembly-label');
        if(labels[0])labels[0].textContent='Your response';
        if(labels[1])labels[1].textContent='Tiles';
        const empty=root.querySelector('.assembly-response > span');
        if(empty)empty.textContent='Tap tiles below';
      }`,'focused lesson render hook');
  s=one(s,"if(instruction)instruction.textContent='Tap the blocks in order.';","if(instruction)nativeFocusHide(instruction);",'duplicate assembly instruction');
  return s;
}
if(require.main===module){
  const root=process.cwd(),file=path.join(root,'www','index.html'),backup=path.join(root,'.nahtive-balanced-lessons-backup.html');
  if(!fs.existsSync(path.join(root,'capacitor.config.json'))||!fs.existsSync(path.join(root,'android'))||!fs.existsSync(file))throw new Error('Run from the existing Ñahtive project folder.');
  const source=fs.readFileSync(file,'utf8');
  if(source.includes(marker)){console.log('Balanced lesson layout already installed.');process.exit(0);}
  if(!source.includes('SocialLogin')||!source.includes('signInWithIdToken'))throw new Error('Native Google sign-in not detected. Nothing changed.');
  const out=transform(source);
  if(!fs.existsSync(backup))fs.writeFileSync(backup,source,{flag:'wx'});
  const temp=file+'.mobile-tmp';fs.writeFileSync(temp,out);fs.renameSync(temp,file);
  console.log('Balanced lesson layout installed. Short tasks center automatically; long tasks remain scrollable.');
}
module.exports={transform};
