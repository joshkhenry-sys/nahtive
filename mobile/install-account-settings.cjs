#!/usr/bin/env node
'use strict';
// Patch the existing Capacitor build in place; leave auth, speech, lesson and native startup code intact.
const fs = require('node:fs'), path = require('node:path');
const marker = 'id="nahtive-account-v1"';
const icon = (body, cls='') => `<svg class="${cls}" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const person = icon('<circle cx="12" cy="8" r="3.4"/><path d="M4.8 21v-2.4a7.2 7.2 0 0 1 14.4 0V21"/>');
const chevron = icon('<path d="m9 18 6-6-6-6"/>','account-chevron');
const learning = icon('<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2" fill="#F8F7F3"/><circle cx="15" cy="12" r="2" fill="#F8F7F3"/><circle cx="10" cy="18" r="2" fill="#F8F7F3"/>');
const privacy = icon('<path d="M12 3 4.5 6v5.6c0 4.3 3.1 7.8 7.5 9.4 4.4-1.6 7.5-5.1 7.5-9.4V6L12 3Z"/><path d="m9 12 2 2 4-4"/>');
const help = icon('<circle cx="12" cy="12" r="9"/><path d="M9.1 9a2.9 2.9 0 1 1 4.6 2.3c-1.2.9-1.7 1.2-1.7 2.7M12 17.3h.01"/>');
const style = `<style id="nahtive-account-v1">
@layer nahtive-account {
  #account-modal:not(.account-authenticated) .account-signed-in-only,
  #account-modal.account-authenticated .account-signin-brand,
  #account-modal.account-authenticated .signin-status-row,
  #account-modal.account-authenticated .signin-actions,
  #account-modal.account-authenticated .signin-footer,
  #account-modal.account-authenticated .signin-provider-area:has(#modal-user-box:empty){display:none!important}
  #account-modal.account-authenticated:not(.hidden){background:rgba(11,29,54,.40)!important}
  #account-modal.account-authenticated>.account-settings-shell{box-sizing:border-box!important;display:flex!important;flex-direction:column!important;gap:0!important;max-width:480px!important;width:100%!important;max-height:min(92dvh,810px)!important;overflow:auto!important;overscroll-behavior:contain!important;background:#F8F7F3!important;color:#0B1D36!important;border:1px solid #E0DFD8!important;border-radius:24px!important;padding:0!important;box-shadow:0 22px 80px #0B1D3630!important}
  #account-modal.account-authenticated>.account-settings-shell>*{margin:0!important}
  #account-modal.account-authenticated .account-settings-header{position:sticky!important;top:0!important;z-index:2!important;background:#F8F7F3!important;flex-shrink:0!important;display:flex!important;align-items:center!important;justify-content:space-between!important;padding:16px 24px!important;border-bottom:1px solid #E0DFD8!important}
  #account-modal .account-heading{display:flex;align-items:center;gap:12px}
  #account-modal .account-heading img{display:block;width:38px;height:38px;object-fit:contain}
  #account-modal .account-heading h2{font-size:20px;letter-spacing:-.035em;margin:0;color:#0B1D36;line-height:1.2}
  #account-modal.account-authenticated .account-close{background:transparent!important;border:0!important;border-radius:50%!important;display:grid!important;place-items:center!important;color:#0B1D36!important;min-width:44px!important;min-height:44px!important;font-size:22px!important}
  #account-modal.account-authenticated .account-close:hover{background:#EEEEE8!important}
  #account-modal.account-authenticated .signin-provider-area{background:transparent!important;padding:12px 24px 0!important}
  #account-modal.account-authenticated #modal-user-box{color:#963823!important;font-size:13px!important;line-height:1.4!important}
  #account-modal .account-body{display:flex;flex-direction:column;gap:23px;padding:22px 24px 24px;min-width:0;flex:1}
  #account-modal .account-profile{text-align:center;display:grid;justify-items:center;gap:6px;min-width:0;padding:0 0 2px}
  #account-modal .account-avatar{display:grid;place-items:center;width:68px;height:68px;border:1px solid #D8D9D4;border-radius:50%;background:#FFF;color:#0B1D36;margin-bottom:6px}
  #account-modal .account-avatar svg{width:34px;height:34px}
  #account-modal #account-display-name{font-size:24px;line-height:1.25;letter-spacing:-.035em;color:#0B1D36;margin:0;overflow-wrap:anywhere}
  #account-modal #account-display-email{font-size:14px;line-height:1.5;color:#536071;max-width:100%;margin:0;overflow-wrap:anywhere}
  #account-modal .account-membership-card{background:#0B1D36;border-radius:19px;color:#FFF;padding:20px;min-width:0}
  #account-modal .account-membership-card #billing-membership{color:#FFF!important;font-size:21px!important;font-weight:700!important;letter-spacing:-.025em;line-height:1.25;margin:0 0 5px!important}
  #account-modal #account-membership-detail{font-size:14px;line-height:1.5;color:#D8E0EA;margin:0}
  #account-modal .account-membership-card details{margin-top:17px}
  #account-modal summary{cursor:pointer;list-style:none;user-select:none}
  #account-modal summary::-webkit-details-marker{display:none}
  #account-modal summary:focus-visible,#account-modal button:focus-visible,#account-modal a:focus-visible{outline:2px solid #997100;outline-offset:3px}
  #account-modal .account-plan-summary{display:flex;align-items:center;justify-content:center;gap:8px;background:#F5B800;color:#0B1D36;min-height:46px;border-radius:11px;text-align:center;font-size:14px;font-weight:600;padding:12px}
  #account-modal .account-plan-summary .account-chevron{width:18px;height:18px;transform:rotate(90deg)}
  #account-modal details[open]>.account-plan-summary .account-chevron{transform:rotate(-90deg)}
  #account-modal .account-plan-options{display:grid;gap:12px;margin-top:15px;color:#D8E0EA;font-size:13px;line-height:1.5}
  #account-modal .account-plan-options p{margin:0}
  #account-modal .account-plan-options button:not([hidden]){width:100%;min-height:44px;border:1px solid #8997A9!important;background:transparent!important;color:#FFF!important;border-radius:9px!important;padding:10px 12px!important;font-size:13px!important}
  #account-modal .account-plan-options [hidden]{display:none!important}
  html.nahtive-native #account-modal .account-plan-options :is(#account-upgrade,#billing-portal){display:none!important}
  #account-modal .account-rows{border-top:1px solid #DFE0D9}
  #account-modal .account-row{border-bottom:1px solid #DFE0D9}
  #account-modal .account-row>summary{display:flex;align-items:center;gap:12px;color:#0B1D36;font-weight:600;font-size:15px;padding:14px 2px;min-height:58px;box-sizing:border-box}
  #account-modal .account-row>summary>svg:first-child{width:22px;height:22px;flex:0 0 22px}
  #account-modal .account-row>summary .account-chevron{margin-left:auto;width:19px;height:19px;color:#687484;flex:0 0 19px}
  #account-modal .account-row[open]>summary .account-chevron{transform:rotate(90deg)}
  #account-modal .account-row-body{padding:0 2px 16px 36px;color:#536071;font-size:13px;line-height:1.55}
  #account-modal .account-row-body a{display:block;color:#0B1D36;font-weight:600;text-decoration:underline;text-underline-offset:3px;padding:7px 0;overflow-wrap:anywhere}
  #account-modal #learning-intelligence-settings{background:transparent!important;border:0!important;padding:0!important;border-radius:0!important}
  #account-modal #learning-intelligence-settings input{accent-color:#F5B800!important;min-width:18px;min-height:18px}
  #account-modal .account-row-body #workspace-account-links:not(.hidden){display:grid!important;gap:0!important}
  html.nahtive-native #account-modal #workspace-account-links{display:none!important}
  #account-modal .account-native-help{display:none!important}
  html.nahtive-native #account-modal .account-native-help{display:block!important}
  #account-modal.account-authenticated #modal-sign-out:not(.hidden){margin-top:auto!important;width:100%!important;min-height:48px!important;border:1px solid #A3ADB9!important;color:#0B1D36!important;background:transparent!important;border-radius:11px!important;font-size:15px!important;padding:12px!important}
  #account-modal.account-authenticated #modal-sign-out:hover{background:#EEEEE8!important}
  #account-modal.account-authenticated #modal-sign-out:disabled{opacity:.55}
  body:has(#account-modal.account-authenticated:not(.hidden)){overflow:hidden!important}
  @media(max-width:767px){
    #account-modal.account-authenticated:not(.hidden){padding:0!important;align-items:stretch!important;justify-content:stretch!important}
    #account-modal.account-authenticated:not(.hidden)>.account-settings-shell{height:100dvh!important;max-height:100dvh!important;max-width:none!important;border:0!important;border-radius:0!important;box-shadow:none!important}
    #account-modal.account-authenticated .account-settings-header{padding:calc(12px + env(safe-area-inset-top,0px)) 20px 12px!important}
    #account-modal .account-body{padding:23px 20px calc(22px + env(safe-area-inset-bottom,0px));gap:23px}
  }
  html.nahtive-native #account-modal.account-authenticated:not(.hidden){padding:0!important;align-items:stretch!important;justify-content:stretch!important;z-index:90!important}
  html.nahtive-native #account-modal.account-authenticated:not(.hidden)>.account-settings-shell{height:100dvh!important;max-height:100dvh!important;max-width:none!important;border:0!important;border-radius:0!important;box-shadow:none!important}
  html.nahtive-native #account-modal.account-authenticated .account-settings-header{padding-top:calc(12px + env(safe-area-inset-top,0px))!important}
  html.nahtive-native #account-modal .account-body{padding-bottom:calc(22px + env(safe-area-inset-bottom,0px))}
}
</style>`;
function one(s, pattern, value, label) {
  const m=s.match(pattern);
  if(!m || m.length!==1)throw Error('Could not find '+label+' in this build. No changes saved.');
  return s.replace(pattern, () => value);
}
function extract(s, pattern,label){
 const m=s.match(pattern);if(!m)throw Error('Missing '+label+'; no changes saved.');return m[0];
}
// Sign-in shares the warm-paper account palette and approved Ñ icon. The official Google
// identity element remains untouched; native login callbacks and fallback actions stay intact.
const signinMarker='id="nahtive-signin-v2"';
const signinStyle=`<style id="nahtive-signin-v2">
@layer nahtive-signin {
  #account-modal:not(.account-authenticated):not(.hidden){background:rgba(11,29,54,.52)!important;padding:16px!important;align-items:center!important;justify-content:center!important}
  #account-modal:not(.account-authenticated)>.account-settings-shell{box-sizing:border-box!important;display:flex!important;flex-direction:column!important;gap:0!important;width:100%!important;max-width:420px!important;max-height:calc(100dvh - 32px)!important;overflow:auto!important;overscroll-behavior:contain!important;background:#F8F7F3!important;color:#0B1D36!important;border:1px solid #E0DFD8!important;border-radius:24px!important;padding:26px 30px 28px!important;box-shadow:0 22px 80px #0B1D3630!important}
  #account-modal:not(.account-authenticated)>.account-settings-shell>*{margin:0!important}
  #account-modal:not(.account-authenticated) .account-settings-header{display:flex!important;align-items:center!important;justify-content:center!important;position:relative!important;flex-shrink:0!important;border:none!important;padding:0!important;min-height:64px!important;background:transparent!important}
  #account-modal:not(.account-authenticated) .account-signin-brand{display:flex!important;align-items:center!important;justify-content:center!important}
  #account-modal:not(.account-authenticated) .signin-brand-mark{display:block!important;width:64px!important;height:64px!important;object-fit:contain!important}
  #account-modal:not(.account-authenticated) .account-close{position:absolute!important;top:-4px!important;right:-8px!important;display:grid!important;place-items:center!important;width:44px!important;height:44px!important;min-height:44px!important;min-width:44px!important;background:transparent!important;border:0!important;border-radius:50%!important;color:#0B1D36!important;font-size:21px!important}
  #account-modal:not(.account-authenticated) .account-close:hover{background:#EDECE6!important}
  #account-modal:not(.account-authenticated) .signin-intro{text-align:center!important;padding:22px 0 24px!important}
  #account-modal:not(.account-authenticated) .signin-intro h2{font-size:clamp(22px,5vw,27px)!important;line-height:1.18!important;letter-spacing:-.04em!important;color:#0B1D36!important;font-weight:700!important;margin:0 0 8px!important}
  #account-modal:not(.account-authenticated) .signin-intro p{font-size:15px!important;line-height:1.5!important;color:#536071!important;margin:0!important}
  #account-modal:not(.account-authenticated) .signin-provider-area{background:transparent!important;border:0!important;padding:0!important}
  #account-modal:not(.account-authenticated) .signin-actions{display:flex!important;flex-direction:column!important;align-items:center!important;gap:0!important;width:100%!important;margin:0!important}
  #account-modal:not(.account-authenticated) #google-native-signin:not(.hidden):not(:empty){display:flex!important;justify-content:center!important;width:100%!important;min-height:40px!important;max-width:100%!important;margin:0!important}
  #account-modal:not(.account-authenticated) #google-native-signin:empty{min-height:0!important;height:0!important;margin:0!important}
  #account-modal:not(.account-authenticated) #modal-google-sign-in:not(.hidden):not(.native-ready){display:flex!important;align-items:center!important;justify-content:center!important;background:#FFF!important;border:1px solid #AEB7C1!important;color:#0B1D36!important;border-radius:10px!important;width:100%!important;max-width:320px!important;min-height:48px!important;padding:12px 16px!important;font-size:14px!important;line-height:1.3!important}
  #account-modal:not(.account-authenticated) #modal-google-sign-in:not(.hidden):not(.native-ready):hover{background:#F0F2F3!important}
  #account-modal:not(.account-authenticated) #modal-google-sign-in.native-ready{display:none!important}
  #account-modal:not(.account-authenticated) #google-native-signin:not(:empty) + #modal-google-sign-in:not(.hidden):not(.native-ready){margin-top:10px!important}
  #account-modal:not(.account-authenticated) #modal-user-box{color:#536071!important;font-size:13px!important;line-height:1.45!important;text-align:center!important;margin:0 0 12px!important}
  #account-modal:not(.account-authenticated).signin-error #modal-user-box{color:#963823!important}
  #account-modal:not(.account-authenticated) .signin-legal{font-size:12px!important;text-align:center!important;line-height:1.55!important;color:#536071!important;padding:20px 0 0!important;margin:0!important}
  #account-modal:not(.account-authenticated) .signin-legal a{font-weight:600!important;color:#0B1D36!important;text-decoration:underline!important;text-underline-offset:3px!important}
  @media(max-width:420px){
    #account-modal:not(.account-authenticated):not(.hidden){padding:12px!important}
    #account-modal:not(.account-authenticated)>.account-settings-shell{padding:24px 18px 26px!important;border-radius:20px!important;max-height:calc(100dvh - 24px)!important}
    #account-modal:not(.account-authenticated) .account-close{right:-4px!important}
  }
  html.nahtive-native #account-modal:not(.account-authenticated):not(.hidden)>.account-settings-shell{max-height:min(86dvh,720px)!important}
}
</style>`;
function applySignin(s){
 if(s.includes(signinMarker))return s;
 const start=s.indexOf('<div id="account-modal"'),end=s.indexOf('<script',start);
 if(start<0||end<0)throw Error('Sign-in modal not found; no changes saved.');
 let modal=s.slice(start,end);
 const old=/<div class="account-signin-brand flex items-center gap-3">[\s\S]*?(?=<div class="account-heading account-signed-in-only">)/g;
 modal=one(modal,old,'<div class="account-signin-brand"><img class="signin-brand-mark" src="/assets/brand/icon.svg" alt="Ñahtive" width="64" height="64"></div>\n        ','sign-in brand header');
 modal=modal.replace('Sign in to continue your Spanish training.','Continue your Spanish training.');
 s=s.slice(0,start)+modal+s.slice(end);
 return s.replace('</head>',signinStyle+'\n</head>');
}

// Load the same brand fonts before the runtime utility stylesheet has to scan the
// application. The paint guard is fail-open; it does not interfere with session restoration.
const paintMarker='id="nahtive-first-paint-v1"';
const earlyPaint=`<link rel="preload" href="/assets/fonts/nunito-latin.woff" as="font" type="font/woff" crossorigin>
<link rel="preload" href="/assets/fonts/inter-latin.woff" as="font" type="font/woff" crossorigin>
<style id="nahtive-first-paint-v1">
  html{background:#FAF8F5;color-scheme:light}
  :where(.hidden){display:none!important}
  html.nahtive-first-paint body{visibility:hidden!important}
  html.nahtive-first-paint.nahtive-native #nahtive-native-startup{visibility:visible!important}
  @layer nahtive-identity {
    #account-modal:not(.account-authenticated) .signin-intro h2{font-family:var(--nahtive-display,Nunito,Inter,system-ui,sans-serif)!important;font-weight:800!important}
  }
</style>
<script id="nahtive-first-paint-runtime">
(()=> {
  const root=document.documentElement;
  root.classList.add('nahtive-first-paint');
  let probe=null,finished=false,frame=0;
  const deadline=setTimeout(release,1500);
  function release(){
    if(finished)return;
    finished=true;
    clearTimeout(deadline);
    if(frame)cancelAnimationFrame(frame);
    if(probe)probe.remove();
    root.classList.remove('nahtive-first-paint');
  }
  function ready(){
    if(finished)return;
    // The Tailwind CDN creates its utilities dynamically, sometimes after the first
    // browser paint. A small offscreen probe confirms the actual layout rules exist.
    probe=document.createElement('div');
    probe.className='w-9 flex';
    probe.setAttribute('aria-hidden','true');
    probe.style.cssText='position:fixed;visibility:hidden;pointer-events:none;left:-1000px;top:0';
    document.body.appendChild(probe);
    let fontsReady=!document.fonts;
    if(document.fonts){
      Promise.allSettled([
        document.fonts.load('800 27px Nunito'),
        document.fonts.load('400 16px Inter'),
        document.fonts.load('700 16px Inter')
      ]).then(()=>{fontsReady=true;});
    }
    function check(){
      if(finished)return;
      const css=getComputedStyle(probe);
      const width=2.25*parseFloat(getComputedStyle(root).fontSize);
      const layoutReady=css.display==='flex'&&Math.abs(parseFloat(css.width)-width)<1;
      if(fontsReady&&layoutReady){release();return;}
      frame=requestAnimationFrame(check);
    }
    check();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ready,{once:true});
  else ready();
})();
</script>`;
function applyFirstPaint(s){
 if(s.includes(paintMarker))return s;
 const identity=extract(s,/<link id="nahtive-identity-v1"[^>]*>/,'brand stylesheet');
 s=s.replace(identity,'');
 const earlyIdentity=identity.replace(/identity\.css\?v=[^"]+/, 'identity.css?v=20261217-2');
 return one(s,/<meta charset="UTF-8"\s*\/?>/gi,'<meta charset="UTF-8" />\n'+earlyPaint+'\n'+earlyIdentity+'\n','early document head');
}

function transform(s) {
 if(s.includes(marker))return applyFirstPaint(applySignin(s));
 const start=s.indexOf('<div id="account-modal"');const end=s.indexOf('<script',start);
 if(start<0||end<0)throw Error('Account modal not found');
 let modal=s.slice(start,end);
 const get=(r,l)=>extract(modal,r,l);
 const upgrade=get(/<button id="account-upgrade"[\s\S]*?<\/button>/,'upgrade button');
 const member=get(/<p id="billing-membership"[\s\S]*?<\/p>/,'membership label');
 const portal=get(/<button id="billing-portal"[\s\S]*?<\/button>/,'billing portal');
 const signout=get(/<button id="modal-sign-out"[\s\S]*?<\/button>/,'sign-out button');
 const settings=get(/<section id="learning-intelligence-settings"[\s\S]*?<\/section>/,'learning preferences');
 const links=get(/<nav id="workspace-account-links"[\s\S]*?<\/nav>/,'account resources');
 for(const item of [upgrade,member,portal,signout,settings,links])modal=modal.replace(item,'');
 modal=modal.replace('<div id="account-modal"','<div id="account-modal" role="dialog" aria-modal="true" aria-label="Account"')
  .replace('<div class="bg-card border border-hairline rounded-3xl max-w-lg','<div class="account-settings-shell bg-card border border-hairline rounded-3xl max-w-lg')
  .replace('<div class="flex items-center justify-between border-b border-hairline pb-4">','<div class="account-settings-header flex items-center justify-between border-b border-hairline pb-4">')
  .replace('<div class="flex items-center gap-3">','<div class="account-signin-brand flex items-center gap-3">');
 modal=one(modal,/<button type="button" onclick="closeAccountModal\(\)"[^>]*>[\s\S]*?<\/button>/g,
   `<div class="account-heading account-signed-in-only"><img src="/assets/brand/icon.svg" alt="Ñahtive" width="38" height="38"><h2>Account</h2></div><button type="button" onclick="closeAccountModal()" aria-label="Close account" class="account-close w-9 h-9 rounded-xl bg-subtle hover:bg-zinc-200 text-ink font-bold">✕</button>`,'account close');
 modal=modal.replace('<div class="flex flex-wrap gap-2">','<div class="signin-actions flex flex-wrap gap-2">').replace('<div id="modal-user-box"','<div id="modal-user-box" role="status" aria-live="polite"');
 const row=(title,i,content)=>`<details class="account-row"><summary>${i}<span>${title}</span>${chevron}</summary><div class="account-row-body">${content}</div></details>`;
 const resourceLinks=links.replace('<a href="/privacy">Privacy</a>','').replace('<a href="/terms">Terms</a>','');
 const body=`<div class="account-body account-signed-in-only">
  <div class="account-profile"><div class="account-avatar">${person}</div><h3 id="account-display-name">Your account</h3><p id="account-display-email"></p></div>
  <div class="account-membership-card">${member}<p id="account-membership-detail"></p><details><summary class="account-plan-summary">View membership ${chevron}</summary><div class="account-plan-options"><p id="account-plan-benefits"></p>${upgrade}${portal}</div></details></div>
  <div class="account-rows">
  ${row('Learning preferences',learning,settings.replace(/<div>\s*<div class="text-sm font-extrabold text-ink">Learning intelligence<\/div>[\s\S]*?<\/div>/,''))}
  ${row('Privacy &amp; data',privacy,'<a href="/privacy">Privacy policy</a><a href="/terms">Terms of service</a><a href="mailto:joshk.henry@gmail.com">Privacy questions and requests</a>')}
  ${row('Help &amp; support',help,resourceLinks+'<div class="account-native-help"><a href="https://www.nahtive.com/resources/">Resources</a><a href="https://www.nahtive.com/methodology/">Methodology</a></div>')}
  </div>
  ${signout}
 </div>`;
 modal=modal.replace('<div class="signin-footer',body+'\n      <div class="signin-footer');
 if(!modal.includes('id="account-display-name"')||!modal.includes('account-settings-shell'))throw Error('Could not apply account design');
 s=s.slice(0,start)+modal+s.slice(end);
 const helper=`function renderAccountMembership() {
      const label=document.getElementById('billing-membership'),detail=document.getElementById('account-membership-detail'),benefits=document.getElementById('account-plan-benefits');
      if(!label||!detail||!benefits)return;
      const confirmed=!!state.user&&billingOwner===state.user.id;
      const pro=state.plan==='pro';
      const quotaKnown=!!state.user&&state.dailyQuota?.owner===state.user.id;
      const known=confirmed||quotaKnown;
      label.textContent=!known?'Checking membership…':confirmed&&billingEntitlement?.founder?'Founder Premium':pro?confirmed&&billingEntitlement?.subscription_status==='trialing'?'Premium trial':'Premium membership':'Free membership';
      detail.textContent=!known?'Your current plan will appear here.':pro?'Unlimited new lessons':'3 new lessons daily';
      benefits.textContent=!known?'Membership details are loading.':pro?'Access the full curriculum, conversation practice and personalized learning feedback.':'Explore the A1–C2 curriculum, review past lessons, and save your progress.';
      const upgrade=document.getElementById('account-upgrade');
      if(upgrade)upgrade.hidden=!state.user||!known||pro;
    }
    function renderAccountIdentity(){
      const name=document.getElementById('account-display-name'),email=document.getElementById('account-display-email');
      const user=state.user,metadata=user?.user_metadata||{};
      if(name)name.textContent=user?(metadata.full_name||metadata.name||'Your account'):'Your account';
      if(email)email.textContent=user?.email||'';
      if(!user)document.querySelectorAll('#account-modal .account-body details[open]').forEach(el=>el.open=false);
      renderAccountMembership();
    }
    `;
 s=one(s,/function updateAccountUi\(\)\s*\{/g,helper+'function updateAccountUi() {','account UI');
 s=one(s,/document\.getElementById\("account-modal"\)\?\.classList\.toggle\("account-authenticated",!!state\.user\);/g,'document.getElementById("account-modal")?.classList.toggle("account-authenticated",!!state.user);\n      renderAccountIdentity();','auth state');
 s=one(s,/if \(userBox\) userBox\.textContent = 'Signed in as ' \+ \(state\.user\.email \|\| 'Google account'\) \+ '\. Your lessons and learning results sync to your account\.';/g,"if (userBox) userBox.textContent = '';","profile copy");
 s=one(s,/const accountUpgrade=document\.getElementById\('account-upgrade'\);if\(accountUpgrade\)accountUpgrade\.hidden=!state\.user\|\|isPro;/g,'renderAccountMembership();','plan UI hook');
 s=one(s,/const label=document\.getElementById\('billing-membership'\);if\(label\)label\.textContent=data\?\.founder\?'Founder · Complimentary Premium':data\?\.subscription_status==='active'\?'Premium membership active':'Free membership';/g,'renderAccountMembership();','membership entitlement hook');
 s=s.replace('</head>',style+'\n</head>');
 return applyFirstPaint(applySignin(s));
}
module.exports={transform};
if(require.main===module){
 const file=process.argv[2]||path.join(process.cwd(),'www','index.html');
 const original=fs.readFileSync(file,'utf8');
 if(!fs.existsSync(path.join(path.dirname(file),'assets','brand','icon.svg')))throw Error('Install the approved Ñahtive brand assets first. No changes saved.');
 const next=transform(original);
 if(original===next){console.log('Account and sign-in design plus font-loading improvements already installed.');process.exit(0);}
 const backup=path.join(path.dirname(path.dirname(path.resolve(file))),'.nahtive-account-settings-backup.html');
 if(!fs.existsSync(backup))fs.writeFileSync(backup,original);
 fs.writeFileSync(file+'.account-tmp',next);fs.renameSync(file+'.account-tmp',file);
 console.log('Account and sign-in design plus font-loading improvements installed. Existing sign-in, lesson, and billing code retained.');
}
