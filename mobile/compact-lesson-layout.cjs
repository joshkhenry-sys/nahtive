'use strict';
// Shared responsive lesson styling. Native installation edits only www/index.html.
const fs = require('node:fs');
const path = require('node:path');
const marker = 'id="nahtive-compact-lessons-v1"';
const css = `<style id="nahtive-compact-lessons-v1">
/* Keep the exercise together, not vertically centered in the available space. */
#view-lesson:not(.hidden)>main{justify-content:flex-start!important;align-items:stretch!important;padding-top:20px!important;padding-bottom:20px!important;}
#view-lesson:not(.hidden)>main #lesson-stage-card{margin-top:0!important;margin-bottom:0!important;min-width:0;}
#view-lesson #lesson-stage-card>.fade-in{display:flex;flex-direction:column;gap:12px!important;min-width:0;}
#view-lesson #lesson-stage-card>.fade-in>*{margin-top:0!important;margin-bottom:0!important;min-width:0;}
#view-lesson #lesson-stage-card>.fade-in>.hidden{display:none!important;}
#view-lesson #lesson-stage-card> :not([hidden])~:not([hidden]){margin-top:12px!important;}
#view-lesson #lesson-stage-card> :is(.reading-passage,.reading-question,.reading-options){margin-bottom:0!important;}
#view-lesson #lesson-stage-card .reading-passage{padding:14px!important;line-height:1.6!important;}
#view-lesson #lesson-stage-card .reading-options{gap:7px!important;}
#view-lesson #lesson-stage-card .assembly-response{min-height:64px!important;padding:10px!important;gap:8px!important;}
#view-lesson #lesson-stage-card :is(.assembly-pool,.assembly-response) button{min-height:44px!important;padding:8px 12px!important;}
#view-lesson #lesson-stage-card .assembly-pool{gap:8px!important;}
#view-lesson #lesson-stage-card #language-lab{display:flex;flex-direction:column;gap:10px!important;padding:0!important;border-top:0!important;}
#view-lesson #lesson-stage-card #language-lab>*{margin-top:0!important;margin-bottom:0!important;}
#view-lesson #lesson-stage-card #language-lab>.compact-lab-kicker,
#view-lesson #lesson-stage-card #language-lab>.compact-lab-progress{display:none!important;}
#view-lesson #lesson-stage-card #language-lab>.compact-lab-heading{gap:10px;align-items:baseline!important;}
#view-lesson #lesson-stage-card #language-lab>.compact-lab-heading>span{flex:none;white-space:nowrap;}
#view-lesson #lesson-stage-card #language-lab>.compact-lab-heading h2{font-size:clamp(25px,6vw,32px)!important;line-height:1.2!important;}
#view-lesson #lesson-stage-card #language-lab .lab-base{padding:13px 15px!important;border-radius:10px!important;}
#view-lesson #lesson-stage-card #language-lab .lab-base h2{font-size:clamp(28px,7vw,36px)!important;line-height:1.25!important;margin:0!important;}
#view-lesson #lesson-stage-card #language-lab>:is(.border-y,.native-focus-cue){padding:0!important;border:0!important;}
#view-lesson #lesson-stage-card #language-lab>:is(.border-y,.native-focus-cue) p{line-height:1.45!important;font-size:16.5px!important;}
#view-lesson #lesson-stage-card #language-lab label[for="pattern-response"]{position:absolute!important;width:1px!important;height:1px!important;overflow:hidden!important;clip-path:inset(50%)!important;white-space:nowrap!important;}
#view-lesson #lesson-stage-card #language-lab #pattern-response{box-sizing:border-box!important;min-height:52px!important;max-height:192px!important;height:auto!important;padding:12px!important;font-size:17px!important;line-height:1.4!important;border:1px solid #CBD5E1!important;border-radius:8px!important;background:#fff!important;resize:vertical;scroll-margin-block:12px;}
#view-lesson #lesson-stage-card #language-lab #pattern-response:focus{border-color:#A97700!important;outline:2px solid #F5B80066;outline-offset:1px;}
@supports(field-sizing:content){#view-lesson #lesson-stage-card #language-lab #pattern-response{field-sizing:content;}}
#view-lesson #lesson-stage-card #language-lab>details{padding:0!important;margin:0!important;}
#view-lesson #lesson-stage-card #language-lab>details>summary{min-height:44px;box-sizing:border-box;padding:11px 0;font-size:14px!important;line-height:1.5;cursor:pointer;}
#view-lesson #lesson-stage-card #language-lab>section[aria-live="polite"]{padding-top:10px!important;}
#view-lesson #lesson-stage-card #language-lab>section[aria-live="polite"] .text-5xl{font-size:32px!important;}
/* The browser retains its normal page scroll and centered desktop width. */
html:not(.nahtive-native) #view-lesson:not(.hidden){min-height:100dvh;}
html:not(.nahtive-native) #view-lesson:not(.hidden)>footer{position:sticky!important;bottom:0!important;z-index:20;flex:0 0 auto;padding:10px 18px max(10px,env(safe-area-inset-bottom))!important;}
html:not(.nahtive-native) #view-lesson>footer>div{gap:6px!important;}
html:not(.nahtive-native) #view-lesson #lesson-dock-status:empty{display:none;}
/* Native focus already keeps the header/dock outside the scrolling body. */
html.nahtive-native #view-lesson:not(.hidden)>main{justify-content:flex-start!important;padding-top:16px!important;padding-bottom:16px!important;}
html.nahtive-native #view-lesson:not(.hidden)>main #lesson-stage-card,
html.nahtive-native #view-lesson:not(.hidden)>main #lesson-stage-card:has(.native-speech-trainer){flex:0 0 auto!important;margin:0!important;}
html.nahtive-native #view-lesson #lesson-stage-card :is(.native-speech-trainer,.native-speech-task,.native-speech-prompt,.native-speech-type-task){flex:0 0 auto!important;justify-content:flex-start!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-prompt{padding:9px 8px 6px!important;gap:9px!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-record-area{padding:8px 8px 5px!important;gap:8px!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-trainer :is(#studio-speak,#studio-type){flex:0 0 auto!important;gap:10px!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-trainer .native-speech-type-task{gap:10px!important;}
html.nahtive-native #view-lesson #lesson-stage-card #language-lab[data-native-guided="true"] .native-guided-model{padding:13px 15px!important;border-radius:10px!important;}
html.nahtive-native #view-lesson #lesson-stage-card #language-lab{gap:10px!important;}
html.nahtive-native #view-lesson #lesson-stage-card #language-lab #pattern-response,
html.nahtive-native #view-lesson #lesson-stage-card #language-lab[data-native-guided="true"] #pattern-response{min-height:52px!important;padding:12px!important;font-size:17px!important;line-height:1.4!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-balanced-assembly{gap:10px!important;}
html.nahtive-native #view-lesson #lesson-stage-card>.fade-in h2{font-size:clamp(25px,6.5vw,32px)!important;}
html.nahtive-native #view-lesson #lesson-stage-card #language-lab>.compact-lab-heading h2{font-size:clamp(25px,6vw,32px)!important;}
html.nahtive-native #view-lesson #lesson-stage-card #language-lab .lab-base h2{font-size:clamp(28px,7vw,36px)!important;}
html.nahtive-native #view-lesson #lesson-stage-card :is(.answer-choice,.skill-check-option){font-size:16px!important;line-height:1.4!important;}
html.nahtive-native #view-lesson #lesson-stage-card :is(.assembly-pool,.assembly-response) button{font-size:16px!important;}
html.nahtive-native #view-lesson #lesson-primary-btn{font-size:16px!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-balanced-assembly .assembly-response{min-height:64px!important;}
@media(max-width:640px){
  #view-lesson:not(.hidden)>header{gap:10px!important;padding-block:10px!important;}
  #view-lesson:not(.hidden)>main{padding:16px 16px 20px!important;}
  #view-lesson:not(.hidden)>main #lesson-stage-card{padding:0!important;}
  #view-lesson #lesson-stage-card :is(.answer-choice,.skill-check-option){min-height:44px!important;padding:10px 12px!important;}
  #view-lesson #lesson-stage-card .academy-audio{padding:12px!important;gap:8px!important;}
  #view-lesson #lesson-stage-card .academy-wave{height:26px!important;}
  #view-lesson #lesson-stage-card .academy-wave i{max-height:24px!important;}
  #view-lesson #lesson-stage-card #live-conversation-panel{padding-block:12px!important;}
  #view-lesson #lesson-primary-btn{min-height:48px!important;}
  html.nahtive-native #view-lesson:not(.hidden)>header{padding-top:calc(8px + env(safe-area-inset-top,0px))!important;padding-bottom:9px!important;}
}
@media(max-height:480px){
  html.nahtive-native #view-lesson:not(.hidden)>main{padding-top:9px!important;padding-bottom:9px!important;}
}
</style>`;

