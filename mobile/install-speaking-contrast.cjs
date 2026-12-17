#!/usr/bin/env node
'use strict';
// Fix legacy native lesson layout rules that made the speaking panel transparent
// while its foreground remained white. Scope this to the voice conversation panel.
const fs=require('node:fs'),path=require('node:path');
const marker='id="nahtive-speaking-contrast-v1"';
const css=`<style id="nahtive-speaking-contrast-v1">
@layer nahtive-speaking-contrast {
  #view-lesson #lesson-stage-card #live-conversation-panel{
    background:#F1F5F9!important;color:#0B1D36!important;
  }
  #view-lesson #lesson-stage-card #live-conversation-panel #live-conversation-status{
    color:#334155!important;
  }
  /* Important declarations in this layer override earlier unlayered Android
     focus/compact rules, including their more-specific transparent background. */
  #view-lesson #lesson-stage-card .speaking-practice-v2 #live-conversation-panel{
    display:flex!important;flex-direction:column!important;gap:10px!important;
    background:#0B1D36!important;color:#FFFFFF!important;
    border:0!important;border-radius:16px!important;box-shadow:none!important;
    padding:17px 18px!important;min-width:0!important;
  }
  #view-lesson #lesson-stage-card .speaking-practice-v2 #live-conversation-panel .speaking-practice-voice{
    display:flex!important;align-items:center!important;gap:14px!important;
  }
  #view-lesson #lesson-stage-card .speaking-practice-v2 #live-conversation-panel [data-speaking-status-heading]{
    color:#FFFFFF!important;font-size:18px!important;line-height:1.25!important;
    margin:0 0 4px!important;
  }
  #view-lesson #lesson-stage-card .speaking-practice-v2 #live-conversation-panel #live-conversation-status{
    color:#DCE6F3!important;font-size:14.5px!important;line-height:1.45!important;
    overflow-wrap:anywhere!important;
  }
  #view-lesson #lesson-stage-card .speaking-practice-v2 #live-conversation-panel .speaking-practice-icon{
    background:#F5B800!important;color:#0B1D36!important;border:0!important;
  }
  #view-lesson #lesson-stage-card .speaking-practice-v2[data-live-phase="error"] #live-conversation-panel .speaking-practice-icon{
    background:#FFE6A3!important;color:#0B1D36!important;
  }
  @media(max-width:360px){
    #view-lesson #lesson-stage-card .speaking-practice-v2 #live-conversation-panel{padding:13px!important;}
  }
}
</style>`;
function transform(source){
 if(source.includes(marker))return source;
 if(!source.includes('id="lesson-stage-card"')||!source.includes('live-conversation-status')||!source.includes('</head>'))throw Error('Expected Ñahtive lesson controls not found. No changes made.');
 return source.replace('</head>',css+'\n</head>');
}
module.exports={transform};
if(require.main===module){
 const file=process.argv[2]||path.join(process.cwd(),'www','index.html');
 const source=fs.readFileSync(file,'utf8'),next=transform(source);
 if(source===next){console.log('Speaking contrast fix already installed.');process.exit(0);}
 const backup=path.join(path.dirname(path.dirname(path.resolve(file))),'.nahtive-speaking-contrast-backup.html');
 if(!fs.existsSync(backup))fs.writeFileSync(backup,source,{flag:'wx'});
 fs.writeFileSync(file+'.contrast-tmp',next);fs.renameSync(file+'.contrast-tmp',file);
 console.log('Speaking practice contrast fixed. All login, lesson and audio logic retained.');
}
