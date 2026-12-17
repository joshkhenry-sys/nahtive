'use strict';
// A single guided live-speaking task; retains the current WebRTC and grading handlers.
const fs=require('node:fs'),path=require('node:path');
const marker='id="nahtive-speaking-practice-v2"';
const css=`<style id="nahtive-speaking-practice-v2">
#view-lesson #lesson-stage-card .speaking-practice-v2{display:flex;flex-direction:column;max-width:640px;margin:0 auto!important;gap:15px!important;min-width:0;padding:3px 0!important;}
#view-lesson #lesson-stage-card .speaking-practice-v2>*{margin:0!important;min-width:0;}
#view-lesson #lesson-stage-card .speaking-practice-task{display:flex;flex-direction:column;gap:7px;}
#view-lesson #lesson-stage-card .speaking-practice-kicker{font-size:13px!important;font-weight:750!important;color:#536174!important;line-height:1.35!important;margin:0!important;}
#view-lesson #lesson-stage-card .speaking-practice-task h2{font-size:clamp(25px,6.4vw,33px)!important;font-weight:800!important;letter-spacing:-.035em!important;line-height:1.22!important;color:#0b1d36!important;margin:0!important;overflow-wrap:anywhere;}
#view-lesson #lesson-stage-card .speaking-practice-task>p:last-child{font-size:16px!important;color:#475569!important;line-height:1.5!important;margin:0!important;}
#view-lesson #lesson-stage-card .speaking-practice-v2 #live-conversation-panel{display:flex!important;flex-direction:column!important;gap:10px!important;background:#0b1d36!important;color:#fff!important;border:0!important;border-radius:16px!important;box-shadow:none!important;padding:17px 18px!important;min-width:0;}
#view-lesson #lesson-stage-card .speaking-practice-v2 #live-conversation-panel>*{margin:0!important;min-width:0;}
#view-lesson #lesson-stage-card .speaking-practice-voice{display:flex;align-items:center;gap:14px;}
#view-lesson #lesson-stage-card .speaking-practice-icon{display:grid;place-items:center;flex:0 0 50px;width:50px;height:50px;background:#f5b800!important;color:#0b1d36!important;border-radius:50%;position:relative;}
#view-lesson #lesson-stage-card .speaking-practice-icon svg{display:block;width:24px;height:24px;}
#view-lesson #lesson-stage-card .speaking-practice-voice h3{font-size:18px!important;font-weight:800!important;line-height:1.25!important;color:white!important;margin:0 0 3px!important;}
#view-lesson #lesson-stage-card .speaking-practice-v2 #live-conversation-status{font-size:14.5px!important;line-height:1.45!important;color:#d5deea!important;overflow-wrap:anywhere;}
#view-lesson #lesson-stage-card .speaking-practice-v2[data-live-phase="live"] .speaking-practice-icon{box-shadow:0 0 0 5px #f5b8002e;}
#view-lesson #lesson-stage-card .speaking-practice-v2[data-live-phase="live"] .speaking-practice-icon::after{content:"";position:absolute;right:0;top:0;width:12px;height:12px;background:#36c98f;border:2px solid #0b1d36;border-radius:50%;}
#view-lesson #lesson-stage-card .speaking-practice-v2[data-live-phase="error"] .speaking-practice-icon{background:#ffe6a3!important;}
#view-lesson #lesson-stage-card .speaking-practice-v2 .speaking-practice-engine-controls{display:none!important;}
#view-lesson #lesson-stage-card .speaking-practice-v2 details{padding:0!important;margin:0!important;border-top:1px solid #d8dce0!important;border-radius:0!important;}
#view-lesson #lesson-stage-card .speaking-practice-v2 details>summary{cursor:pointer;min-height:48px;box-sizing:border-box;padding:13px 0;font-size:15px!important;font-weight:750!important;color:#0b1d36!important;line-height:1.4!important;}
#view-lesson #lesson-stage-card .speaking-practice-v2 details>div{display:flex;flex-direction:column;gap:9px;padding:0 0 10px;}
#view-lesson #lesson-stage-card .speaking-practice-v2 details>div>*{margin:0!important;}
#view-lesson #lesson-stage-card .speaking-practice-v2 .speaking-practice-model{font-size:21px!important;font-weight:800!important;line-height:1.35!important;color:#0b1d36!important;overflow-wrap:anywhere;}
#view-lesson #lesson-stage-card .speaking-practice-v2 .speaking-practice-hint{font-size:14px!important;line-height:1.5!important;color:#536174!important;}
#view-lesson #lesson-stage-card .speaking-practice-v2 .speaking-practice-listen{display:flex;align-items:center;gap:8px;align-self:flex-start;min-height:44px;padding:9px 13px;background:#fff!important;color:#0b1d36!important;border:1px solid #cbd5e1;border-radius:8px;font-weight:700;font-size:14px;}
#view-lesson #lesson-stage-card .speaking-practice-v2 .speaking-practice-listen:disabled{opacity:0.55;cursor:not-allowed;}
#view-lesson #lesson-stage-card .speaking-practice-v2 #live-conversation-transcript{max-height:240px!important;overflow-y:auto!important;overscroll-behavior:contain;}
#view-lesson #lesson-stage-card .speaking-practice-v2 .speaking-practice-feedback{font-size:15px!important;line-height:1.45!important;color:#0b1d36!important;padding:10px 12px;border-left:3px solid #f5b800;background:#fff9e6!important;}
#view-lesson #lesson-stage-card .speaking-practice-v2[data-live-phase="ready"] [data-speaking-transcript]:not([data-has-turns="true"]),
#view-lesson #lesson-stage-card .speaking-practice-v2[data-live-phase="connecting"] [data-speaking-transcript]:not([data-has-turns="true"]),
#view-lesson #lesson-stage-card .speaking-practice-v2[data-live-phase="error"] [data-speaking-transcript]:not([data-has-turns="true"]){display:none!important;}
#view-lesson #lesson-stage-card .speaking-practice-v2:is([data-live-phase="connecting"],[data-live-phase="live"],[data-live-phase="grading"]) .speaking-practice-feedback:empty{display:none!important;}
html.nahtive-native #view-lesson #lesson-stage-card .speaking-practice-v2{gap:14px!important;padding:0!important;}
html.nahtive-native #view-lesson #lesson-stage-card .speaking-practice-v2 #live-conversation-panel{padding:16px!important;}
@media(max-width:360px){#view-lesson #lesson-stage-card .speaking-practice-v2 #live-conversation-panel{padding:13px!important;}#view-lesson #lesson-stage-card .speaking-practice-icon{width:44px;height:44px;flex-basis:44px;}}
</style>`;

