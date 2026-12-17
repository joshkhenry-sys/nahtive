'use strict';
// Dedicated speaking trainer and explicit A1 guided-construction cue.
// The existing recording, Azure assessment, and lesson advancement stay in place.
const fs=require('node:fs');
const path=require('node:path');
const marker='id="nahtive-pronunciation-trainer-v1"';
const css=`<style id="nahtive-pronunciation-trainer-v1">
html.nahtive-native #view-lesson .lesson-progress-track{display:block!important;height:5px!important;width:100%!important;margin-top:5px!important;background:#e0e4e9!important;}
html.nahtive-native #view-lesson:not(.hidden)>main #lesson-stage-card:has(.native-speech-trainer){display:flex!important;flex:1 0 auto!important;flex-direction:column!important;margin:0!important;min-height:0!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-trainer{display:flex;flex:1 0 auto;flex-direction:column;gap:12px;min-width:0;width:100%;max-width:460px;margin:0 auto;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-trainer :is(#studio-speak,#studio-type){flex:1 0 auto;display:flex!important;flex-direction:column!important;align-items:stretch!important;gap:10px!important;min-width:0;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-trainer :is(#studio-speak,#studio-type).hidden{display:none!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-task{display:flex;flex:1 0 auto;flex-direction:column;align-items:stretch;min-height:0;gap:10px;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-prompt{display:flex;flex:1 0 auto;flex-direction:column;justify-content:center;align-items:center;text-align:center;gap:12px;padding:22px 8px 14px;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-prompt>*{margin:0!important;max-width:100%;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-kicker{font-size:13px!important;font-weight:600;color:#536174!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-prompt h2{font-size:clamp(32px,9vw,45px)!important;font-weight:800!important;line-height:1.15!important;letter-spacing:-.04em!important;color:#0b1d36!important;overflow-wrap:anywhere;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-translation{font-size:16px!important;color:#536174!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-listen{margin-top:6px!important;width:60px;height:60px;min-height:60px;display:grid;place-items:center;background:#0b1d36!important;color:#fff!important;border:0!important;border-radius:50%!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-listen svg{width:25px;height:25px;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-listen-caption{font-size:13px!important;color:#0b1d36!important;font-weight:650;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-record-area{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:9px;padding:10px 8px 12px;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-trainer #shadow-record{position:relative;display:flex!important;align-items:center;justify-content:center;width:82px!important;height:82px!important;min-height:82px!important;max-width:82px!important;padding:0!important;background:#f5b800!important;color:transparent!important;font-size:0!important;border:0!important;border-radius:50%!important;box-shadow:0 0 0 7px #f5b80020!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-trainer #shadow-record::before{content:"";height:33px;width:33px;background:center/contain no-repeat url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%230b1d36' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='9' y='2' width='6' height='13' rx='3'/%3E%3Cpath d='M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8'/%3E%3C/svg%3E");}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-trainer[data-speech-recording="true"] #shadow-record::before{width:25px;height:25px;background:#0b1d36;border-radius:5px;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-trainer #shadow-record:disabled{opacity:.65!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-record-label{color:#0b1d36!important;font-weight:800!important;font-size:15px!important;line-height:1.35!important;text-align:center;margin:4px 0 0!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-trainer #studio-wave{display:none!important;max-width:280px;width:100%;height:36px!important;max-height:36px!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-trainer[data-speech-recording="true"] #studio-wave{display:block!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-links{display:flex;align-items:center;justify-content:center;gap:12px;flex-wrap:wrap;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-switch{padding:8px 4px!important;min-height:44px!important;border:0!important;background:transparent!important;color:#536174!important;text-decoration:underline;font-size:13px!important;font-weight:700!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-support{padding:0!important;margin:0!important;border-top:1px solid #e1ddd5!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-support>summary{font-size:13px!important;min-height:44px;box-sizing:border-box;padding:12px 0;text-align:center;color:#536174!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-trainer #shadow-result{padding:0!important;border:0!important;margin:0!important;text-align:center;font-size:13px!important;color:#536174!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-trainer #shadow-result:empty{display:none!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-result-actions{display:none!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-trainer[data-speech-phase="result"] .native-speech-task{display:none!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-trainer[data-speech-phase="result"] #studio-speak{justify-content:center!important;gap:18px!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-trainer[data-speech-phase="result"] #shadow-result{display:block!important;color:#0b1d36!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-trainer[data-speech-phase="result"] .native-speech-result-actions{display:flex!important;justify-content:center;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-trainer[data-speech-phase="result"] .speech-feedback-top{display:flex!important;align-items:center!important;flex-direction:column!important;text-align:center!important;gap:14px!important;padding:12px 0 16px!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-trainer[data-speech-phase="result"] .speech-ring{width:120px!important;height:120px!important;flex-basis:120px!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-trainer[data-speech-phase="result"] .speech-ring strong{font-size:36px!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-trainer[data-speech-phase="result"] .speech-ring small{font-size:10px!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-trainer[data-speech-phase="result"] .speech-feedback h3{font-size:25px!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-trainer[data-speech-phase="result"] .speech-feedback p{font-size:14px!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-trainer .native-focus-details{text-align:left!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-retry{min-height:48px;width:100%;padding:10px 14px;border:1px solid #cbd0d6;border-radius:12px;background:transparent;color:#0b1d36;font-size:15px;font-weight:800;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-type-task{display:flex;flex:1 0 auto;flex-direction:column;justify-content:center;gap:13px;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-type-task h2{font-size:clamp(25px,6.5vw,34px)!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-type-task textarea{min-height:76px;border:1px solid #bfc8d2!important;background:#fff!important;border-radius:12px!important;padding:12px!important;font-size:16px!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-type-check{min-height:48px;background:#f5b800!important;color:#0b1d36!important;padding:12px;border:0;border-radius:12px;font-weight:800;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-trainer[data-speech-phase="written-result"] .native-speech-type-check{background:transparent!important;border:1px solid #cbd0d6!important;}
html.nahtive-native #view-lesson:has(.native-speech-trainer) #lesson-primary-btn.native-speech-secondary{background:transparent!important;color:#536174!important;border:0!important;min-height:44px!important;font-size:14px!important;}
html.nahtive-native #view-lesson:has(.native-speech-trainer) #lesson-primary-btn.native-speech-secondary:disabled{opacity:.45!important;}
html.nahtive-native #view-lesson #lesson-stage-card #language-lab[data-native-guided="true"] #pattern-response{min-height:54px!important;}
html.nahtive-native #view-lesson #lesson-stage-card #language-lab[data-native-guided="true"] .native-guided-model{padding:17px!important;border-radius:12px!important;}
html.nahtive-native #view-lesson #lesson-stage-card #language-lab[data-native-guided="true"] .native-focus-cue{padding:0!important;border:0!important;}
html.nahtive-native #view-lesson #lesson-stage-card #language-lab[data-native-guided="true"] .native-focus-cue p{font-size:16px!important;color:#536174!important;font-weight:600!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-speech-listen:disabled{opacity:.5!important;}
@media(max-height:500px){html.nahtive-native #view-lesson #lesson-stage-card .native-speech-prompt{padding:9px 4px!important;gap:8px!important;}html.nahtive-native #view-lesson #lesson-stage-card .native-speech-record-area{padding:4px 0!important;}}
</style>`;

