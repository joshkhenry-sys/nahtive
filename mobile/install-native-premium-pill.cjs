'use strict';

// Install only in the bundled Capacitor UI. Never overwrite index.html at
// the repository root or replace locally installed audio/auth/brand patches.
const fs = require('node:fs');
const path = require('node:path');
const MARK = 'nahtive-native-premium-pill-v1';

const CSS = `<style id="${MARK}">
#native-premium-pill, #native-premium-options { display:none!important; }
html.nahtive-native #view-home.learner-signed-in:not(.premium-public):not(.hidden)>header #native-premium-pill:not([hidden]) {
  display:inline-flex!important; align-items:center; justify-content:center;
  flex:0 0 auto; min-height:44px; min-width:44px; margin:0; padding:0!important;
  border:0!important; background:transparent!important; box-shadow:none!important;
  cursor:pointer; color:#795800!important; font:600 13px/1.2 Inter,system-ui,sans-serif;
}
#native-premium-pill .native-premium-label {
  display:inline-flex; align-items:center; justify-content:center; gap:5px;
  padding:7px 11px; border-radius:999px; background:#FFF1C4;
  color:#795800!important; white-space:nowrap; letter-spacing:0;
}
#native-premium-pill svg { width:15px; height:15px; flex:0 0 15px; }
#native-premium-pill .native-premium-check,
#native-premium-pill[data-active="true"] .native-premium-sparkle { display:none; }
#native-premium-pill[data-active="true"] .native-premium-check { display:block; }
#native-premium-pill:active .native-premium-label { background:#FCE7A0; }
#native-premium-pill:focus-visible { outline:2px solid #795800; outline-offset:2px; border-radius:999px; }
html.nahtive-native #view-home.learner-signed-in #header-upgrade,
html.nahtive-native #view-home.learner-signed-in #workspace-upgrade { display:none!important; }
html.nahtive-native #account-modal #native-premium-options:not([hidden]) {
  display:grid!important; gap:9px; padding-top:12px; border-top:1px solid #506077;
  font:400 13px/1.5 Inter,system-ui,sans-serif; color:#D8E0EA;
}
#native-premium-options .native-premium-option { display:grid; gap:3px; }
#native-premium-options .native-premium-option strong { font-weight:600; color:#FFF; }
#native-premium-options .native-premium-option:last-of-type strong { color:#FFE18A; }
#native-premium-options #native-premium-purchase-note { font-size:12px; color:#D8E0EA; margin:4px 0 0; }
</style>`;

const PILL = `<button id="native-premium-pill" type="button" hidden aria-label="Premium · View membership" aria-haspopup="dialog" data-active="false" onclick="openNativePremiumMembership()"><span class="native-premium-label"><svg class="native-premium-sparkle" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M12 2 14.8 9.2 22 12 14.8 14.8 12 22 9.2 14.8 2 12 9.2 9.2Z"/></svg><svg class="native-premium-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>Premium</span></button>`;

const OPTIONS = `<div id="native-premium-options" hidden>
  <div class="native-premium-option"><strong>Free · Current plan</strong><span>3 new lessons daily.</span></div>
  <div class="native-premium-option"><strong>Premium</strong><span>Unlimited new lessons and expanded learning access.</span></div>
  <p id="native-premium-purchase-note">In-app subscriptions are not available in this build. Existing Premium memberships work here.</p>
</div>`;

const RUNTIME = `
    function renderNativePremiumPill(){
      const pill=document.getElementById('native-premium-pill');
      const options=document.getElementById('native-premium-options');
      if(!pill||!options)return;
      const native=document.documentElement.classList.contains('nahtive-native');
      const signedIn=native&&!!state.user;
      const known=signedIn&&(billingOwner===state.user.id||state.dailyQuota?.owner===state.user.id);
      const active=known&&state.plan==='pro';
      pill.hidden=!signedIn;
      pill.dataset.active=String(active);
      pill.setAttribute('aria-label',active?'Premium active · View membership':'Premium · View membership');
      options.hidden=!known||active;
    }
    function openNativePremiumMembership(){
      if(!document.documentElement.classList.contains('nahtive-native')||!state.user)return;
      openAccountModal();
      const details=document.querySelector('#account-modal .account-membership-card details');
      if(details){
        details.open=true;
        requestAnimationFrame(()=>{
          const summary=details.querySelector('summary');
          if(summary) summary.focus({preventScroll:true});
          details.scrollIntoView({block:'nearest'});
        });
      }
    }
`;

function replaceOnce(source, regex, replacement, label){
  const matches=Array.from(source.matchAll(regex));
  if(matches.length!==1)throw new Error('Expected exactly one '+label+'; found '+matches.length+'. No files were changed.');
  return source.replace(regex,replacement);
}

function transform(source){
  if(source.includes(MARK)){
    if(!source.includes('id="native-premium-pill"') || !source.includes('id="native-premium-options"') || !source.includes('renderNativePremiumPill();')){
      throw new Error('Incomplete earlier Premium installation; no files changed.');
    }
    return source;
  }
  if(!source.includes('nahtive-native')||!source.includes('function openAccountModal()')){
    throw new Error('The installed app shell and account modal are required. No files changed.');
  }
  let result=replaceOnce(source, /<button\b[^>]*\bid="home-account-btn"[^>]*>/g, m=>PILL+m,'account button');
  result=replaceOnce(result, /<p\b[^>]*\bid="account-plan-benefits"[^>]*>\s*<\/p>/g, m=>m+OPTIONS,'membership panel');
  result=replaceOnce(result, /function renderAccountMembership\(\)\s*\{/g, m=>RUNTIME+m+'\n      renderNativePremiumPill();','membership renderer');
  return replaceOnce(result, /<\/head\s*>/gi, m=>CSS+'\n'+m,'head closing tag');
}

function install(root){
  const file=path.join(root,'www','index.html');
  if(!fs.existsSync(file))throw new Error('Run from the Ñahtive project directory containing www/index.html.');
  const source=fs.readFileSync(file,'utf8');
  const result=transform(source);
  if(result===source){console.log('Native Premium pill is already installed.');return;}
  const backup=path.join(root,'.nahtive-premium-backup');
  fs.mkdirSync(backup,{recursive:true});
  const backupFile=path.join(backup,'index.html');
  if(!fs.existsSync(backupFile))fs.writeFileSync(backupFile,source,{flag:'wx'});
  const temp=file+'.premium-tmp';
  fs.writeFileSync(temp,result);
  fs.renameSync(temp,file);
  console.log('Native Premium pill installed. Backup: '+backupFile);
  console.log('Run npx cap copy, then rebuild the native apps. Web source and audio patches are unchanged.');
}
if(require.main===module)install(process.cwd());
module.exports={transform,RUNTIME};