function setLessonSpeakingPhase(phase){
  const root=document.querySelector('#lesson-stage-card .speaking-practice-v2');
  if(!root)return;
  root.dataset.livePhase=phase;
  const heading=root.querySelector('[data-speaking-status-heading]');
  const labels={ready:'Ready to speak',connecting:'Connecting…',live:'Microphone active',grading:'Reviewing your conversation',error:'Unable to connect',retry:'Ready to grade'};
  if(heading)heading.textContent=labels[phase]||labels.ready;
  const listen=root.querySelector('.speaking-practice-listen');
  if(listen)listen.disabled=['connecting','live','grading'].includes(phase);
  const previous=root.querySelector('.speaking-practice-feedback');
  if(previous&&['connecting','live'].includes(phase))previous.hidden=true;
}
function renderGuidedSpeakingPractice(lesson,stageCard,primaryBtn,dockStatus,replayBtn,freshRetry=false){
  if(!lesson||!stageCard||!primaryBtn||!dockStatus)return;
  const opi=lesson._activeOpi||lesson.opiScenario||{};
  const spokenModel=typeof opi.targetEs==='string'&&opi.targetEs.trim()?opi.targetEs.trim():(lesson.assemble?.targetEs||getPronunciationTarget(lesson).es||'');
  const learnerLevel=state.selectedLevel||lesson.level||'A1';
  const phase=state.step5RetrySession&&!freshRetry?'retry':liveVoiceSession?.closing?'grading':liveVoiceSession?'live':lessonConversationBusy?'grading':'ready';
  const passed=!freshRetry&&state.step5Passed&&hasStage5Attempt();
  const turns=freshRetry?[]:(state.liveConversation||[]).filter(turn=>turn.speaker!=='You'||turn.source==='microphone');
  const guidance=learnerLevel==='A1'?'Listen, then respond in Spanish. A short phrase is enough.':learnerLevel==='A2'?'Listen, then respond in simple Spanish sentences.':'Listen, respond naturally, and develop your ideas in Spanish.';
  const micIcon='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2.5" width="6" height="12" rx="3"/><path d="M5.5 10.5v1.5a6.5 6.5 0 0 0 13 0v-1.5M12 18.5v3M8.5 21.5h7"/></svg>';
  const retry=phase==='retry';
  stageCard.innerHTML=`<section class="speaking-practice-v2" data-live-phase="${phase}" aria-label="Speaking practice">
    <div class="speaking-practice-task">
      <p class="speaking-practice-kicker">Your situation</p>
      <h2>${escapeHtml(opi.situationEn||'Respond in Spanish.')}</h2>
      <p>${escapeHtml(guidance)}</p>
    </div>
    <section id="live-conversation-panel" aria-label="Voice conversation">
      <div class="speaking-practice-voice">
        <span class="speaking-practice-icon" aria-hidden="true">${micIcon}</span>
        <div><h3 data-speaking-status-heading>${retry?'Ready to grade':'Ready to speak'}</h3><div id="live-conversation-status" role="status" aria-live="polite">${retry?'Your spoken exchange is saved. Retry the assessment without recording again.':phase==='live'?'Listen to your partner and respond in Spanish.':phase==='grading'?'Reviewing your spoken exchange…':'Your conversation partner will speak first.'}</div></div>
      </div>
      <div class="speaking-practice-engine-controls" hidden>
        <button id="live-conversation-start" type="button" onclick="state.step5RetrySession?endLiveConversation():startLiveConversation()">Start conversation</button>
        <button id="live-conversation-end" type="button" onclick="endLiveConversation()" disabled>Finish &amp; grade</button>
      </div>
    </section>
    ${spokenModel||opi.hintEn?`<details><summary>Need a phrase to get started?</summary><div>
       ${opi.hintEn?'<p class="speaking-practice-hint">'+escapeHtml(opi.hintEn)+'</p>':''}
       ${spokenModel?'<p class="speaking-practice-model" lang="es">'+escapeHtml(spokenModel)+'</p><button type="button" class="speaking-practice-listen" onclick="playNativeAudio(decodeArg(\''+encodeArg(spokenModel)+'\'))">▶ Listen to example</button>':''}
    </div></details>`:''}
    <details data-speaking-transcript data-has-turns="${turns.length>0}"><summary>Conversation transcript</summary><div id="live-conversation-transcript" aria-live="polite">${turns.map(turn=>'<div class="conversation-turn '+(turn.speaker==='You'?'user':'partner')+'"><div class="text-xs font-bold text-slateMuted">'+escapeHtml(turn.speaker)+'</div><div class="text-sm text-ink">'+escapeHtml(turn.text)+'</div></div>').join('')}</div></details>
    ${!freshRetry&&!retry&&state.step5FeedbackHtml?'<div class="speaking-practice-feedback">'+state.step5FeedbackHtml+'</div>':''}
  </section>`;
  setLessonSpeakingPhase(phase);
  if(replayBtn)replayBtn.classList.add('hidden');
  dockStatus.textContent='';
  primaryBtn.disabled=lessonConversationBusy;
  primaryBtn.textContent=lessonConversationBusy?'Grading conversation…':liveVoiceSession?'Finish & grade':passed?'Complete lesson':retry?'Retry assessment':state.step5FeedbackHtml&&!freshRetry?'Try conversation again':'Start conversation';
}
function one(s,from,to,label){if(!s.includes(from)||s.indexOf(from)!==s.lastIndexOf(from))throw Error('Expected one '+label+'; nothing changed.');return s.replace(from,()=>to);}
function transform(source){
  if(source.includes(marker))return source;
  if(!source.includes('id="nahtive-speaking-result-v2"'))throw Error('Install the focused speaking result update first.');
  let s=one(source,'</head>',css+'\n</head>','head');
  const helpers=[setLessonSpeakingPhase,renderGuidedSpeakingPractice].map(String).join('\n');
  s=one(s,'function renderFocusedSpeakingResult(stage,primary,dock,replay){',helpers+'\n    function renderFocusedSpeakingResult(stage,primary,dock,replay){','speaking renderer');
  const a='      // STAGE 5: LIVE SPOKEN CHECK & GRADING',b='\n    function unlockStage1Transcript()';
  const start=s.indexOf(a),end=s.indexOf(b,start);
  if(start<0||end<0||!s.slice(start,end).includes('id="live-conversation-panel"'))throw Error('Could not locate existing speaking activity.');
  s=s.slice(0,start)+`      // STAGE 5: FOCUSED LIVE SPEAKING PRACTICE
      else if (state.step === 5) {
        if(renderFocusedSpeakingResult(stageCard,primaryBtn,dockStatus,replayBtn))return;
        renderGuidedSpeakingPractice(lesson,stageCard,primaryBtn,dockStatus,replayBtn);
      }
    }
`+s.slice(end);
  if(s.includes("if(root.classList.contains('speaking-result'))return;")){
    s=one(s,"if(root.classList.contains('speaking-result'))return;","if(root.classList.contains('speaking-result')||root.classList.contains('speaking-practice-v2'))return;",'native renderer isolation');
  }
  // On retry, put the live task on screen before the async microphone/session
  // work. The result screen intentionally does not have live-control IDs.
  s=one(s,"      if (!sbClient || !state.user) { openAccountModal(); return; }\n      const startId", "      if (!sbClient || !state.user) { openAccountModal(); return; }\n      if(!practiceMode&&document.querySelector('#lesson-stage-card .speaking-result'))renderGuidedSpeakingPractice(lesson,document.getElementById('lesson-stage-card'),document.getElementById('lesson-primary-btn'),document.getElementById('lesson-dock-status'),document.getElementById('lesson-replay-btn'),true);\n      const startId",'retry transition');
  s=one(s,"      if (!practiceMode) { lessonConversationBusy = true; if (primary) { primary.disabled = true; primary.textContent = 'Connecting…'; } }","      if (!practiceMode) { setLessonSpeakingPhase('connecting');lessonConversationBusy = true; if (primary) { primary.disabled = true; primary.textContent = 'Connecting…'; } }",'connecting status');
  s=one(s,"            if (status) status.textContent = practiceMode ? 'Connected. Speak naturally in Spanish; your conversation partner will follow your lead.' : 'Live conversation active · Listen, then answer naturally in Spanish.';","            if(!practiceMode)setLessonSpeakingPhase('live');\n            if (status) status.textContent = practiceMode ? 'Connected. Speak naturally in Spanish; your conversation partner will follow your lead.' : 'Listen to your partner and respond in Spanish.';",'active status');
  s=one(s,"        document.getElementById('nahtive-live-audio')?.remove(); liveVoiceSession = null;\n        if (status) status.textContent = error.message", "        document.getElementById('nahtive-live-audio')?.remove(); liveVoiceSession = null;\n        if(!practiceMode)setLessonSpeakingPhase('error');\n        if (status) status.textContent = error.message",'connection error');
  s=one(s,"      if (session.mode === 'lesson') { lessonConversationBusy = true;", "      if (session.mode === 'lesson') { setLessonSpeakingPhase('grading');lessonConversationBusy = true;",'grading status');
  s=one(s,"primary.textContent = liveVoiceSession ? 'Finish & grade conversation →' : 'Start conversation →';","primary.textContent = liveVoiceSession ? 'Finish & grade' : 'Start conversation';",'single dock action');
  return s;
}

if(require.main===module){
 const root=process.cwd(),file=path.join(root,'www','index.html'),backup=path.join(root,'.nahtive-guided-speaking-practice-backup.html');
 if(!fs.existsSync(path.join(root,'android'))||!fs.existsSync(path.join(root,'capacitor.config.json'))||!fs.existsSync(file))throw Error('Run from your existing Ñahtive Android project.');
 const source=fs.readFileSync(file,'utf8');if(!source.includes('SocialLogin')||!source.includes('signInWithIdToken'))throw Error('Working native sign-in not detected. Nothing changed.');
 const output=transform(source);if(output!==source){if(!fs.existsSync(backup))fs.writeFileSync(backup,source,{flag:'wx'});fs.writeFileSync(file+'.mobile-tmp',output);fs.renameSync(file+'.mobile-tmp',file);}
 console.log('Focused speaking practice installed. Existing conversation, scoring, sign-in and usage limits preserved.');
}
module.exports={transform,renderGuidedSpeakingPractice,setLessonSpeakingPhase};
