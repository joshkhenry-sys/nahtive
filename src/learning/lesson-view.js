/* Ñahtive lesson view: DOM rendering with explicit state, elements and callbacks.
 * The controller owns storage, grading, navigation, service calls and audio.
 * Existing inline DOM event handlers remain compatible with the application.
 */
(function (root) {
  'use strict';

  function renderAllowance(limit,saved,stage,primary,dock,replay,finishSpeakingLater,openPremiumOffer) {
      const grade=limit.service==='assessment',premium=limit.premium;
      stage.innerHTML='<section class="allowance-speaking" aria-label="Speaking allowance reached"><h2>'+ (grade?'Conversation recorded.':'Daily speaking limit reached.')+'</h2><p>'+ (grade?'Your response is ready for assessment, but your daily assessment allowance has been used.':'Your daily live conversation allowance has been used. You can finish this speaking step when it resets.')+'</p><div class="allowance-speaking-saved">'+(saved?'✓ Your earlier lesson activities are saved on this device. Speaking is not yet assessed.':'Keep this lesson open to preserve your progress.')+'</div><button type="button" class="allowance-speaking-secondary" onclick="retryLimitedSpeaking()">'+(grade?'Retry assessment':'Try conversation again')+'</button>'+(saved&&!premium?'<button type="button" class="allowance-speaking-secondary" onclick="finishSpeakingLater()">Save &amp; finish later</button>':'')+'</section>';
      if(replay)replay.classList.add('hidden');
      dock.textContent='Daily allowances reset at midnight UTC.';
      primary.disabled=false;
      primary.textContent=premium?'Save & finish later':'Explore Premium';
      primary.onclick=premium?finishSpeakingLater:()=>openPremiumOffer(grade?'assessment':'speaking');
      return true;
  }

  function renderSentenceTraining(state,lesson,stageCard,dockStatus,primaryBtn,{sentenceResponse,sentenceFullDeck,sentencePrompt,sentenceWords,sentenceFeedback,sentenceScaffold,sentenceTileLabel,escapeHtml}) {
 const asm=lesson.assemble,mode=state.step4Mode||'bank',bank=mode==='bank',guided=mode==='guided',correct=state.step4Correct;
 const response=sentenceResponse(),deck=sentenceFullDeck();
 const title=sentencePrompt(asm);
 const instruction=bank?(deck.length>sentenceWords(asm.targetEs).length?'Construct the Spanish response. Some words will not be needed.':'Construct the Spanish response.') :guided?'Use the partial sentence to write the complete response in Spanish.':'Construct the response in Spanish.';
 const chosen=new Set(state.step4BuiltTiles.map(t=>t.id));
 const feedback=correct?'<div id="sentence-construction-feedback" class="sentence-feedback" data-result="correct" role="status"><h3>Correct response</h3><p>Good construction. '+(state.step4HelpUsed?'Keep practicing until you can retrieve it without support.':'Ready for the speaking practice.')+'</p><p lang="es" class="sentence-model">'+escapeHtml(response)+'</p></div>':state.step4Checked?'<div id="sentence-construction-feedback" class="sentence-feedback" role="status"><h3>Review your response</h3><p>'+escapeHtml(sentenceFeedback(lesson,response))+'</p>'+(state.step4ModelShown?'<p class="sentence-model" lang="es">'+escapeHtml(asm.targetEs)+'</p><p>Review the model, then try again or continue without an independent match.</p><button type="button" class="sentence-link" onclick="continueSentenceAfterReview()">Continue after review</button>':'<button type="button" class="sentence-link" onclick="revealSentenceModel()">Show model response</button>')+'</div>':'<div id="sentence-construction-feedback" class="sentence-feedback" hidden></div>';
 stageCard.innerHTML=`<section id="sentence-construction-training" class="sentence-training assembly-focused-v3">
   <p class="sentence-task-label">Sentence construction</p>
   <h2 class="sentence-prompt">${escapeHtml(title)}</h2>
   <p class="sentence-instruction">${escapeHtml(instruction)}</p>
   ${guided?'<p class="sentence-scaffold" lang="es">'+escapeHtml(sentenceScaffold(asm))+'</p>':''}
   ${bank?`<div><p class="sentence-response-label">Your response</p><div class="sentence-response" lang="es" aria-label="Your response">${state.step4BuiltTiles.length?state.step4BuiltTiles.map((t,i)=>`<button type="button" class="sentence-tile" data-answer="true" onclick="removeBuiltTile(${i})" aria-label="Remove ${escapeHtml(sentenceTileLabel(t.word))}" ${correct?'disabled':''}>${escapeHtml(sentenceTileLabel(t.word))}</button>`).join(''):'<span class="sentence-placeholder">Construct your response</span>'}</div></div>
   <div><p class="sentence-response-label">Word bank</p><div class="sentence-bank" lang="es">${deck.map(t=>{const used=chosen.has(t.id),idx=state.step4PoolTiles.findIndex(x=>x.id===t.id);return `<button type="button" class="sentence-tile" data-chosen="${used}" ${used||correct?'disabled':''} onclick="pickPoolTile(${idx})">${escapeHtml(sentenceTileLabel(t.word))}</button>`;}).join('')}</div></div>`:`<div><label class="sentence-response-label" for="sentence-typed-response">Your Spanish response</label><textarea id="sentence-typed-response" lang="es" rows="2" maxlength="1000" autocomplete="off" spellcheck="false" placeholder="Type your response…" oninput="setSentenceTyped(this.value)" ${correct?'disabled':''}>${escapeHtml(state.step4Typed||'')}</textarea></div>`}
   ${feedback}
   ${correct?'':`<div class="sentence-controls"><button type="button" id="sentence-reset-response" class="sentence-link" onclick="resetStage4Tiles()" ${!response?'disabled':''}>Reset response</button>${bank?'<button type="button" class="sentence-link" onclick="changeSentenceMode(\'independent\')">Try without word bank</button>':'<button type="button" class="sentence-link" onclick="changeSentenceMode(\'bank\')">Use word bank</button>'}</div>`}
 </section>`;
 dockStatus.textContent='';
 primaryBtn.textContent=correct?'Continue to speaking →':'Check response';
 primaryBtn.disabled=!correct&&!response.trim();
  }

  function setLessonSpeakingPhase(document,phase) {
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

  function renderGuidedSpeakingPractice(document,state,liveVoiceSession,lessonConversationBusy,lesson,stageCard,primaryBtn,dockStatus,replayBtn,freshRetry,{getPronunciationTarget,hasStage5Attempt,escapeHtml,encodeArg}) {
  if(!lesson||!stageCard||!primaryBtn||!dockStatus)return;
  const opi=lesson._activeOpi||lesson.opiScenario||{};
  const spokenModel=typeof opi.targetEs==='string'&&opi.targetEs.trim()?opi.targetEs.trim():(lesson.assemble?.targetEs||getPronunciationTarget(lesson).es||'');
  const learnerLevel=lesson.level||state.selectedLevel||'A1';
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
    ${spokenModel||opi.hintEn?`<details ontoggle="if(this.open)p7MarkHelp('speaking')"><summary>Need a phrase to get started?</summary><div>
       ${opi.hintEn?'<p class="speaking-practice-hint">'+escapeHtml(opi.hintEn)+'</p>':''}
       ${spokenModel?'<p class="speaking-practice-model" lang="es">'+escapeHtml(spokenModel)+'</p><button type="button" class="speaking-practice-listen" onclick="playNativeAudio(decodeArg(\''+encodeArg(spokenModel)+'\'))">▶ Listen to example</button>':''}
    </div></details>`:''}
    <details data-speaking-transcript data-has-turns="${turns.length>0}"><summary>Conversation transcript</summary><div id="live-conversation-transcript" aria-live="polite">${turns.map(turn=>'<div class="conversation-turn '+(turn.speaker==='You'?'user':'partner')+'"><div class="text-xs font-bold text-slateMuted">'+escapeHtml(turn.speaker)+'</div><div class="text-sm text-ink">'+escapeHtml(turn.text)+'</div></div>').join('')}</div></details>
    ${!freshRetry&&!retry&&state.step5FeedbackHtml?'<div class="speaking-practice-feedback">'+state.step5FeedbackHtml+'</div>':''}
  </section>`;
  setLessonSpeakingPhase(document,phase);
  if(replayBtn)replayBtn.classList.add('hidden');
  dockStatus.textContent='';
  primaryBtn.disabled=lessonConversationBusy;
  primaryBtn.textContent=lessonConversationBusy?'Grading conversation…':liveVoiceSession?'Finish & grade':passed?'Complete lesson':retry?'Retry assessment':state.step5FeedbackHtml&&!freshRetry?'Try conversation again':'Start conversation';
  }

  function renderFocusedSpeakingResult(document,state,liveVoiceSession,lessonConversationBusy,stage,primary,dock,replay,{hasStage5Attempt,escapeHtml}) {
  if(!state.step5FeedbackHtml||liveVoiceSession||state.step5RetrySession)return false;
  const parsed=document.createElement('template');
  parsed.innerHTML=state.step5FeedbackHtml;
  const feedback=parsed.content.firstElementChild;
  const headline=feedback?.firstElementChild?.textContent?.trim()||'';
  if(!/^(Conversation objective met|Keep building this skill)\s*·\s*\d+\/100/.test(headline))return false;
  const score=Math.max(0,Math.min(100,Math.round(Number(state.step5ScorePct)||0)));
  const passed=state.step5Passed&&hasStage5Attempt();
  const focus=[...feedback.children].find(el=>el.firstElementChild?.textContent?.trim()==='Next focus:');
  let focusText=focus?.textContent?.replace(/^Next focus:\s*/i,'').trim()||'';
  focus?.remove();
  feedback.firstElementChild?.remove();
  stage.innerHTML=`<section class="speaking-result" aria-label="Speaking assessment result">
    <div class="speaking-result-heading">
      <div class="speaking-result-score" aria-label="${score} out of 100"><div><strong>${score}</strong><small>OUT OF 100</small></div></div>
      <div><h2>${passed?'Objective achieved':'Keep practicing'}</h2><p>${passed?'Speaking assessment passed.':'A score of 70 or higher is needed to pass.'}</p></div>
    </div>
    ${focusText?'<div class="speaking-result-focus"><h3>Next focus</h3><p>'+escapeHtml(focusText)+'</p></div>':''}
    <details class="speaking-result-details"><summary>Assessment feedback</summary><div data-speaking-feedback></div></details>
    <details class="speaking-result-details" data-speaking-transcript-details><summary>Conversation transcript</summary><div class="speaking-result-transcript"></div></details>
  </section>`;
  const detail=stage.querySelector('[data-speaking-feedback]');
  for(const node of [...feedback.children])detail.append(node);
  const transcript=stage.querySelector('.speaking-result-transcript');
  for(const turn of (state.liveConversation||[])){
    if(turn.speaker==='You'&&turn.source!=='microphone')continue;
    if(!String(turn.text||'').trim())continue;
    const row=document.createElement('div'),speaker=document.createElement('strong'),copy=document.createElement('p');
    speaker.textContent=turn.speaker==='You'?'You':'Conversation partner';
    copy.textContent=String(turn.text);row.append(speaker,copy);transcript.append(row);
  }
  if(!transcript.children.length)stage.querySelector('[data-speaking-transcript-details]').hidden=true;
  if(replay)replay.classList.add('hidden');
  dock.textContent='';
  primary.disabled=lessonConversationBusy;
  primary.textContent=lessonConversationBusy?'Saving feedback…':passed?'Complete lesson':'Try conversation again';
  return true;
  }

  function renderHeader(document,state,lesson,lessonReading,handlePrimaryLessonAction) {
      const headerTitle = document.getElementById('lesson-header-title');
      const stepCounter = document.getElementById('lesson-step-counter');
      const progressBar = document.getElementById('lesson-progress-bar');
      const stageCard = document.getElementById('lesson-stage-card');
      const dockStatus = document.getElementById('lesson-dock-status');
      const primaryBtn = document.getElementById('lesson-primary-btn');
      const replayBtn = document.getElementById('lesson-replay-btn');
      if (replayBtn) { replayBtn.disabled = state.step === 3 || (state.step === 4 && !state.step4Correct); replayBtn.classList.toggle('hidden', state.step === 3 || (state.step === 4 && !state.step4Correct)); }
      primaryBtn.disabled = false;
      primaryBtn.classList.remove('opacity-60','cursor-wait');
      primaryBtn.onclick = handlePrimaryLessonAction;
      delete primaryBtn.dataset.defaultLabel;

      headerTitle.textContent = `${lesson.level} · ${lesson.title}`;
      const visualRoute = lessonReading(lesson)?[1,2,3,6,4,5]:[1,2,3,4,5];
      stepCounter.textContent = `${Math.max(1,visualRoute.indexOf(state.step)+1)} / ${visualRoute.length}`;
      const currentIndex = Math.max(0, visualRoute.indexOf(state.step));
      const finished = currentIndex + (state.step === 5 && state.step5Passed ? 1 : 0);
      const progressPct = Math.round(finished / visualRoute.length * 100);
      progressBar.style.width = progressPct + '%';
      progressBar.parentElement.setAttribute('aria-valuenow', String(progressPct));
      const markers = document.getElementById('lesson-activity-markers');
      markers.innerHTML = visualRoute.map((stage,i) => '<span class="activity-marker '+(i < finished ? 'done' : i === currentIndex ? 'current' : 'upcoming')+'" aria-label="Activity '+(i+1)+': '+(i < finished ? 'completed' : i === currentIndex ? 'current' : 'upcoming')+'">'+(i+1)+'</span>').join('');
      return {stageCard,dockStatus,primaryBtn,replayBtn};
  }

  function renderReading(document,state,lesson,rd,qs,stageCard,dockStatus,primaryBtn,replayBtn,p7ReadingOptions,selectReadingOption) {
        stageCard.replaceChildren();
        const line=(t,cls,tag='p')=>{const e=document.createElement(tag);e.textContent=t;e.className=cls;stageCard.append(e);return e;};
        line('READING COMPREHENSION','text-xs font-bold text-slateMuted');line('Read and understand','text-2xl font-black text-ink','h2');
        line(rd.passageEs,'reading-passage');line('Question '+((state.readingIndex||0)+1)+' of '+qs.length,'text-sm font-bold text-slateMuted');line(rd.questionEn,'reading-question');
        const choices=document.createElement('div');choices.className='reading-options';stageCard.append(choices);for(const option of p7ReadingOptions(lesson,state.readingIndex||0,rd.options)){const b=document.createElement('button');b.type='button';b.className='skill-check-option';b.textContent=option;b.setAttribute('aria-pressed',String(state.readingAnswer===option));if(!state.readingSubmitted&&state.readingAnswer===option){b.style.setProperty('background','#0B1D36','important');b.style.setProperty('color','#FFFFFF','important');}b.disabled=state.readingSubmitted;b.onclick=()=>selectReadingOption(option);if(state.readingSubmitted)b.dataset.answerState=option===rd.correct?'correct':option===state.readingAnswer?'incorrect':'neutral';choices.append(b);}
        if(state.readingSubmitted){line(state.readingCorrect?'Correct answer':'Review the answer: '+rd.correct,'reading-feedback-title');line(rd.explanation.replace(/[«»]/g,''),'reading-feedback');}
        dockStatus.textContent=state.readingSubmitted?'Reading check complete.':'Read the passage and choose an answer.';
        primaryBtn.textContent=state.readingSubmitted?'Continue →':'Check answer';primaryBtn.disabled=!state.readingAnswer;if(replayBtn)replayBtn.classList.add('hidden');return;
  }

  function renderListening(state,lesson,bl,opts,stageCard,dockStatus,primaryBtn,{escapeHtml,encodeArg,normalizeText,selectStage1Option}) {
        const listeningLabels = { gist: 'Main idea', detail: 'Key details', intent: 'Speaker intention', attitude: 'Speaker attitude', sequence: 'Order of events' };
        const listeningTask = listeningLabels[bl.activityType || lesson.blindListening?.activityType] || 'Listening comprehension';


        stageCard.innerHTML = `
          <div class="fade-in space-y-6">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-xs font-extrabold uppercase tracking-wider px-3 py-1 rounded-full bg-blue-50 text-cobalt">
                ${escapeHtml(listeningTask)}
              </span>
              <span class="text-xs font-semibold text-slateMuted">Listen first before unlocking text</span>
            </div>

            <div class="space-y-2">
              ${lesson.curriculum ? `<div class="rounded-xl border border-cobalt/15 bg-blue-50/50 px-4 py-3 space-y-1"><div class="text-[10px] font-extrabold uppercase tracking-wider text-cobalt">Training brief · ${escapeHtml(lesson.curriculum.unitCode || '')}</div><div class="font-bold text-ink">${escapeHtml(lesson.curriculum.objective || '')}</div><div class="text-xs text-slateMuted">Success evidence: ${escapeHtml(lesson.curriculum.evidence || '')}</div></div>` : ''}
              <p class="text-xs font-bold text-slateMuted">${escapeHtml(bl.contextEn)}</p>
              <h2 class="font-heading font-extrabold text-xl sm:text-2xl text-ink">
                ${escapeHtml(bl.questionEn)}
              </h2>
            </div>

            <!-- Blind Audio Box -->
            <div class="academy-audio p-5 rounded-2xl bg-paper border border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div class="space-y-1">
                <div class="text-xs font-bold uppercase tracking-wider text-emeraldSoft">Spanish audio</div>
                ${
                  state.step1TranscriptUnlocked
                    ? `<div class="text-lg font-extrabold text-ink">“${escapeHtml(bl.promptEs)}”</div>
                       <div class="text-xs text-slateMuted">${escapeHtml(bl.elisionNote)}</div>`
                    : `<div class="text-sm font-semibold text-slateMuted">Transcript hidden while you decode by ear.</div>`
                }
              </div>
              <div class="academy-play-controls flex items-center gap-2 shrink-0"><div class="academy-wave" aria-hidden="true"><i style="height:8px"></i><i style="height:36px"></i><i style="height:19px"></i><i style="height:24px"></i><i style="height:19px"></i><i style="height:11px"></i><i style="height:9px"></i><i style="height:8px"></i><i style="height:24px"></i><i style="height:19px"></i><i style="height:28px"></i><i style="height:32px"></i><i style="height:19px"></i><i style="height:36px"></i><i style="height:10px"></i><i style="height:26px"></i><i style="height:14px"></i><i style="height:11px"></i><i style="height:12px"></i><i style="height:12px"></i><i style="height:27px"></i><i style="height:10px"></i><i style="height:35px"></i><i style="height:24px"></i><i style="height:29px"></i><i style="height:31px"></i><i style="height:15px"></i><i style="height:24px"></i><i style="height:9px"></i><i style="height:9px"></i><i style="height:12px"></i><i style="height:18px"></i><i style="height:26px"></i><i style="height:15px"></i><i style="height:37px"></i><i style="height:13px"></i><i style="height:34px"></i><i style="height:23px"></i><i style="height:21px"></i><i style="height:20px"></i></div><progress id="academy-audio-progress" max="1" value="0" aria-label="Audio playback progress"></progress>
                <button type="button" onclick="playNativeAudio(decodeArg('${encodeArg(bl.promptEs)}'))"
                  class="px-4 py-3 rounded-xl bg-cobalt hover:bg-cobaltHover text-white text-xs sm:text-sm font-bold transition-colors">
                  <span aria-hidden="true">▶</span> Listen
                </button>
                ${
                  !state.step1TranscriptUnlocked
                    ? `<button type="button" onclick="unlockStage1Transcript()"
                        class="px-3.5 py-3 rounded-xl bg-white hover:bg-subtle border border-hairline text-xs font-bold text-ink transition-colors">
                        Show transcript
                      </button>`
                    : ''
                }
              </div>
            </div>

            <!-- Choices -->
            <div class="space-y-2.5">
              ${opts.map(opt => {
                const selected = state.step1Answer === opt;
                const isRight = normalizeText(opt) === normalizeText(bl.correct);
                const answerState = state.step1Submitted ? (isRight ? 'correct' : (selected ? 'incorrect' : 'neutral')) : (selected ? 'selected' : 'default');
                const marker = answerState === 'correct' ? '<span class="sr-only">Correct answer</span>' : answerState === 'incorrect' ? '<span class="sr-only">Your answer was incorrect</span>' : answerState === 'selected' ? '<span class="answer-marker answer-marker-selected">SELECTED</span>' : '';
                return `
                  <button type="button" aria-pressed="${selected}" data-answer-state="${answerState}"
                    data-stage1-choice="${opts.indexOf(opt)}" ${state.step1Submitted ? 'disabled' : ''}
                    class="answer-choice w-full text-left p-4 rounded-2xl border-2 transition-all text-sm sm:text-base">
                    <span class="answer-choice-copy">${escapeHtml(opt)}</span>${marker}
                  </button>
                `;
              }).join('')}
            </div>

            ${
              state.step1Submitted
                ? `<div class="p-4 rounded-2xl ${state.step1Correct ? 'bg-emeraldTint border border-emeraldSoft/40' : 'bg-amber-50 border border-amber-300'} text-sm text-ink space-y-1">
                    <div class="font-extrabold">${state.step1Correct ? 'Correct.' : 'Review the native phrasing:'}</div>
                    <div>${escapeHtml(bl.explanation)}</div>
                  </div>`
                : ''
            }
          </div>
        `;

        stageCard.querySelectorAll('[data-stage1-choice]').forEach(button => {
          button.addEventListener('click', () => {
            const index = Number(button.dataset.stage1Choice);
            if (Number.isInteger(index) && index >= 0 && index < opts.length) selectStage1Option(opts[index]);
          });
        });

        dockStatus.textContent = state.step1Submitted
          ? 'Ready for Stage 2.'
          : 'Listen to the 1.0x audio and pick the meaning.';
        primaryBtn.textContent = state.step1Submitted ? 'Next: Spoken Rhythm →' : 'Check Answer';
  }

  function renderPronunciation(state,lesson,stageCard,dockStatus,primaryBtn,{getPronunciationTarget,phase4Coach,escapeHtml}) {
        const ch = lesson.chunkDrill;
        const target = getPronunciationTarget(lesson);
        const phraseMode = ch.practiceMode || 'shadow';
        const phraseModeLabels = { shadow: 'Listen and shadow', recall: 'Retrieve from meaning', register: 'Register and context', contrast: 'Meaning contrast' };
        const phraseIsVisible = phraseMode !== 'recall' || state.step2PhraseRevealed;
        stageCard.innerHTML = `
          <div class="fade-in space-y-6">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-extrabold uppercase tracking-wider px-3 py-1 rounded-full bg-emeraldTint text-emeraldSoft">
                Stage 2 · ${escapeHtml(phraseModeLabels[phraseMode] || 'Phrase practice')}
              </span>
              <span class="text-xs font-semibold text-slateMuted">${phraseMode === 'recall' ? 'Retrieve first, then reveal' : phraseMode === 'register' ? 'Notice who you would say this to' : phraseMode === 'contrast' ? 'Notice the difference in meaning' : 'Practice natural rhythm and linking'}</span>
            </div>

            ${target.es ? `<section class="py-3 space-y-3" style="border-top:3px solid #F5B800">
              <div class="flex gap-6 border-b border-hairline">
                <button id="studio-speak-tab" type="button" onclick="switchSpeechStudio('speak')" class="pb-3 font-bold text-ink" style="border-bottom:3px solid #F5B800">Speak</button>
                ${target.en ? `<button id="studio-type-tab" type="button" onclick="switchSpeechStudio('type')" class="pb-3 font-bold text-ink" style="border-bottom:3px solid transparent">Type</button>` : ''}
              </div>
              <div id="studio-speak">
                <h2 class="font-heading font-black text-3xl sm:text-5xl leading-tight tracking-tight text-ink">${escapeHtml(target.es)}</h2>
                ${target.en ? `<p class="text-sm text-slateMuted">${escapeHtml(target.en)}</p>` : ''}
                <p class="phase4-coach">${escapeHtml(phase4Coach(target.es,lesson.level))}</p>
                <div class="phase4-model-control"><button type="button" aria-label="Listen to model" onclick="playShadowSentence()" class="phase4-listen">▶</button><div><strong>Listen to the model</strong><p class="phase4-muted">Repeat only this phrase.</p></div></div>
                <canvas id="studio-wave" class="hidden" width="600" height="42" style="width:100%;height:42px" aria-label="Live microphone waveform"></canvas>
                <button id="shadow-record" type="button" onclick="recordShadowSpeech()" class="phase4-primary">Start speaking</button>
                <div id="shadow-result" aria-live="polite" class="phase4-muted">Record and listen back. Check pronunciation when ready.</div>
              </div>
              <div id="studio-type" class="hidden space-y-4">
                <h2 class="font-heading font-black text-3xl leading-tight text-ink">${escapeHtml(target.en)}</h2>
                <p class="text-sm text-slateMuted">Quiet practice · Write the sentence in Spanish. This checks written recall, not pronunciation.</p>
                <textarea id="studio-written" lang="es" rows="3" class="w-full p-4 rounded-lg border border-hairline bg-paper text-ink" placeholder="Your Spanish response…"></textarea>
                <button type="button" onclick="checkStudioWritten()" class="px-5 py-3 rounded-lg font-bold" style="background:#F5B800;color:#0F172A">Check response</button>
                <p id="studio-written-result" class="text-sm text-ink" aria-live="polite"></p>
              </div>
            </section>` : `<section class="py-6 space-y-3" style="border-top:3px solid #F5B800"><h2 class="font-heading font-black text-2xl text-ink">Pronunciation practice</h2><p class="text-sm text-slateMuted">This lesson does not have a reliable single-speaker reference. Continue to practice the language patterns without recording both sides of the dialogue.</p></section>`}
            <details class="py-4 border-t border-hairline">
              <summary class="text-sm font-bold text-ink cursor-pointer">Phrase &amp; vocabulary support</summary>
              <div class="space-y-3 pt-4">
                <div class="text-xl font-bold text-ink">${phraseIsVisible ? escapeHtml(target.isolated ? target.es : ch.chunkEs) : 'Retrieve the Spanish phrase first'}</div>
                <div class="text-sm text-slateMuted">${escapeHtml(target.isolated ? target.en : ch.meaningEn)}</div>
                ${!phraseIsVisible ? '<button type="button" onclick="revealStage2Phrase()" class="text-sm font-bold text-ink">Reveal Spanish phrase</button>' : ''}
                ${(ch.vocabulary||[]).map(item=>'<div class="py-3 border-t border-hairline"><strong class="text-ink">'+escapeHtml(item.es)+'</strong><span class="text-sm text-slateMuted"> — '+escapeHtml(item.en)+'</span><p class="text-sm text-slateMuted mt-1">'+escapeHtml(item.usage)+'</p></div>').join('')}
              </div>
            </details>
          </div>
        `;

        dockStatus.textContent = target.es ? 'Repeat only the practice phrase above.' : 'Continue to language patterns.';
        primaryBtn.textContent = 'Continue to language patterns →';
  }

  function renderGrammar(state,lesson,tasks,idx,pd,stageCard,dockStatus,primaryBtn,escapeHtml) {
        const patternLabels = { transform: 'Pattern transformation', error_correction: 'Find and repair the error', register_shift: 'Change the register', completion: 'Complete the thought' };
        const patternTask = pd.labMode || patternLabels[pd.activityType || lesson.patternDrill?.activityType] || 'Pattern practice';
        // Untimed production practice.

        stageCard.innerHTML = `
          <section class="fade-in py-6 space-y-6" id="language-lab" style="border-top:3px solid #F5B800">
            <div class="compact-lab-kicker text-xs font-bold uppercase tracking-widest text-slateMuted">03 — Language Lab</div><div class="compact-lab-heading flex justify-between items-center"><h2 class="text-2xl font-black text-ink">${escapeHtml(pd.labMode||'Transform the sentence')}</h2><span class="text-sm font-bold text-slateMuted">${idx+1} / ${tasks.length}</span></div><div class="compact-lab-progress flex gap-2" aria-hidden="true">${tasks.map((_,i)=>`<div class="h-1.5 flex-1 rounded-full" style="background:${i<=idx?'#F5B800':'#CBD5E1'}"></div>`).join('')}</div>
            ${pd.baseEs?`<div class="p-5 rounded-lg lab-base" style="background:#0F172A;color:white"><div class="text-xs uppercase tracking-widest mb-2" style="color:#F5B800">Base structure</div><h2 class="font-heading font-black text-3xl sm:text-4xl leading-tight" style="color:white">${escapeHtml(pd.baseEs)}</h2></div>`:''}
            <div class="py-4 border-y border-hairline"><div class="text-xs font-bold uppercase tracking-widest text-slateMuted mb-2">${escapeHtml(patternTask)}</div><p class="text-lg font-bold text-ink">${escapeHtml(pd.cueEn)}</p></div>
            <label class="block text-sm font-bold text-ink" for="pattern-response">Your Spanish response</label>
            <textarea id="pattern-response" rows="${['A1','A2'].includes(lesson.level||state.selectedLevel)?1:2}" lang="es" autocomplete="off" spellcheck="false" ${state.step3Submitted?'disabled':''} oninput="state.step3Answer=this.value;saveActiveSession()" class="w-full p-4 rounded-lg border border-hairline bg-paper text-ink text-lg" placeholder="Type in Spanish…">${escapeHtml(state.step3Answer||'')}</textarea>
            ${state.step3Submitted ? `<section class="pt-5 space-y-4 border-t border-hairline" aria-live="polite"><div class="text-xs font-bold uppercase tracking-widest text-slateMuted">Written assessment</div><div class="flex items-baseline gap-3"><strong class="text-5xl font-black text-ink">${state.labResults?.[idx]??(state.step3Correct?100:0)}<span class="text-lg text-slateMuted">/100</span></strong><span class="font-bold text-ink">${state.step3Correct?'Correct':'Review the model'}</span></div><div class="h-2 rounded-full bg-slate-200 overflow-hidden"><div class="h-full" style="background:#F5B800;width:${state.labResults?.[idx]??(state.step3Correct?100:0)}%"></div></div><div><div class="text-xs uppercase tracking-widest text-slateMuted">Model response</div><p class="text-xl font-bold text-ink">${escapeHtml(state.labFeedback?.correction||pd.correct)}</p></div><p class="text-sm text-ink">${escapeHtml(state.labFeedback?.feedback||pd.explanation||'')}</p>${state.labFeedback?`<div class="grid grid-cols-2 gap-2 text-sm">${[['Task completion','task'],['Grammar','grammar'],['Construction','construction'],['Spelling','spelling']].map(([label,key])=>`<div>${label}: <strong>${state.labFeedback[key]}/100</strong></div>`).join('')}</div>`:''}<button type="button" class="text-sm font-bold underline text-ink" onclick="state.step3Submitted=false;state.step3Answer=null;state.step3Correct=false;saveActiveSession();renderLessonStep()">Try this transformation again</button>${idx===tasks.length-1?`<div class="border-t border-hairline pt-4"><div class="text-xs uppercase tracking-widest text-slateMuted">Language Lab summary</div><strong class="text-3xl text-ink">${Math.round((state.labResults||[]).reduce((a,b)=>a+b,0)/tasks.length)}/100</strong><p class="text-sm text-slateMuted">Latest attempt average across ${tasks.length} exercises. First attempt average: ${Math.round((state.labFirstResults||[]).reduce((a,b)=>a+b,0)/tasks.length)}/100.</p></div>`:''}</section>` : `<details class="py-3 border-t border-hairline" ontoggle="if(this.open)p7MarkHelp('grammar',${idx})"><summary class="text-sm font-bold text-ink cursor-pointer">Grammar help</summary><p class="text-sm text-slateMuted mt-2">${escapeHtml(pd.promptEn)} ${escapeHtml(pd.grammarNote||'')}</p></details>`}
          </section>
        `;
        dockStatus.textContent = state.step3Submitted ? 'Response checked. Retry or continue.' : (pd.labMode==='Guided construction'?'Complete the sentence.':pd.labMode==='Independent recall'?'Recall the sentence without the model.':'Apply the requested change.');
        primaryBtn.textContent = state.step3Submitted ? (idx+1<tasks.length?'Next transformation →':'Continue training →') : 'Check response';
  }

  function renderSpeechStudioMode(document,mode) {
      for(const name of ['speak','type']){document.getElementById('studio-'+name)?.classList.toggle('hidden',name!==mode);const tab=document.getElementById('studio-'+name+'-tab');if(tab){tab.style.borderBottomColor=name===mode?'#F5B800':'transparent';tab.setAttribute('aria-selected',String(name===mode));}}
      const button=document.getElementById('shadow-record'),result=document.getElementById('shadow-result'),wave=document.getElementById('studio-wave');
      if(button){button.disabled=false;button.textContent='Start speaking';}
      if(result)result.textContent='Listen to the model, then record your phrase. Checking the recording is optional.';
      wave?.classList.add('hidden');
  }

  root.NahtiveLessonView = Object.freeze({
    renderAllowance,
    renderSentenceTraining,
    setLessonSpeakingPhase,
    renderGuidedSpeakingPractice,
    renderFocusedSpeakingResult,
    renderHeader,
    renderReading,
    renderListening,
    renderPronunciation,
    renderGrammar,
    renderSpeechStudioMode
  });
})(globalThis);
