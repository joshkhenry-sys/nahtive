'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const MARK='nahtive-speaking-allowance-v1';
const CSS=`<style id="${MARK}">
#nahtive-premium-dialog{box-sizing:border-box;max-width:min(440px,calc(100% - 28px));width:440px;max-height:calc(100dvh - 36px);overflow:auto;padding:0;border:0;border-radius:20px;background:#F8F7F3;color:#0B1D36;font-family:Inter,system-ui,sans-serif;box-shadow:0 16px 65px #0b1d3633}
#nahtive-premium-dialog::backdrop{background:#0B1D3699}
#nahtive-premium-dialog .premium-sheet{position:relative;display:grid;gap:18px;padding:28px 24px 22px}
#nahtive-premium-dialog .premium-sheet>*{margin:0}
#nahtive-premium-dialog .premium-close{position:absolute;right:12px;top:12px;min-width:44px;min-height:44px;font-size:25px;background:none;border:0;color:#0B1D36}
#nahtive-premium-dialog .premium-sheet h2{font-size:29px;line-height:1.16;font-weight:700;letter-spacing:-.55px;color:#0B1D36;padding-right:30px}
#nahtive-premium-dialog .premium-sheet p{font-size:15px;line-height:1.5;color:#475569}
#nahtive-premium-dialog .premium-mark{display:inline-flex;align-items:center;gap:8px;align-self:start;font-weight:600;font-size:15px;color:#795800}
#nahtive-premium-dialog .premium-offer{background:#0B1D36;border-radius:14px;padding:19px;display:grid;gap:13px;color:#fff}
#nahtive-premium-dialog .premium-offer strong{font-size:22px;color:white;font-weight:700}
#nahtive-premium-dialog .premium-offer ul{display:grid;gap:9px;list-style:none;padding:0;margin:0;font-size:14px;line-height:1.4;color:#E5ECF7}
#nahtive-premium-dialog .premium-offer li{display:flex;gap:9px;align-items:flex-start}
#nahtive-premium-dialog .premium-offer li::before{content:"✓";color:#F5B800;font-weight:700}
#nahtive-premium-dialog .premium-actions{display:grid;gap:7px}
#nahtive-premium-dialog button:not(.premium-close),#view-lesson .allowance-speaking-secondary{min-height:44px;border-radius:10px;padding:12px 15px;font:600 15px/1.35 Inter,system-ui,sans-serif}
#nahtive-premium-dialog .premium-purchase{background:#F5B800;color:#0B1D36;border:0}
#nahtive-premium-dialog .premium-dismiss{color:#0B1D36;background:transparent;border:0}
#nahtive-premium-dialog [hidden]{display:none!important}
#nahtive-premium-dialog .premium-purchase:disabled{opacity:.6}
#nahtive-premium-dialog #premium-purchase-note,#nahtive-premium-dialog #premium-purchase-status{font-size:12.5px;text-align:center;color:#475569}
#view-lesson #lesson-stage-card .allowance-speaking{max-width:640px;margin:0 auto!important;display:grid;gap:16px;padding:4px 0!important}
#view-lesson #lesson-stage-card .allowance-speaking>*{margin:0!important}
#view-lesson .allowance-speaking h2{font-size:clamp(24px,6vw,32px);line-height:1.18;color:#0B1D36;font-weight:700}
#view-lesson .allowance-speaking p{font-size:16px;line-height:1.5;color:#475569}
#view-lesson .allowance-speaking .allowance-speaking-saved{padding:15px 16px;background:#FFF3CC;border-radius:12px;color:#634800;font-weight:600;font-size:14px;line-height:1.5}
#view-lesson .allowance-speaking-secondary{background:none;color:#0B1D36;border:1px solid #CBD5E1;width:100%;text-align:center}
@media(max-width:370px){#nahtive-premium-dialog .premium-sheet{padding:24px 18px 16px;gap:13px}}
</style>`;
const DIALOG=`<dialog id="nahtive-premium-dialog" aria-labelledby="premium-offer-heading"><section class="premium-sheet">
<button type="button" class="premium-close" aria-label="Close Premium" onclick="closePremiumOffer()">×</button>
<div class="premium-mark" aria-hidden="true">✧ Ñahtive Premium</div>
<h2 id="premium-offer-heading">Keep learning.</h2>
<p id="premium-offer-context"></p>
<div class="premium-offer"><strong id="premium-offer-price">Premium membership</strong><ul><li>Unlimited new lessons</li><li>Higher daily speaking and conversation allowances</li><li>Personalized learning and detailed feedback</li></ul></div>
<div class="premium-actions"><button type="button" class="premium-purchase" id="premium-offer-purchase" onclick="purchasePremiumOffer()" hidden>Continue to checkout</button><p id="premium-purchase-note"></p><p id="premium-purchase-status" role="status" hidden></p><button type="button" class="premium-dismiss" id="premium-offer-dismiss" onclick="closePremiumOffer()">Not now</button></div>
</section></dialog>`;
const RUNTIME=String.raw`
    // Only the server can deny or grant paid usage; no client-side bypass.
    function speakingAllowanceError(error){
      return error?.code==='ai_daily_limit'||/^Today.s allowance for (live conversations|conversation assessments) has been reached\./i.test(String(error?.message||''));
    }
    async function readConversationError(error,fallback){
      let detail=null;
      try{detail=await error?.context?.json();}catch{}
      const e=new Error(detail?.error||error?.message||fallback);
      e.code=detail?.code||'';e.quota=detail?.quota||null;return e;
    }
    function speakingDraftKey(id){return learnerStorageKey('nahtive-speaking-pending:'+id);}
    function currentSpeakingLimit(){
      const x=state.speakingAllowanceLimit;
      return x&&state.activeLesson&&x.owner===state.user?.id&&x.lessonId===state.activeLesson.id?x:null;
    }
    function saveSpeakingDraft(){
      if(!state.user||!state.activeLesson||state.step!==5)return false;
      try{
        saveActiveSession();
        const raw=sessionStorage.getItem(learnerStorageKey(KEYS.ACTIVE_SESSION));
        const snapshot=JSON.parse(raw||'null');
        if(!snapshot||snapshot.lessonId!==state.activeLesson.id||snapshot.step!==5)return false;
        localStorage.setItem(speakingDraftKey(snapshot.lessonId),JSON.stringify(snapshot));return true;
      }catch{return false;}
    }
    function pendingSpeakingDraft(id){
      if(!state.user)return null;
      try{
        const draft=JSON.parse(localStorage.getItem(speakingDraftKey(id))||'null');
        return draft?.lessonId===id&&draft.step===5?draft:null;
      }catch{return null;}
    }
    function forgetSpeakingDraft(id){try{localStorage.removeItem(speakingDraftKey(id));}catch{}}
    function finishSpeakingLater(){
      if(!saveSpeakingDraft()){
        const dock=document.getElementById('lesson-dock-status');
        if(dock)dock.textContent='Progress could not be saved on this device. Keep this lesson open or try again.';
        return;
      }
      state.speakingAllowanceLimit=null;closePremiumOffer();exitLessonToHome();
    }
    function retryLimitedSpeaking(){
      if(lessonConversationBusy||!state.activeLesson||liveVoiceSession)return;
      state.speakingAllowanceLimit=null;
      renderLessonStep();
      if(state.step5RetrySession)void endLiveConversation();else void startLiveConversation('lesson');
    }
    function renderSpeakingAllowanceStep(stage,primary,dock,replay){
      const limit=currentSpeakingLimit();
      if(!limit||state.step5Passed)return false;
      if(limit.day&&limit.day!==new Date().toISOString().slice(0,10)){state.speakingAllowanceLimit=null;if(!state.step5RetrySession)state.step5FeedbackHtml='';saveSpeakingDraft();return false;}
      const saved=saveSpeakingDraft();
      const grade=limit.service==='assessment',premium=limit.premium;
      stage.innerHTML='<section class="allowance-speaking" aria-label="Speaking allowance reached"><h2>'+ (grade?'Conversation recorded.':'Daily speaking limit reached.')+'</h2><p>'+ (grade?'Your response is ready for assessment, but your daily assessment allowance has been used.':'Your daily live conversation allowance has been used. You can finish this speaking step when it resets.')+'</p><div class="allowance-speaking-saved">'+(saved?'✓ Your earlier lesson activities are saved on this device. Speaking is not yet assessed.':'Keep this lesson open to preserve your progress.')+'</div><button type="button" class="allowance-speaking-secondary" onclick="retryLimitedSpeaking()">'+(grade?'Retry assessment':'Try conversation again')+'</button>'+(saved&&!premium?'<button type="button" class="allowance-speaking-secondary" onclick="finishSpeakingLater()">Save &amp; finish later</button>':'')+'</section>';
      if(replay)replay.classList.add('hidden');
      dock.textContent='Daily allowances reset at midnight UTC.';
      primary.disabled=false;
      primary.textContent=premium?'Save & finish later':'Explore Premium';
      primary.onclick=premium?finishSpeakingLater:()=>openPremiumOffer(grade?'assessment':'speaking');
      return true;
    }
    function recordSpeakingAllowance(error,service,practiceMode,owner,lessonId){
      if(!speakingAllowanceError(error)||!owner||state.user?.id!==owner)return false;
      const premium=typeof error.quota?.is_premium==='boolean'?error.quota.is_premium:state.plan==='pro';
      if(!practiceMode&&state.activeLesson?.id===lessonId&&state.step===5){
        state.speakingAllowanceLimit={owner,lessonId,service,premium,day:new Date().toISOString().slice(0,10)};
        saveSpeakingDraft();
      }
      if(!premium)openPremiumOffer(service==='assessment'?'assessment':'speaking');
      return true;
    }
    function premiumNative(){return document.documentElement.classList.contains('nahtive-native');}
    function premiumPreviewPlugin(){
      if(!premiumNative()||window.Capacitor?.getPlatform?.()!=='android')return null;
      return window.Capacitor?.Plugins?.NahtivePreviewCheckout||null;
    }
    let premiumOfferVersion=0,premiumOfferBusy=false;
    async function openPremiumOffer(reason='header'){
      if(!state.user)return;
      if(reason==='header'&&state.plan==='pro'){if(typeof openNativePremiumMembership==='function')openNativePremiumMembership();else openAccountModal();return;}
      const dialog=document.getElementById('nahtive-premium-dialog');
      if(!dialog)return;
      const version=++premiumOfferVersion;
      const title=document.getElementById('premium-offer-heading'),copy=document.getElementById('premium-offer-context'),price=document.getElementById('premium-offer-price'),button=document.getElementById('premium-offer-purchase'),note=document.getElementById('premium-purchase-note'),status=document.getElementById('premium-purchase-status');
      title.textContent=reason==='speaking'?'Keep the conversation going.':reason==='assessment'?'Keep building your skills.':reason==='lessons'?'Keep learning today.':'Build your Spanish with Premium.';
      copy.textContent=reason==='speaking'?'Your daily live conversation allowance is used. Premium includes a higher allowance, and you can return when the free allowance resets.':reason==='assessment'?'Your daily conversation assessment allowance is used. Premium includes more assessments.':reason==='lessons'?'You have used your three new free lessons today. Premium removes the new lesson limit.':'More freedom to learn and practice at your own pace.';
      status.hidden=true;status.textContent='';button.hidden=true;button.disabled=false;
      price.textContent='Premium membership';note.textContent='';
      if(!dialog.open)dialog.showModal();
      if(!premiumNative()){
        price.textContent='$19.99 / month';button.textContent='Upgrade to Premium';button.hidden=false;note.textContent='Secure checkout · Cancel anytime.';return;
      }
      const plugin=premiumPreviewPlugin();
      if(plugin){
        try{
          const result=await plugin.isAvailable();
          if(version!==premiumOfferVersion||!dialog.open)return;
          if(result?.available){
            price.textContent='$19.99 / month';button.hidden=false;button.textContent='Continue to secure checkout';note.textContent='Private Android preview · Live Stripe checkout. Completing payment starts a paid subscription.';return;
          }
        }catch{}
      }
      if(version!==premiumOfferVersion||!dialog.open)return;
      note.textContent='In-app subscriptions are not enabled in this build. Existing Premium memberships are recognized.';
    }
    function closePremiumOffer(){
      premiumOfferVersion++;
      const dialog=document.getElementById('nahtive-premium-dialog');
      if(dialog?.open)dialog.close();
    }
    async function purchasePremiumOffer(){
      if(premiumOfferBusy||!state.user||!sbClient)return;
      if(!premiumNative()){closePremiumOffer();return requestBilling('checkout');}
      const plugin=premiumPreviewPlugin(),owner=state.user.id;
      if(!plugin)return;
      const button=document.getElementById('premium-offer-purchase'),status=document.getElementById('premium-purchase-status');
      premiumOfferBusy=true;button.disabled=true;status.hidden=false;status.textContent='Preparing secure checkout…';
      try{
        const allowed=await plugin.isAvailable();
        if(!allowed?.available||state.user?.id!==owner)throw Error('Checkout is only available in the private Android preview.');
        await refreshBillingEntitlement();
        if(state.user?.id!==owner)throw Error('Your account changed. Try again.');
        if(state.plan==='pro'){closePremiumOffer();return;}
        const {data,error}=await sbClient.functions.invoke('billing-checkout',{body:{action:'checkout'}});
        if(error)throw await readConversationError(error,'Checkout could not start.');
        if(data?.founder){await refreshBillingEntitlement();closePremiumOffer();return;}
        if(state.user?.id!==owner)throw Error('Your account changed. Try again.');
        const url=new URL(data?.url||'');
        if(url.protocol!=='https:'||url.hostname!=='checkout.stripe.com'||url.username||url.password||url.port)throw Error('Invalid checkout link.');
        await plugin.open({url:url.href});
        closePremiumOffer();
      }catch(error){status.textContent=error?.message||'Could not open checkout. Please try again.';}
      finally{premiumOfferBusy=false;button.disabled=false;}
    }
    // Webhook-verified entitlements are refreshed on returning from the browser.
    async function refreshPremiumOnReturn(){
      if(!premiumNative()||!state.user||document.hidden)return;
      const owner=state.user.id;
      try{await refreshBillingEntitlement();}catch{return;}
      const limit=currentSpeakingLimit();
      if(state.user?.id===owner&&state.plan==='pro'&&limit&&!limit.premium&&!lessonConversationBusy){
        state.speakingAllowanceLimit=null;
        saveSpeakingDraft();
        if(!document.getElementById('view-lesson')?.classList.contains('hidden'))renderLessonStep();
      }
    }
    window.addEventListener('focus',refreshPremiumOnReturn);
    document.addEventListener('visibilitychange',refreshPremiumOnReturn);
`;
function one(s,from,to,label){
  const n=s.split(from).length-1;
  if(n!==1)throw Error('Expected one '+label+'; found '+n+'. Nothing changed.');
  return s.replace(from,()=>to);
}
function refinePremiumGold(source){
 if(source.includes('nahtive-premium-gold-v2'))return source;
 let s=one(source,"#nahtive-premium-dialog .premium-purchase{background:#F5B800;color:#0B1D36;border:0}","/* nahtive-premium-gold-v2: matches the website's premium finish */\n#nahtive-premium-dialog .premium-purchase{position:relative;overflow:hidden;isolation:isolate;background:linear-gradient(115deg,#e8a600 0%,#ffcf40 48%,#f5b800 80%)!important;color:#0B1D36!important;border:1px solid #dca100!important;box-shadow:0 2px 0 #c58b00,0 4px 12px #a875001f}\n#nahtive-premium-dialog[open] .premium-purchase:not(:disabled):not([hidden])::before{content:\"\";position:absolute;inset:0;pointer-events:none;background:linear-gradient(110deg,transparent 30%,#ffffff60 49%,transparent 68%);transform:translateX(-110%);animation:nahtive-premium-gold-sheen 1.5s ease-in-out .25s 1 both}\n@keyframes nahtive-premium-gold-sheen{0%{transform:translateX(-110%)}100%{transform:translateX(110%)}}\n#nahtive-premium-dialog .premium-purchase:focus-visible{outline:3px solid #0B1D36;outline-offset:3px}\n#nahtive-premium-dialog .premium-purchase:active:not(:disabled){box-shadow:0 1px 0 #c58b00}\n@media(prefers-reduced-motion:reduce){#nahtive-premium-dialog[open] .premium-purchase::before{animation:none!important;display:none}}",'Premium purchase color');
 s=one(s,"'Build your Spanish with Premium.'","'Unlock your full potential.'",'Premium headline');
 s=one(s,"button.textContent='Continue to secure checkout'","button.textContent='Upgrade to Premium'",'Premium preview CTA');
 s=one(s,"note.textContent='Secure checkout · Cancel anytime.'","note.textContent='Cancel anytime.'",'Premium subscription detail');
 return s;
}
function refineLaunchOffer(source){
 const marker='nahtive-launch-premium-v3';
 if(source.includes(marker))return source;
 const benefits=(items)=>items.map(x=>'<li><span aria-hidden="true">✓</span><span>'+x+'</span></li>').join('');
 const free=['3 new lessons daily across A1–C2','One live speaking start per unfinished lesson (up to 3 daily)','1 extra live conversation or retry daily','9 pronunciation checks daily','18 writing and 12 conversation assessments daily','Saved progress and review of saved materials'];
 const pro=['Unlimited new lessons across A1–C2','40 live conversation starts daily · up to 10 minutes each','120 pronunciation checks daily','150 writing assessments daily','80 conversation assessments daily','60 personalized analyses daily'];
 const home='<section id="membership-plans" class="membership-editorial membership-launch-v3"><div class="membership-intro"><h2>Unlock your full potential.</h2><p>Build confidence with real conversations, structured training and feedback that takes you further.</p></div><div class="membership-grid"><div id="tier-card-free"><div><h3>Ñahtive Free</h3><p class="membership-price">$0 <small>/ month</small></p><p class="membership-description">Start building your Spanish habit.</p><ul class="membership-benefits">'+benefits(free)+'</ul></div><div><button type="button" onclick="startFocusedLesson()" id="btn-activate-free">Start learning free</button><p class="membership-footnote">No payment required.</p></div></div><div id="tier-card-pro"><div><h3>✧ Ñahtive Premium</h3><p class="membership-price">$19.99 <small>/ month</small></p><p class="membership-description">Everything in Free, with more room to practice and progress.</p><ul class="membership-benefits">'+benefits(pro)+'</ul></div><div><button type="button" onclick="requestBilling(\'checkout\')" id="btn-activate-pro">Upgrade to Premium</button><p class="membership-footnote">Cancel anytime.</p></div></div></div></section>';
 const css=`<style id="${marker}">
 #nahtive-premium-dialog .premium-sheet{gap:13px;padding:24px 23px 17px}
 #nahtive-premium-dialog .premium-sheet h2{font-size:clamp(25px,6vw,32px);padding-right:18px;line-height:1.13}
 #nahtive-premium-dialog .premium-offer{gap:9px;padding:18px}
 #nahtive-premium-dialog .premium-offer ul{gap:8px;font-size:14px}
 #nahtive-premium-dialog .premium-offer li{line-height:1.32}
 #nahtive-premium-dialog .premium-includes{font-size:12.5px;color:#D1DDEB}
 #nahtive-premium-dialog .premium-offer li b{font-weight:650;color:#fff}
 #nahtive-premium-dialog .premium-offer li small{display:block;color:#D1DDEB;font-size:12px;margin-top:2px}
 #nahtive-premium-dialog .premium-sheet #premium-offer-context{line-height:1.4}
 #view-home #membership-plans.membership-launch-v3.membership-editorial{background:#fff!important;width:100%!important;max-width:1160px!important;margin:0 auto!important;padding:clamp(36px,5vw,68px) clamp(20px,4vw,52px)!important}
 #view-home #membership-plans.membership-launch-v3 .membership-intro{max-width:690px;margin:0 0 28px!important;text-align:left!important}
 #view-home #membership-plans.membership-launch-v3 .membership-intro h2{font-family:Nunito,Inter,sans-serif!important;font-weight:800!important;letter-spacing:-.04em;color:#0B1D36!important;line-height:1.12}
 #view-home #membership-plans.membership-launch-v3 .membership-intro p{font-size:17px!important;color:#475569!important;line-height:1.5}
 #view-home #membership-plans.membership-launch-v3 .membership-grid{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:18px!important;align-items:stretch}
 #view-home #membership-plans.membership-launch-v3 :is(#tier-card-free,#tier-card-pro){display:flex!important;flex-direction:column;justify-content:space-between;gap:24px;padding:clamp(23px,3.2vw,38px)!important;border-radius:16px!important;min-width:0;transform:none!important;box-shadow:none!important}
 #view-home #membership-plans.membership-launch-v3 #tier-card-free{background:#F5F3EE!important;border:1px solid #E2DDD4!important}
 #view-home #membership-plans.membership-launch-v3 #tier-card-pro{background:linear-gradient(145deg,#172F50,#0B1D36 60%)!important;border:1px solid #233E5C!important}
 #view-home #membership-plans.membership-launch-v3 #tier-card-pro :is(h3,p,small,li,span){color:#fff!important}
 #view-home #membership-plans.membership-launch-v3 #tier-card-pro h3{color:#F5C549!important}
 #view-home #membership-plans.membership-launch-v3 #tier-card-pro .membership-description,#view-home #membership-plans.membership-launch-v3 #tier-card-pro .membership-footnote{color:#D1DDEB!important}
 #view-home #membership-plans.membership-launch-v3 #tier-card-pro li span:first-child{color:#F5C549!important}
 #view-home #membership-plans.membership-launch-v3 .membership-price{font-size:clamp(37px,4.7vw,52px)!important;line-height:1.12!important;margin:12px 0!important}
 #view-home #membership-plans.membership-launch-v3 .membership-description{min-height:48px;margin:8px 0 16px!important;font-size:15px!important}
 #view-home #membership-plans.membership-launch-v3 .membership-benefits{display:grid;gap:12px!important;margin:0!important;padding:20px 0 0!important}
 #view-home #membership-plans.membership-launch-v3 .membership-benefits li{font-size:15px!important;line-height:1.45;align-items:flex-start}
 #view-home #membership-plans.membership-launch-v3 .membership-benefits li span:last-child{flex:1;min-width:0;flex-shrink:1}
 #view-home #membership-plans.membership-launch-v3 #btn-activate-pro:not(:disabled),#header-upgrade:not(:disabled),#account-upgrade:not(:disabled){position:relative;overflow:hidden;isolation:isolate;background:linear-gradient(110deg,#E9A800,#FFD45A 48%,#F5B800 84%)!important;color:#0B1D36!important;border:1px solid #DDA100!important}
 #view-home #membership-plans.membership-launch-v3 #btn-activate-pro:not(:disabled)::before,#header-upgrade:not(:disabled)::before,#account-upgrade:not(:disabled)::before{content:"";position:absolute;inset:0;pointer-events:none;background:linear-gradient(110deg,transparent 35%,#ffffff6b 50%,transparent 65%);transform:translateX(-110%)}
 #view-home #membership-plans.membership-launch-v3 #btn-activate-pro:hover::before,#header-upgrade:hover::before,#account-upgrade:hover::before{animation:nahtive-premium-gold-sheen 1.25s ease-in-out 1}
 #view-home #membership-plans.membership-launch-v3 #btn-activate-free{background:transparent!important;border:1px solid #0B1D36!important;color:#0B1D36!important}
 #view-home #membership-plans.membership-launch-v3 button{border-radius:10px!important;font-weight:650!important}
 #view-home #membership-plans.membership-launch-v3 .membership-footnote{font-size:12.5px!important;margin:9px 0 0!important;text-align:center}
 @media(max-width:700px){#view-home #membership-plans.membership-launch-v3 .membership-grid{grid-template-columns:minmax(0,1fr)!important}#view-home #membership-plans.membership-launch-v3 .membership-description{min-height:0}}
 @media(prefers-reduced-motion:reduce){#view-home #membership-plans.membership-launch-v3 #btn-activate-pro::before,#header-upgrade::before,#account-upgrade::before{animation:none!important;display:none}}
 </style>`;
 let s=one(source,'</head>',css+'\n</head>','launch offer style');
 const homeAnchor=s.match(/<section\b[^>]*\bid="membership-plans"[^>]*>[\s\S]*?<\/section>/);
 if(!homeAnchor)throw Error('Missing membership plans');
 // Preserve the original Free action if a given native bundle does not contain the learning entry point.
 s=one(s,homeAnchor[0],s.includes('function startFocusedLesson(')?home:home.replace('startFocusedLesson()',"activatePlan('free')"),'homepage offer');
 s=one(s,'<ul><li>Unlimited new lessons</li><li>Higher daily speaking and conversation allowances</li><li>Personalized learning and detailed feedback</li></ul>','<span class="premium-includes">Everything in Free, plus:</span><ul><li><span><b>Unlimited new lessons</b></span></li><li><span><b>40 live conversations daily</b><small>Up to 10 minutes per session</small></span></li><li><span><b>120 pronunciation checks daily</b></span></li><li><span><b>150 writing assessments daily</b></span></li><li><span><b>80 conversation assessments daily</b></span></li><li><span><b>60 personalized analyses daily</b></span></li></ul>','modal benefits');
 s=one(s,"'More freedom to learn and practice at your own pace.'","'Train more often. Speak longer. Get feedback that helps you improve.'",'modal description');
 s=one(s,"'Your daily live conversation allowance is used. Premium includes a higher allowance, and you can return when the free allowance resets.'","'Your available speaking allowance is used. Upgrade for more practice, or return after the daily reset.'",'speaking limit message');
 s=one(s,"function openTrainingUpgrade(){if(!state.user||state.plan!=='free')return;if(premiumNative()){void openPremiumOffer('lessons');return;}const d=document.getElementById('training-upgrade');if(!d.open)d.showModal();}","function openTrainingUpgrade(){if(!state.user||state.plan!=='free')return;void openPremiumOffer('lessons');}",'shared lesson paywall');
 s=one(s,"mode: assessmentMode?'lesson':practiceMode ? 'practice' : 'lesson', level, sdp:","mode: assessmentMode?'assessment':practiceMode ? 'practice' : 'lesson', lessonId: !practiceMode && !assessmentMode ? lesson?.id || null : null, level, sdp:",'lesson identity');
 s=one(s," : 'Unlock Premium'; btnPro.setAttribute"," : 'Upgrade to Premium'; btnPro.setAttribute",'homepage active label');
 s=one(s,"btnFree.textContent = isPro ? 'Free plan' : 'Current plan';","btnFree.textContent = !state.user ? 'Start learning free' : isPro ? 'Free plan' : 'Current plan';",'homepage free label');
 for(const id of ['header-upgrade','account-upgrade','workspace-upgrade']){
   const re=new RegExp('<button\\b[^>]*\\bid="'+id+'"[^>]*>','g');
   s=s.replace(re,tag=>tag.replace("requestBilling('checkout')","openPremiumOffer('header')"));
 }
 s=s.replace('<strong>Free · Current plan</strong><span>3 new lessons daily.</span>','<strong>Free · Current plan</strong><span>3 new lessons daily · 9 pronunciation checks · 1 extra conversation or retry.</span>');
 s=s.replace('<strong>Premium</strong><span>Unlimited new lessons and expanded learning access.</span>','<strong>Premium</strong><span>Unlimited new lessons · 40 live conversations and 120 pronunciation checks daily.</span>');
 return s;
}

