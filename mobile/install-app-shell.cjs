#!/usr/bin/env node
'use strict';
// Ñahtive Android preview shell. Run from the existing Capacitor project root.
// Only the already-working, packaged www/index.html is modified. No root/web changes.
const fs = require('node:fs');
const path = require('node:path');
const root = process.cwd();
const file = path.join(root, 'www', 'index.html');
const marker = 'id="nahtive-mobile-shell-v1"';
const backup = path.join(root, '.nahtive-app-shell-backup.html');
const icon = (d) => '<span class="native-tab-icon" aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+d+'"/></svg></span>';
const welcome = `
<section id="nahtive-app-welcome" aria-labelledby="native-welcome-title">
  <div class="native-welcome-brand"><span class="native-mark" aria-hidden="true">Ñ</span><span>Ñahtive</span></div>
  <div class="native-welcome-content">
    <img class="native-welcome-logo" src="/apple-touch-icon.png" alt="" width="92" height="92">
    <h1 id="native-welcome-title">Make Spanish<br>your own.</h1>
    <p>Personalized lessons, real conversation, and speaking feedback.</p>
  </div>
  <div class="native-welcome-actions">
    <button id="native-welcome-google" type="button" onclick="openAccountModal();document.getElementById('modal-google-sign-in').click()">Continue with Google <span aria-hidden="true">→</span></button>
    <p>By continuing, you agree to our <a href="/terms/">Terms</a> and <a href="/privacy/">Privacy Policy</a>.</p>
  </div>
</section>`;
const nav = '<nav id="workspace-tab-nav" class="hidden" aria-label="App navigation">'+ [
  ['overview','Learn','M12 6C9 3 5 3 2 4v15c4-1 7-1 10 2 3-3 6-3 10-2V4c-3-1-7-1-10 2zM12 6v15'],
  ['conversation','Converse','M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0zM5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8'],
  ['notebook','Notebook','M6 3h13v18H6a3 3 0 0 1 0-6h13M6 3a3 3 0 0 0-3 3v12M9 7h7M9 10h5'],
  ['assessment','Assessments','M9 4H5v17h14V4h-4M9 3h6v4H9zM8 13l3 3 5-6']
].map(([view,label,d],i)=>'<button type="button" onclick="showWorkspacePanel(\''+view+'\')"'+(i===0?' aria-current="page"':'')+'>'+icon(d)+'<span>'+label+'</span></button>').join('')+'</nav>';
const shortcuts = `
<div class="native-learn-links" aria-label="Training tools">
  <button type="button" onclick="showWorkspacePanel('curriculum')">
    ${icon('M12 6c-3-3-7-3-10-2v15c4-1 7-1 10 2 3-3 6-3 10-2V4c-3-1-7-1-10 2zM12 6v15')}
    <span><strong>Lesson library</strong><small>Explore your curriculum</small></span><span aria-hidden="true">›</span>
  </button>
  <button type="button" onclick="showWorkspacePanel('progress')">
    ${icon('M4 20v-7M12 20V8M20 20V3')}
    <span><strong>Training profile</strong><small>Review your progress</small></span><span aria-hidden="true">›</span>
  </button>
</div>`;
const css = `
<style id="nahtive-mobile-shell-v1">
html.nahtive-native {--app-ink:#0b1d36;--app-gold:#f5b800;--app-paper:#faf8f5;--app-muted:#536174;--app-line:#e0dcd5;background:var(--app-paper);min-height:100%;}
html.nahtive-native body {font-family:Inter,system-ui,sans-serif;background:var(--app-paper)!important;min-height:100dvh;overflow-x:hidden;color:var(--app-ink);-webkit-tap-highlight-color:transparent;margin:0;}
html.nahtive-native button {touch-action:manipulation;}
html.nahtive-native button:focus-visible,html.nahtive-native select:focus-visible,html.nahtive-native a:focus-visible{outline:3px solid #a97800;outline-offset:3px;}
html.nahtive-native #view-home:not(.hidden),html.nahtive-native #view-lesson:not(.hidden){min-height:100dvh;box-sizing:border-box;width:100%;max-width:100%;overflow-x:clip;}
html.nahtive-native #view-home>div:first-child,html.nahtive-native #view-home>footer{display:none!important;}
html.nahtive-native #view-home:not(.learner-signed-in)>:is(header,main){display:none!important;}
html.nahtive-native #view-home.learner-signed-in #nahtive-app-welcome{display:none!important;}
html.nahtive-native #nahtive-app-welcome{box-sizing:border-box;min-height:100dvh;background:var(--app-ink);color:white;padding:calc(28px + env(safe-area-inset-top,0px)) max(26px,env(safe-area-inset-left,0px)) calc(30px + env(safe-area-inset-bottom,0px));display:flex;flex-direction:column;justify-content:space-between;gap:36px;}
.native-welcome-brand{display:flex;align-items:center;gap:9px;font-weight:800;font-size:22px;letter-spacing:-.045em;}
.native-mark{display:grid;place-items:center;width:34px;height:34px;border-radius:10px;background:#f5b800;color:#0b1d36;font-size:24px;font-weight:900;letter-spacing:0;}
.native-welcome-content{max-width:440px;margin:auto 0;}
.native-welcome-logo{width:86px;height:86px;border-radius:22px;object-fit:cover;display:block;margin:0 0 26px;background:#f5b800;}
.native-welcome-content h1{color:white!important;font-weight:800!important;font-size:clamp(42px,10vw,60px)!important;line-height:1.03!important;letter-spacing:-.06em;margin:0 0 18px!important;}
.native-welcome-content p{max-width:340px;font-size:17px;line-height:1.65;color:#cbd5e1!important;margin:0;}
.native-welcome-actions{width:100%;max-width:440px;align-self:center;display:grid;gap:17px;}
#native-welcome-google{display:flex;justify-content:space-between;align-items:center;gap:12px;min-height:58px;padding:16px 20px;border:0;border-radius:14px;background:#f5b800;color:#0b1d36;font-size:16px;font-weight:800;}
.native-welcome-actions p{font-size:12px;line-height:1.65;color:#cbd5e1;text-align:center;margin:0;}
.native-welcome-actions a{color:white;text-decoration:underline;}
html.nahtive-native #view-home.learner-signed-in:not(.premium-public)>header{position:sticky!important;top:0!important;z-index:45!important;background:#faf8f5!important;border:0!important;border-bottom:1px solid var(--app-line)!important;width:100%!important;max-width:none!important;min-height:70px!important;box-sizing:border-box;padding:calc(12px + env(safe-area-inset-top,0px)) 20px 12px!important;display:flex!important;justify-content:space-between!important;align-items:center!important;}
html.nahtive-native #view-home.learner-signed-in:not(.premium-public)>header>div:first-child>div:first-child{width:38px!important;height:38px!important;background:#f5b800!important;color:#0b1d36!important;border-radius:12px!important;font-size:24px!important;}
html.nahtive-native #view-home.learner-signed-in:not(.premium-public)>header>div:first-child>div:nth-child(2)>div:last-child{display:none!important;}
html.nahtive-native #view-home.learner-signed-in:not(.premium-public)>header :is(nav,.reference-start,.reference-mobile-menu,#header-upgrade,#workspace-nav-btn,#plan-badge-text){display:none!important;}
html.nahtive-native #view-home.learner-signed-in #home-account-btn{display:grid!important;place-items:center!important;width:46px!important;height:46px!important;padding:0!important;background:#fff!important;color:#0b1d36!important;border:1px solid var(--app-line)!important;border-radius:50%!important;}
html.nahtive-native #view-home.learner-signed-in #home-account-btn :is(#account-status-dot,#account-status-label){display:none!important;}
html.nahtive-native #view-home.learner-signed-in #home-account-btn .native-tab-icon{display:flex!important;}
html.nahtive-native #view-home.learner-signed-in:not(.premium-public)>main:not(.public-home){display:block!important;width:100%!important;max-width:720px!important;margin:0 auto!important;padding:22px 20px calc(94px + env(safe-area-inset-bottom,0px))!important;box-sizing:border-box;}
html.nahtive-native #view-home.learner-signed-in:not(.premium-public)>main>section:not(.hidden){max-width:100%!important;width:100%!important;margin:0!important;box-sizing:border-box;min-width:0;}
html.nahtive-native #view-home.learner-signed-in:not(.premium-public) #workspace-tab-nav:not(.hidden){position:fixed!important;inset:auto 0 0 0!important;z-index:60!important;display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;grid-template-rows:1fr!important;align-items:center!important;gap:0!important;width:100%!important;height:calc(72px + env(safe-area-inset-bottom,0px))!important;max-height:none!important;min-height:0!important;background:#fff!important;border:0!important;border-top:1px solid var(--app-line)!important;border-radius:0!important;margin:0!important;padding:6px 5px calc(6px + env(safe-area-inset-bottom,0px))!important;box-sizing:border-box;overflow:hidden!important;box-shadow:none!important;}
html.nahtive-native #view-home.learner-signed-in:not(.premium-public) #workspace-tab-nav:not(.hidden)>button[onclick]{display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;gap:4px!important;border:0!important;border-radius:0!important;background:transparent!important;color:#536174!important;min-width:0!important;max-width:100%;height:58px!important;min-height:48px!important;max-height:none!important;width:100%!important;padding:3px 0!important;margin:0!important;font-size:10.5px!important;font-weight:700!important;line-height:1.1;text-align:center;white-space:normal!important;}
.native-tab-icon{display:inline-flex;align-items:center;justify-content:center;flex:none;}
html.nahtive-native #view-home.learner-signed-in:not(.premium-public) #workspace-tab-nav button .native-tab-icon{width:46px;height:30px;border-radius:16px;padding:3px 0;box-sizing:border-box;}
html.nahtive-native #view-home.learner-signed-in:not(.premium-public) #workspace-tab-nav button[aria-current="page"]{color:#0b1d36!important;font-weight:800!important;}
html.nahtive-native #view-home.learner-signed-in:not(.premium-public) #workspace-tab-nav button[aria-current="page"] .native-tab-icon{background:#ffefb2;color:#0b1d36;}
html.nahtive-native #view-home.learner-signed-in:not(.premium-public) #workspace-dashboard:not(.hidden){display:flex!important;flex-direction:column!important;gap:18px!important;padding:0!important;}
html.nahtive-native #view-home #workspace-dashboard .learner-welcome{display:flex!important;flex-direction:column!important;align-items:stretch!important;gap:14px!important;margin:0 0 3px!important;}
html.nahtive-native #view-home #workspace-dashboard .learner-eyebrow{display:none!important;}
html.nahtive-native #view-home #workspace-dashboard .learner-welcome h1{font-size:clamp(29px,7.8vw,40px)!important;line-height:1.14!important;font-weight:800!important;letter-spacing:-.045em;margin:0;}
html.nahtive-native #view-home #workspace-dashboard .learner-level-control{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:10px!important;min-width:0!important;max-width:100%!important;width:100%!important;}
html.nahtive-native #view-home #workspace-dashboard .learner-level-control label{font-size:13px;color:#536174!important;}
html.nahtive-native #view-home #workspace-dashboard .learner-level-control select{width:auto!important;max-width:68%!important;border:1px solid var(--app-line)!important;border-radius:10px!important;padding:10px!important;font-size:14px!important;min-height:44px!important;font-weight:700;}
html.nahtive-native #view-home #workspace-dashboard section.learner-next{background:#0b1d36!important;color:#fff!important;border-radius:20px!important;padding:22px!important;gap:10px!important;box-shadow:none!important;border:none!important;min-width:0!important;}
html.nahtive-native #view-home #workspace-dashboard section.learner-next .learner-next-meta{color:#f5b800!important;font-size:11px!important;font-weight:700!important;gap:6px;letter-spacing:.035em;}
html.nahtive-native #view-home #workspace-dashboard section.learner-next #dashboard-next-code{color:#f5b800!important;letter-spacing:0;font-size:11px!important;}
html.nahtive-native #view-home #workspace-dashboard section.learner-next #dashboard-next-title{color:#fff!important;font-size:clamp(24px,6.5vw,34px)!important;line-height:1.16!important;letter-spacing:-.03em;margin:8px 0!important;overflow-wrap:anywhere;}
html.nahtive-native #view-home #workspace-dashboard section.learner-next :is(#dashboard-next-outcome,#dashboard-next-mode,#dashboard-generate-status,#daily-free-allowance){color:#cbd5e1!important;font-size:13px!important;line-height:1.5!important;margin:0!important;}
html.nahtive-native #view-home #workspace-dashboard section.learner-next #dashboard-next-mode{display:none!important;}
html.nahtive-native #view-home #workspace-dashboard section.learner-next .academy-unit-progress{margin:8px 0 0!important;max-width:none!important;}
html.nahtive-native #view-home #workspace-dashboard section.learner-next #dashboard-generate-btn{display:block!important;min-height:54px!important;max-width:none!important;width:100%!important;border-radius:12px!important;margin:10px 0 0!important;text-align:center!important;font-size:15px!important;font-weight:800!important;padding:14px!important;background:#f5b800!important;color:#0b1d36!important;}
html.nahtive-native #view-home #workspace-dashboard #dashboard-generate-status:not([data-error]):not(:empty){font-size:12px!important;}
html.nahtive-native #view-home #workspace-dashboard #today-reinforcement:not(.hidden){padding:12px 0!important;margin:0!important;min-height:48px;text-align:left;border-bottom:1px solid var(--app-line)!important;}
.native-learn-links{display:grid;gap:0;}
.native-learn-links button{display:flex;align-items:center;gap:13px;min-height:76px;padding:13px 0;border:0;border-bottom:1px solid #e0dcd5;background:transparent;text-align:left;color:#0b1d36;width:100%;}
.native-learn-links button>.native-tab-icon{width:42px;height:42px;border-radius:13px;background:#f1ead9;color:#0b1d36;}
.native-learn-links button>span:nth-child(2){flex:1;min-width:0;}
.native-learn-links strong{font-size:16px;font-weight:800;display:block;}
.native-learn-links small{display:block;color:#536174;font-size:12.5px;margin-top:4px;}
.native-learn-links button>span:last-child{font-size:24px;color:#536174;}
html.nahtive-native #view-home #curriculum-path:not(.hidden){background:transparent!important;border:0!important;box-shadow:none!important;padding:0!important;}
html.nahtive-native #view-home :is(#workspace-notebook,#workspace-progress,#workspace-assessment,#workspace-reinforcement,#conversation-workspace):not(.hidden){padding:0!important;}
html.nahtive-native #view-home :is(#workspace-notebook,#workspace-progress,#workspace-assessment,#workspace-reinforcement,#conversation-workspace) h1{font-size:30px!important;line-height:1.14!important;font-weight:800!important;letter-spacing:-.04em;}
html.nahtive-native #view-home #conversation-workspace .academy-conversation{border-radius:20px!important;}
html.nahtive-native #view-lesson:not(.hidden){display:flex!important;flex-direction:column!important;background:#faf8f5!important;}
html.nahtive-native #view-lesson>header{position:sticky!important;top:0!important;z-index:30!important;display:flex!important;align-items:center!important;width:100%!important;max-width:720px!important;background:#faf8f5!important;padding:calc(12px + env(safe-area-inset-top,0px)) 16px 12px!important;border-bottom:1px solid var(--app-line)!important;}
html.nahtive-native #view-lesson>main{width:100%!important;max-width:720px!important;justify-content:flex-start!important;flex:1 0 auto!important;padding:22px 20px 28px!important;}
html.nahtive-native #view-lesson #lesson-stage-card{padding:0!important;background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important;min-width:0!important;}
html.nahtive-native #view-lesson>footer{position:sticky!important;bottom:0!important;z-index:30!important;background:#fff!important;width:100%!important;max-width:none!important;margin-top:auto!important;padding:12px 20px calc(12px + env(safe-area-inset-bottom,0px))!important;border-top:1px solid var(--app-line)!important;}
html.nahtive-native #view-lesson>footer>div{max-width:680px!important;width:100%!important;margin:0 auto!important;background:transparent!important;border:0!important;padding:0!important;box-shadow:none!important;gap:8px!important;}
html.nahtive-native #view-lesson #lesson-primary-btn{min-height:52px!important;width:100%!important;border-radius:12px!important;background:#f5b800!important;color:#0b1d36!important;}
html.nahtive-native #view-lesson #lesson-primary-btn:disabled{opacity:.55;}
html.nahtive-native #view-lesson :is(input,textarea),html.nahtive-native #view-home :is(input,textarea){font-size:16px;}
html.nahtive-native #account-modal:not(.hidden){z-index:80!important;}
html.nahtive-native #account-modal:not(.account-authenticated) #modal-user-box{display:block!important;}
html.nahtive-native #account-modal #workspace-account-links a[href="/resources"],html.nahtive-native #account-modal #workspace-account-links a[href="/methodology"]{display:none!important;}
html.nahtive-native #account-modal #account-upgrade,html.nahtive-native #account-modal #billing-portal{display:none!important;}
html.nahtive-native #account-modal:not(.hidden)>div{max-height:min(86dvh,720px)!important;overflow-y:auto!important;}
html.nahtive-native #training-upgrade :is(.upgrade-price,.upgrade-cta,.upgrade-note,.upgrade-content>ul){display:none!important;}
html.nahtive-native #training-upgrade .upgrade-content>p:not(.upgrade-kicker):not(.upgrade-note){color:#e2e8f0!important;}
@media (max-width:350px){html.nahtive-native #view-home.learner-signed-in:not(.premium-public)>main:not(.public-home){padding-inline:14px!important;}html.nahtive-native #view-home #workspace-dashboard section.learner-next{padding:18px!important;}}
</style>`;
function once(source, pattern, replacement, label){
  const found=source.match(pattern instanceof RegExp?pattern:new RegExp(pattern.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'g'));
  if(!found||found.length!==1)throw new Error('Expected one '+label+'; no changes made. Found '+(found?found.length:0));
  return source.replace(pattern,()=>replacement);
}
function transform(source) {
  if(source.includes(marker))return source;
  let out=source;
  out=once(out,'<html lang="en">','<html lang="en" class="nahtive-native">','HTML root');
  out=once(out,'name="viewport" content="width=device-width, initial-scale=1.0"','name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover"','viewport');
  out=once(out,'</head>',css+'\n</head>','head');
  out=once(out,'<!-- Minimal In-Flow Header -->',welcome+'\n<!-- Minimal In-Flow Header -->','welcome anchor');
  out=once(out,/<nav id="workspace-tab-nav"[^>]*>[\s\S]*?<\/nav>/g,nav,'workspace navigation');
  out=once(out,'<span id="account-status-dot"',icon('M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21v-2a8 8 0 0 1 16 0v2')+'<span id="account-status-dot"','profile icon');
  out=once(out,'id="home-account-btn"','id="home-account-btn" aria-label="Account and settings"','profile label');
  out=once(out,'<button id="today-reinforcement"',shortcuts+'\n<button id="today-reinforcement"','library shortcuts');
  // The old navigation mapped secondary pages to a "More" tab. Keep state and
  // current-page highlighting consistent with the four new app tabs.
  const oldMaps=out.match(/\(window\.innerWidth>=768\?[^:]+:\(\{notebook:'more',assessment:'more',progress:'more',pricing:'more',method:'more'\}\[[^\]]+\]\|\|[^)]+\)\)/g);
  if(!oldMaps||oldMaps.length!==2)throw new Error('Workspace tab mapping changed; no changes made.');
  for(const [index, old] of oldMaps.entries()){
    const v=index===0?'view':'state.activeWorkspaceView';
    out=out.replace(old,"({curriculum:'overview',reinforcement:'overview',progress:'overview',pricing:'overview',method:'overview',more:'overview'}["+v+"]||"+v+")");
  }
  // Leave existing entitlements untouched. Do not expose web Stripe checkout
  // in the Android preview; native Play billing is a separate release task.
  out=once(out,'async function requestBilling(action){',"async function requestBilling(action){\n      if(document.documentElement.classList.contains('nahtive-native')){alert('Subscriptions are not available in this Android preview. Your existing membership still works.');return;}","billing entry");
  out=once(out,"You've reached today's three-new-lesson allowance. Unlock unlimited new lessons and keep building your Spanish.","You've reached today's three-new-lesson allowance. Come back tomorrow, or practice a lesson you've already completed.","daily-limit copy");
  out=once(out,'Your daily training is complete.<br>Keep your momentum.','Your daily training is complete.','daily-limit heading');
  return out;
}
if(require.main===module){
  if(!fs.existsSync(path.join(root,'capacitor.config.json'))||!fs.existsSync(path.join(root,'android'))||!fs.existsSync(file))throw new Error('Run this from your existing Ñahtive Android project folder.');
  const source=fs.readFileSync(file,'utf8');
  if(source.includes(marker)){console.log('Ñahtive mobile shell is already installed.');process.exit(0);}
  if(!source.includes('SocialLogin')||!source.includes('signInWithIdToken'))throw new Error('Working native Google sign-in code not detected. Stop here to preserve your setup.');
  const out=transform(source);
  if(!fs.existsSync(backup))fs.writeFileSync(backup,source,{flag:'wx'});
  const temp=file+'.mobile-tmp';
  fs.writeFileSync(temp,out);
  fs.renameSync(temp,file);
  console.log('Ñahtive mobile shell installed. Native sign-in and lesson logic preserved.');
  console.log('Backup: '+backup);
}
module.exports={transform};