// These functions are emitted into the existing browser script, not run here.
function nativeSpeechRender(lesson,stageCard,dockStatus,primaryBtn,replayBtn,headerTitle){
  const ch=lesson.chunkDrill;
  const target=getPronunciationTarget(lesson);
  const phraseMode=ch.practiceMode||'shadow';
  const phraseIsVisible=phraseMode!=='recall'||state.step2PhraseRevealed;
  if(!target.es){
    stageCard.innerHTML='<div class="space-y-4"><h2 class="font-heading font-black text-2xl text-ink">Pronunciation practice</h2><p class="text-sm text-slateMuted">This lesson has no single-speaker reference. Continue to the next activity.</p></div>';
    dockStatus.textContent='';
    primaryBtn.textContent='Continue →';
    return;
  }
  headerTitle.textContent='Pronunciation';
  if(replayBtn)replayBtn.classList.add('hidden');
  const listenIcon='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4zM15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12"/></svg>';
  stageCard.innerHTML=`
    <div class="native-speech-trainer" data-speech-phase="practice" data-speech-recording="false">
      <section id="studio-speak" aria-label="Speaking practice">
        <div class="native-speech-task">
          <div class="native-speech-prompt">
            <p class="native-speech-kicker">Listen and repeat</p>
            <h2 lang="es">${escapeHtml(target.es)}</h2>
            ${target.en?`<p class="native-speech-translation">${escapeHtml(target.en)}</p>`:''}
            <button type="button" class="native-speech-listen" aria-label="Listen to example" onclick="playShadowSentence()">${listenIcon}</button>
            <p class="native-speech-listen-caption">Listen to example</p>
          </div>
          <div class="native-speech-record-area">
            <canvas id="studio-wave" width="600" height="70" aria-label="Live microphone waveform"></canvas>
            <button type="button" id="shadow-record" onclick="recordShadowSpeech()">Tap to speak</button>
            <p id="native-speech-record-label" class="native-speech-record-label" aria-hidden="true">Tap to speak</p>
            ${target.en?`<div class="native-speech-links"><button type="button" id="studio-type-tab" class="native-speech-switch" onclick="switchSpeechStudio('type')">Type instead</button></div>`:''}
          </div>
        </div>
        <div id="shadow-result" role="status" aria-live="polite"></div>
        <div class="native-speech-result-actions"><button type="button" class="native-speech-retry" onclick="nativeSpeechRetry()">Try again</button></div>
      </section>
      <section id="studio-type" class="hidden" aria-label="Written recall practice">
        <div class="native-speech-type-task">
          <p class="native-speech-kicker">Write in Spanish</p>
          <h2>${escapeHtml(target.en)}</h2>
          <label for="studio-written" class="sr-only">Your Spanish response</label>
          <textarea id="studio-written" lang="es" rows="2" placeholder="Your Spanish response…"></textarea>
          <button type="button" class="native-speech-type-check" onclick="nativeSpeechCheckWritten()">Check response</button>
          <p id="studio-written-result" role="status" aria-live="polite"></p>
          <div class="native-speech-links"><button type="button" id="studio-speak-tab" class="native-speech-switch" onclick="switchSpeechStudio('speak')">Speak instead</button></div>
        </div>
      </section>
      <details class="native-speech-support">
        <summary>Vocabulary help</summary>
        <div class="space-y-3 pb-3">
          <div class="text-lg font-bold text-ink">${phraseIsVisible?escapeHtml(target.isolated?target.es:ch.chunkEs):'Retrieve the Spanish phrase first'}</div>
          <div class="text-sm text-slateMuted">${escapeHtml(target.isolated?target.en:ch.meaningEn)}</div>
          ${!phraseIsVisible?'<button type="button" onclick="revealStage2Phrase()" class="text-sm font-bold text-ink">Reveal Spanish phrase</button>':''}
          ${(ch.vocabulary||[]).map(item=>'<div class="py-2 border-t border-hairline"><strong class="text-ink">'+escapeHtml(item.es)+'</strong><span class="text-sm text-slateMuted"> — '+escapeHtml(item.en)+'</span><p class="text-sm text-slateMuted mt-1">'+escapeHtml(item.usage)+'</p></div>').join('')}
        </div>
      </details>
    </div>`;
  dockStatus.textContent='';
  primaryBtn.textContent='Skip for now';
}
function nativeSpeechUpdate(trainer){
  if(!trainer?.isConnected||state.step!==2)return;
  const speak=trainer.querySelector('#studio-speak');
  const type=trainer.querySelector('#studio-type');
  const typeMode=!!type&&!type.classList.contains('hidden');
  const result=trainer.querySelector('#shadow-result');
  const written=trainer.querySelector('#studio-written-result');
  const record=trainer.querySelector('#shadow-record');
  const label=trainer.querySelector('#native-speech-record-label');
  const footer=document.getElementById('lesson-primary-btn');
  if(!record||!result||!footer||!speak)return;
  const recording=/finish recording/i.test(record.textContent);
  const busy=record.disabled;
  const hasScore=!!result.querySelector('.speech-feedback');
  const hasWritten=!!written?.textContent.trim()&&!/enter your answer first/i.test(written.textContent);
  const phase=typeMode?(hasWritten?'written-result':'type'):(hasScore?'result':'practice');
  if(trainer.dataset.speechPhase!==phase)trainer.dataset.speechPhase=phase;
  const rec=recording?'true':'false';
  if(trainer.dataset.speechRecording!==rec)trainer.dataset.speechRecording=rec;
  const currentLabel=recording?'Tap to finish':busy?'Please wait…':'Tap to speak';
  if(label&&label.textContent!==currentLabel)label.textContent=currentLabel;
  const switchType=trainer.querySelector('#studio-type-tab');
  if(switchType&&switchType.disabled!==(busy||recording))switchType.disabled=busy||recording;
  const listen=trainer.querySelector('.native-speech-listen');
  if(listen&&listen.disabled!==(busy||recording))listen.disabled=busy||recording;
  const completed=phase==='result'||phase==='written-result';
  footer.classList.toggle('native-speech-secondary',!completed);
  footer.disabled=recording||busy;
  footer.textContent=completed?'Continue →':(recording?'Finish your recording first':busy?'Please wait…':'Skip for now');
  if(typeMode&&!hasWritten)footer.textContent='Skip for now';
}
function nativeSpeechSetup(trainer){
  nativeSpeechObserver?.disconnect();
  nativeSpeechUpdate(trainer);
  nativeSpeechObserver=new MutationObserver(()=>{try{nativeSpeechUpdate(trainer);}catch(error){console.warn('Speech trainer layout update skipped:',error);}});
  nativeSpeechObserver.observe(trainer,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['disabled','class']});
}
function nativeSpeechRetry(){
  const trainer=document.querySelector('.native-speech-trainer');
  const record=trainer?.querySelector('#shadow-record');
  const result=trainer?.querySelector('#shadow-result');
  if(!trainer||!record||!result||record.disabled||shadowCapture)return;
  result.replaceChildren();
  record.textContent='Tap to speak';
  nativeSpeechUpdate(trainer);
  document.querySelector('#view-lesson>main')?.scrollTo({top:0,behavior:'auto'});
}
function nativeSpeechCheckWritten(){
  const input=document.getElementById('studio-written');
  const result=document.getElementById('studio-written-result');
  if(!input||!result)return;
  if(!input.value.trim()){result.textContent='Enter your answer first.';input.focus();return;}
  checkStudioWritten();
}
function one(s,from,to,label){
  if(!s.includes(from)||s.indexOf(from)!==s.lastIndexOf(from))throw new Error('Expected one '+label+'; no changes made.');
  return s.replace(from,()=>to);
}
function transform(source){
  if(source.includes(marker))return source;
  if(!source.includes('id="nahtive-balanced-lessons-v1"'))throw new Error('Install the balanced lesson layout first.');
  let s=one(source,'</head>',css+'\n</head>','head');
  const start=s.indexOf('      // STAGE 2: SPOKEN CHUNK & SHADOWING');
  const end=s.indexOf('      // STAGE 3: ADAPTIVE PATTERN PRACTICE',start);
  if(start<0||end<0)throw new Error('Could not locate pronunciation renderer.');
  s=s.slice(0,start)+'      // STAGE 2: DEDICATED PRONUNCIATION TRAINER\n      else if (state.step === 2) {\n        nativeSpeechRender(lesson,stageCard,dockStatus,primaryBtn,replayBtn,headerTitle);\n      }\n\n'+s.slice(end);
  const helpers=['let nativeSpeechObserver=null;',nativeSpeechRender,nativeSpeechUpdate,nativeSpeechSetup,nativeSpeechRetry,nativeSpeechCheckWritten].map(v=>String(v)).join('\n');
  s=one(s,'function renderLessonStepBase() {',helpers+'\n    function renderLessonStepBase() {','render helper');
  // Disconnect the previous recording UI observer when changing activities;
  // the original mic and assessment state remain controlled by the app.
  s=one(s,'const result=renderLessonStepBase();',"nativeSpeechObserver?.disconnect();\n      document.getElementById('lesson-primary-btn')?.classList.remove('native-speech-secondary');\n      const result=renderLessonStepBase();",'renderer entry');
  s=one(s,'nativeFocusProcessed.add(root);',"nativeFocusProcessed.add(root);\n      if(state.step===2&&root.classList.contains('native-speech-trainer')){nativeSpeechSetup(root);return;}",'trainer setup');
  s=one(s,"function exitLessonToHome() {","function exitLessonToHome() {\n      nativeSpeechObserver?.disconnect();",'lesson exit');
  // For the existing A1 scaffold the original engine hides the last word and
  // grades against the starting sentence. Show a matching meaning cue when
  // available, otherwise explicitly supply the word for guided practice.
  // This preserves the existing target and exact word/full-sentence acceptance.
  s=one(s,"cueEn:'Complete the missing word. Enter the word or the full sentence.'","cueEn:(()=>{const target=getPronunciationTarget(lesson);return target.en&&normalizeText(target.es)===normalizeText(base)?'Complete the sentence: '+target.en:'Complete the sentence using “'+words[at]+'”.';})()",'A1 meaning cue');
  s=one(s,"\${escapeHtml(pd.labMode||'Transform the sentence')}","\${escapeHtml(pd.missingWord?'Complete the sentence':pd.labMode||'Transform the sentence')}",'guided heading');
  s=one(s,'id="language-lab" style="border-top:3px solid #F5B800"','id="language-lab" data-native-guided="\${Boolean(pd.missingWord)}" style="border-top:3px solid #F5B800"','guided form state');
  s=one(s,'placeholder="Write your sentence…"','placeholder="Type your answer…"','grammar placeholder');
  s=one(s,"if (!state.step3Answer) {\n            document.getElementById('lesson-dock-status').textContent = 'Choose the transformed sentence first.';","if (!String(state.step3Answer||'').trim()) {\n            document.getElementById('lesson-dock-status').textContent = 'Enter your answer first.';\n            document.getElementById('pattern-response')?.focus();",'writing validation');
  s=one(s,"oninput=\"state.step3Answer=this.value\"","oninput=\"state.step3Answer=this.value;const status=document.getElementById('lesson-dock-status');if(status?.textContent==='Enter your answer first.')status.textContent='';\"",'validation reset');
  s=one(s,"if(cueLabel&&title&&cueLabel.textContent.trim()===title.textContent.trim())nativeFocusHide(cueLabel);","if(cueLabel&&title&&(cueLabel.textContent.trim()===title.textContent.trim()||lab.dataset.nativeGuided==='true'))nativeFocusHide(cueLabel);",'guided label');
  s=one(s,"cue.classList.add('native-focus-cue');","cue.classList.add('native-focus-cue');\n          if(lab.dataset.nativeGuided==='true'&&base&&!state.step3Submitted){base.classList.add('native-guided-model');nativeFocusHide(base.firstElementChild);base.before(cue);const meaning=cue.querySelector('p');if(meaning)meaning.textContent=meaning.textContent.replace(/^Complete the sentence:\\s*/i,'');}",'guided visual hierarchy');
  return s;
}
if(require.main===module){
  const root=process.cwd(),file=path.join(root,'www','index.html'),backup=path.join(root,'.nahtive-pronunciation-v1-backup.html');
  if(!fs.existsSync(path.join(root,'capacitor.config.json'))||!fs.existsSync(path.join(root,'android'))||!fs.existsSync(file))throw new Error('Run from your existing Ñahtive Android project folder.');
  const source=fs.readFileSync(file,'utf8');
  if(source.includes(marker)){console.log('Speaking trainer already installed.');process.exit(0);}
  if(!source.includes('SocialLogin')||!source.includes('signInWithIdToken'))throw new Error('Working native sign-in not detected. Nothing changed.');
  const out=transform(source);
  if(!fs.existsSync(backup))fs.writeFileSync(backup,source,{flag:'wx'});
  const temp=file+'.mobile-tmp';fs.writeFileSync(temp,out);fs.renameSync(temp,file);
  console.log('New pronunciation trainer and guided writing improvements installed.');
}
module.exports={transform,nativeSpeechRender,nativeSpeechUpdate,nativeSpeechRetry};