function transform(source){
 if(source.includes(MARK))return refineLaunchOffer(refinePremiumGold(source));
 if(!source.includes('function renderGuidedSpeakingPractice(')||!source.includes('function restoreActiveSessionIfAny()'))throw Error('The focused speaking and lesson updates are required. Nothing changed.');
 let s=one(source,'</head>',CSS+'\n</head>','head');
 s=one(s,'<dialog id="training-upgrade"',DIALOG+'\n<dialog id="training-upgrade"','upgrade dialog');
 s=one(s,'let lessonConversationBusy = false;',RUNTIME+'\n    let lessonConversationBusy = false;','runtime anchor');
 s=one(s,"const startId = assessmentMode ? 'assessment-live-start'", "const allowanceOwner=state.user.id,allowanceLessonId=lesson?.id;\n      const startId = assessmentMode ? 'assessment-live-start'",'live owner guard');
 // Preserve the structured quota error from both server endpoints.
 const liveError="let message = result.error.message || 'Could not create a live session.';\n          try { message = (await result.error.context?.json())?.error || message; } catch (_e) {}\n          throw new Error(message);";
 s=one(s,liveError,"throw await readConversationError(result.error,'Could not create a live session.');",'live quota error');
 const gradeError="let message = result.error.message || 'Conversation assessment failed.';\n            try { message = (await result.error.context?.json())?.error || message; } catch (_e) {}\n            throw new Error(message);";
 s=one(s,gradeError,"throw await readConversationError(result.error,'Conversation assessment failed.');",'grade quota error');
 s=one(s,"if (!practiceMode) { lessonConversationBusy = false; if (primary) { primary.disabled = false; primary.textContent = liveVoiceSession ? 'Finish & grade' : 'Start conversation'; } }","if (!practiceMode) { lessonConversationBusy = false; if(currentSpeakingLimit()){renderLessonStep();}else if (primary) { primary.disabled = false; primary.textContent = liveVoiceSession ? 'Finish & grade' : 'Start conversation'; } }",'live finally');
 s=one(s,"if (start) { start.disabled = false; start.textContent = practiceMode ? 'Start talking' : 'Start live conversation'; } if (end) end.disabled = true;","if (start) { start.disabled = false; start.textContent = practiceMode ? 'Start talking' : 'Start live conversation'; } if (end) end.disabled = true;\n        recordSpeakingAllowance(error,'live',practiceMode,allowanceOwner,allowanceLessonId);",'live denial');
 s=one(s,"const assessmentMode=session.mode==='assessment';","const assessmentMode=session.mode==='assessment';\n      const allowanceOwner=state.user?.id,allowanceLessonId=state.activeLesson?.id;",'grade owner guard');
 // Set the retry record before saving a grading denial.
 const gradeCatch="if (practiceMode) { if (status) status.textContent = message; }\n          else { state.step5Passed = false; state.step5RetrySession = { mode: 'lesson', level, situation: scenario, ready: false };";
 s=one(s,gradeCatch,"if (practiceMode) { if (status) status.textContent = message; recordSpeakingAllowance(error,'assessment',true,allowanceOwner,allowanceLessonId); }\n          else { state.step5Passed = false; state.step5RetrySession = { mode: 'lesson', level, situation: scenario, ready: false }; recordSpeakingAllowance(error,'assessment',false,allowanceOwner,allowanceLessonId);",'grade denial');
 // Render only the contextual allowance screen, not the normal connection error.
 s=one(s,"if(renderFocusedSpeakingResult(stageCard,primaryBtn,dockStatus,replayBtn))return;","if(renderSpeakingAllowanceStep(stageCard,primaryBtn,dockStatus,replayBtn))return;\n        if(renderFocusedSpeakingResult(stageCard,primaryBtn,dockStatus,replayBtn))return;",'step five allowance screen');
 if(s.includes("if(root.classList.contains('speaking-result')||root.classList.contains('speaking-practice-v2'))return;"))s=one(s,"if(root.classList.contains('speaking-result')||root.classList.contains('speaking-practice-v2'))return;","if(root.classList.contains('speaking-result')||root.classList.contains('speaking-practice-v2')||root.classList.contains('allowance-speaking'))return;",'native layout isolation');
 // Snapshot the normal saved fields and the minimal retry descriptor, not media streams.
 s=one(s,"step5Passed: state.step5Passed,","step5Passed: state.step5Passed,\n          speakingAllowanceLimit:currentSpeakingLimit(),step5RetrySession:state.step5RetrySession?{mode:'lesson',level:state.step5RetrySession.level,situation:state.step5RetrySession.situation,ready:false}:null,",'draft fields');
 s=one(s,"function restoreActiveSessionIfAny() {","function restoreActiveSessionIfAny(activeOverride) {",'restore signature');
 s=one(s,"state.activeLesson = found;\n        state.step = raw.step", "state.activeLesson = activeOverride?.id===found.id?activeOverride:found;\n        state.speakingAllowanceLimit=raw.speakingAllowanceLimit?.owner===state.user?.id&&raw.speakingAllowanceLimit?.lessonId===found.id?raw.speakingAllowanceLimit:null;\n        state.step = raw.step",'restore active lesson');
 s=one(s,"state.step5FeedbackHtml = raw.step5FeedbackHtml || '';","state.step5FeedbackHtml = raw.step5FeedbackHtml || '';\n        state.step5RetrySession=raw.step5RetrySession?.mode==='lesson'&&state.liveConversation.some(t=>t.speaker==='You'&&t.source==='microphone')?{mode:'lesson',level:raw.step5RetrySession.level,situation:raw.step5RetrySession.situation,ready:false}:null;",'restore assessment retry');
 s=one(s,"state._step1Opts = shuffleArray(activeBlind.options);","state.speakingAllowanceLimit=null;\n      const pending=pendingSpeakingDraft(found.id);\n      if(pending){try{sessionStorage.setItem(learnerStorageKey(KEYS.ACTIVE_SESSION),JSON.stringify(pending));if(restoreActiveSessionIfAny(state.activeLesson))return;}catch{}}\n      state._step1Opts = shuffleArray(activeBlind.options);",'resume saved speaking step');
 s=one(s,"function exitLessonToHome() {","function exitLessonToHome() {\n      if(!liveVoiceSession&&state.activeLesson&&state.step===5&&(currentSpeakingLimit()||pendingSpeakingDraft(state.activeLesson.id)))saveSpeakingDraft();\n      state.speakingAllowanceLimit=null;",'save on back');
 s=one(s,"const score = state.step5ScorePct;\n      const intelligence", "forgetSpeakingDraft(lesson.id);state.speakingAllowanceLimit=null;\n      const score = state.step5ScorePct;\n      const intelligence",'clear completed draft');
 if(s.includes("state.activeLesson=null;state.step5RetrySession=null;"))s=one(s,"state.activeLesson=null;state.step5RetrySession=null;","state.activeLesson=null;state.speakingAllowanceLimit=null;state.step5RetrySession=null;",'clear account state');
 if(s.includes("lesson&&!done.has(lesson.id)?'Ready to continue':"))s=one(s,"lesson&&!done.has(lesson.id)?'Ready to continue':","lesson&&!done.has(lesson.id)?(pendingSpeakingDraft(lesson.id)?'Speaking step pending':'Ready to continue'):",'library draft label');
 // Native quota modal and header directly open the Premium offer.
 s=one(s,"function openTrainingUpgrade(){if(!state.user||state.plan!=='free')return;","function openTrainingUpgrade(){if(!state.user||state.plan!=='free')return;if(premiumNative()){void openPremiumOffer('lessons');return;}",'native lesson allowance offer');
 if(s.includes("onclick=\"openNativePremiumMembership()\""))s=one(s,"onclick=\"openNativePremiumMembership()\"","onclick=\"openPremiumOffer('header')\"",'native Premium header');
 if(s.includes('<p id="native-premium-purchase-note">In-app subscriptions are not available in this build. Existing Premium memberships work here.</p>')){
   s=one(s,'<p id="native-premium-purchase-note">In-app subscriptions are not available in this build. Existing Premium memberships work here.</p>','<button type="button" id="native-premium-purchase-note" onclick="openPremiumOffer(\'header\')">Explore Premium</button>','account Premium action');
 }
 return refineLaunchOffer(refinePremiumGold(s));
}
function validate(html){
 const scripts=[...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
 let n=0;for(const [,attrs,code] of scripts){if(!/\bsrc=|type=["'](?:module|application\/ld\+json|application\/json)/i.test(attrs)){new vm.Script(code);n++;}}
 if(!n)throw Error('No JavaScript validated.');
}
const JAVA=String.raw`
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.net.Uri;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "NahtivePreviewCheckout")
public class NahtivePreviewCheckoutPlugin extends Plugin {
    // Only locally-installed debuggable builds can open external checkout.
    private boolean privatePreview() {
        if ((getContext().getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) == 0) return false;
        try {
            String installer = getContext().getPackageManager().getInstallerPackageName(getContext().getPackageName());
            return installer == null || installer.equals("com.android.shell");
        } catch (Exception e) { return false; }
    }
    @PluginMethod public void isAvailable(PluginCall call) {
        JSObject value = new JSObject();
        value.put("available", privatePreview());
        call.resolve(value);
    }
    @PluginMethod public void open(PluginCall call) {
        if (!privatePreview()) { call.reject("Private preview only"); return; }
        String supplied = call.getString("url");
        if (supplied == null) { call.reject("Missing checkout link"); return; }
        Uri url = Uri.parse(supplied);
        if (!"https".equals(url.getScheme()) || !"checkout.stripe.com".equals(url.getHost()) || url.getUserInfo() != null || url.getPort() != -1) {
            call.reject("Invalid checkout link"); return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                Intent intent = new Intent(Intent.ACTION_VIEW, url);
                intent.addCategory(Intent.CATEGORY_BROWSABLE);
                getActivity().startActivity(intent);
                call.resolve();
            } catch (Exception e) { call.reject("Could not open secure checkout"); }
        });
    }
}
`;
function androidPreviewFiles(root){
 const javaRoot=path.join(root,'android/app/src/main/java');
 if(!fs.existsSync(javaRoot))throw Error('Android Java sources not found. Update only the UI or install Android first.');
 function find(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?find(path.join(dir,e.name)):e.name==='MainActivity.java'?[path.join(dir,e.name)]:[]);}
 const matches=find(javaRoot);if(matches.length!==1)throw Error('Expected exactly one MainActivity.java; no changes made.');
 const activity=matches[0],original=fs.readFileSync(activity,'utf8');
 const pkg=original.match(/^\s*package\s+([\w.]+)\s*;/m)?.[1];
 if(!pkg||!original.includes('extends BridgeActivity'))throw Error('Unknown Android activity structure. No changes made.');
 let updated=original;
 if(!updated.includes('registerPlugin(NahtivePreviewCheckoutPlugin.class)')){
   if(updated.includes('super.onCreate(savedInstanceState);')){
     updated=one(updated,'super.onCreate(savedInstanceState);','registerPlugin(NahtivePreviewCheckoutPlugin.class);\n        super.onCreate(savedInstanceState);','Android onCreate');
   }else if(/\bclass\s+MainActivity\s+extends\s+BridgeActivity\s*\{/.test(updated)&&!updated.includes('onCreate(')){
     updated=updated.replace(/\bclass\s+MainActivity\s+extends\s+BridgeActivity\s*\{/,m=>m+'\n    @Override public void onCreate(android.os.Bundle savedInstanceState) {\n        registerPlugin(NahtivePreviewCheckoutPlugin.class);\n        super.onCreate(savedInstanceState);\n    }\n');
   }else throw Error('Unknown Android onCreate structure. No changes made.');
 }
 const plugin=path.join(path.dirname(activity),'NahtivePreviewCheckoutPlugin.java');
 const code='package '+pkg+';\n'+JAVA;
 if(fs.existsSync(plugin)&&fs.readFileSync(plugin,'utf8')!==code)throw Error('Different preview checkout plugin already exists; no files changed.');
 return [[activity,updated],[plugin,code]];
}
function install(root,preview){
 const file=path.join(root,'www/index.html');
 if(!fs.existsSync(file))throw Error('Run from the existing Ñahtive project containing www/index.html.');
 const src=fs.readFileSync(file,'utf8'),out=transform(src);
 validate(out);
 const changes=[[file,out],...(preview?androidPreviewFiles(root):[])];
 const backup=path.join(root,'.nahtive-speaking-allowance-backup');
 fs.mkdirSync(backup,{recursive:true});
 for(const [target,value] of changes){if(fs.existsSync(target)&&fs.readFileSync(target,'utf8')===value)continue;
   if(fs.existsSync(target)){const dest=path.join(backup,path.relative(root,target));fs.mkdirSync(path.dirname(dest),{recursive:true});if(!fs.existsSync(dest))fs.copyFileSync(target,dest);}
   fs.writeFileSync(target+'.tmp',value);fs.renameSync(target+'.tmp',target);
 }
 console.log('Speaking allowance and Premium screen installed. Earlier lesson work is saved on this device when a speaking limit is reached.');
 if(preview)console.log('Private local Android debug checkout bridge installed. Release or Play-installed builds cannot use this bridge.');
 console.log('Run npx cap copy and rebuild. Backups: '+backup);
}
if(require.main===module)install(process.cwd(),process.argv.includes('--android-preview-checkout'));
module.exports={transform,validate,RUNTIME,androidPreviewFiles};