function one(s,from,to,label){
  if(!s.includes(from)||s.indexOf(from)!==s.lastIndexOf(from))throw new Error('Expected one '+label+'; no changes made.');
  return s.replace(from,()=>to);
}
function transform(source){
  if(source.includes(marker))return source;
  let s=one(source,'</head>',css+'\n</head>','head');
  // Use semantic class names instead of depending on dynamic child positions.
  s=one(s,'<div class="text-xs font-bold uppercase tracking-widest text-slateMuted">03 — Language Lab</div><div class="flex justify-between items-center">','<div class="compact-lab-kicker text-xs font-bold uppercase tracking-widest text-slateMuted">03 — Language Lab</div><div class="compact-lab-heading flex justify-between items-center">','language lab title');
  s=one(s,'<div class="flex gap-2">${tasks.map((_,i)=>','<div class="compact-lab-progress flex gap-2" aria-hidden="true">${tasks.map((_,i)=>','secondary progress bar');
  s=one(s,'<textarea id="pattern-response" rows="2"','<textarea id="pattern-response" rows="${[\'A1\',\'A2\'].includes(lesson.level||state.selectedLevel)?1:2}"','response rows');
  if(s.includes('placeholder="Type your answer…"')){
    s=one(s,'placeholder="Type your answer…"','placeholder="Type in Spanish…"','native placeholder');
  }else{
    s=one(s,'placeholder="Write your sentence…"','placeholder="Type in Spanish…"','browser placeholder');
  }
  return s;
}

if(require.main===module){
  const root=process.cwd(),file=path.join(root,'www','index.html'),backup=path.join(root,'.nahtive-compact-lessons-backup.html');
  if(!fs.existsSync(path.join(root,'capacitor.config.json'))||!fs.existsSync(path.join(root,'android'))||!fs.existsSync(file))throw new Error('Run this from your existing Ñahtive Android project.');
  const source=fs.readFileSync(file,'utf8');
  if(!source.includes('id="nahtive-focused-lessons-v1"')||!source.includes('SocialLogin')||!source.includes('signInWithIdToken'))throw new Error('Existing native lesson setup not detected. Nothing changed.');
  const out=transform(source);
  if(out!==source){
    if(!fs.existsSync(backup))fs.writeFileSync(backup,source,{flag:'wx'});
    const temp=file+'.mobile-tmp';fs.writeFileSync(temp,out);fs.renameSync(temp,file);
  }
  console.log('Compact lesson layout installed. Lesson content, scoring, sign-in and daily allowance preserved.');
}
module.exports={transform};
