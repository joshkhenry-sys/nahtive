'use strict';
// Install a focused, Android-only lesson presentation without changing answers,
// scoring, curriculum, audio, or assessment requests. Run on working www build.
const fs=require('node:fs');
const path=require('node:path');
const marker='id="nahtive-focused-lessons-v1"';
const css=`<style id="nahtive-focused-lessons-v1">
html.nahtive-native:has(#view-lesson:not(.hidden)),html.nahtive-native:has(#view-lesson:not(.hidden)) body{height:100%;overflow:hidden!important;}
html.nahtive-native #view-lesson:not(.hidden){display:flex!important;flex-direction:column!important;height:var(--native-focus-height,100dvh)!important;min-height:0!important;max-height:none!important;flex:0 0 auto!important;overflow:hidden!important;background:#faf8f5!important;box-sizing:border-box!important;}
html.nahtive-native #view-lesson:not(.hidden)>header{position:relative!important;top:auto!important;flex:0 0 auto!important;gap:10px!important;padding:calc(8px + env(safe-area-inset-top,0px)) 16px 10px!important;background:#faf8f5!important;}
html.nahtive-native #view-lesson>header>button{min-height:44px!important;}
html.nahtive-native #view-lesson #lesson-activity-markers{display:none!important;}
html.nahtive-native #view-lesson>main{flex:1 1 0!important;min-height:0!important;display:block!important;overflow-y:auto!important;overscroll-behavior-y:contain;-webkit-overflow-scrolling:touch;scrollbar-width:thin;overflow-x:hidden!important;padding:16px 18px 20px!important;background:#faf8f5!important;scroll-padding-bottom:20px;}
html.nahtive-native #view-lesson>footer{position:relative!important;bottom:auto!important;flex:0 0 auto!important;padding:9px 18px calc(9px + env(safe-area-inset-bottom,0px))!important;background:white!important;}
html.nahtive-native #view-lesson>footer>div{display:flex!important;flex-direction:column!important;gap:6px!important;}
html.nahtive-native #view-lesson #lesson-dock-status{font-size:12px!important;line-height:1.35!important;text-align:center;}
html.nahtive-native #view-lesson #lesson-dock-status:empty{display:none!important;}
html.nahtive-native #view-lesson #lesson-primary-btn{min-height:49px!important;width:100%!important;padding:12px 14px!important;font-size:15px!important;border-radius:12px!important;}
html.nahtive-native #view-lesson #lesson-stage-card{width:100%!important;max-width:100%!important;margin:0!important;padding:0!important;min-width:0;background:transparent!important;}
html.nahtive-native #view-lesson #lesson-stage-card [hidden]{display:none!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-focus-hidden{display:none!important;}
html.nahtive-native #view-lesson #lesson-stage-card .fade-in{animation:none!important;}
html.nahtive-native #view-lesson #lesson-stage-card :is(.fade-in,#studio-speak,#studio-type,#language-lab,#live-conversation-panel){display:flex;flex-direction:column;gap:12px!important;min-width:0;}
html.nahtive-native #view-lesson #lesson-stage-card :is(.fade-in,#studio-speak,#studio-type,#language-lab,#live-conversation-panel)>.hidden{display:none!important;}
html.nahtive-native #view-lesson #lesson-stage-card :is(#studio-speak,#studio-type).hidden{display:none!important;}
html.nahtive-native #view-lesson #lesson-stage-card :is(.fade-in,#studio-speak,#studio-type,#language-lab,#live-conversation-panel)>*{margin-top:0!important;margin-bottom:0!important;min-width:0;}
html.nahtive-native #view-lesson #lesson-stage-card h2{font-size:clamp(22px,5.8vw,29px)!important;line-height:1.22!important;letter-spacing:-.025em!important;overflow-wrap:anywhere;}
html.nahtive-native #view-lesson #lesson-stage-card h3{font-size:19px!important;line-height:1.25!important;}
html.nahtive-native #view-lesson #lesson-stage-card p{line-height:1.48!important;}
html.nahtive-native #view-lesson #lesson-stage-card .academy-audio{padding:12px!important;gap:8px!important;border-radius:12px!important;}
html.nahtive-native #view-lesson #lesson-stage-card .academy-play-controls{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:7px!important;width:100%!important;max-width:none!important;}
html.nahtive-native #view-lesson #lesson-stage-card .academy-wave{height:27px!important;min-height:0!important;padding:0!important;overflow:hidden!important;}
html.nahtive-native #view-lesson #lesson-stage-card .academy-wave i{max-height:24px!important;}
html.nahtive-native #view-lesson #lesson-stage-card .academy-play-controls progress{height:4px!important;margin:0!important;}
html.nahtive-native #view-lesson #lesson-stage-card .academy-play-controls button{min-height:44px!important;padding:9px 7px!important;font-size:12px!important;white-space:normal!important;}
html.nahtive-native #view-lesson #lesson-stage-card :is(.answer-choice,.skill-check-option){min-height:46px!important;padding:10px 13px!important;font-size:14px!important;line-height:1.35!important;border-radius:9px!important;}
html.nahtive-native #view-lesson #lesson-stage-card .answer-choice + .answer-choice{margin-top:6px!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-focus-details{border:0!important;border-top:1px solid #dcd8d0!important;border-radius:0!important;margin:0!important;padding:0!important;min-width:0;max-width:100%;}
html.nahtive-native #view-lesson #lesson-stage-card .native-focus-details>summary{cursor:pointer;min-height:42px;padding:11px 2px;box-sizing:border-box;font-size:13px!important;font-weight:700;color:#0b1d36!important;line-height:1.35;}
html.nahtive-native #view-lesson #lesson-stage-card .native-focus-detail-content{display:flex;flex-direction:column;gap:9px!important;padding:0 0 8px;min-width:0;}
html.nahtive-native #view-lesson #lesson-stage-card .academy-audio .native-focus-details{border-color:#41536a!important;}
html.nahtive-native #view-lesson #lesson-stage-card .academy-audio .native-focus-details>summary{color:#f5b800!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-focus-detail-content>*{margin:0!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-focus-audio-summary{font-size:12px!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-focus-compact{padding:11px 12px!important;gap:8px!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-focus-studio{padding:0!important;border-top:0!important;display:flex;flex-direction:column;gap:12px!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-focus-studio>*{margin:0!important;}
html.nahtive-native #view-lesson #lesson-stage-card :is(#studio-speak-tab,#studio-type-tab){min-height:44px!important;padding:5px 0!important;}
html.nahtive-native #view-lesson #lesson-stage-card #studio-wave{height:42px!important;max-height:42px!important;display:block;}
html.nahtive-native #view-lesson #lesson-stage-card #shadow-record{min-height:48px!important;padding:10px 16px!important;}
html.nahtive-native #view-lesson #lesson-stage-card #shadow-result{padding-top:9px!important;line-height:1.4!important;}
html.nahtive-native #view-lesson #lesson-stage-card #shadow-result:empty{display:none!important;}
html.nahtive-native #view-lesson #lesson-stage-card #studio-speak .native-focus-listen{padding:6px 0!important;gap:12px!important;}
html.nahtive-native #view-lesson #lesson-stage-card .speech-feedback-top{padding:4px 0 9px!important;gap:10px!important;}
html.nahtive-native #view-lesson #lesson-stage-card .speech-ring{width:66px!important;height:66px!important;flex-basis:66px!important;}
html.nahtive-native #view-lesson #lesson-stage-card .speech-ring strong{font-size:23px!important;}
html.nahtive-native #view-lesson #lesson-stage-card .speech-ring small{font-size:7px!important;}
html.nahtive-native #view-lesson #lesson-stage-card .speech-kicker{display:none!important;}
html.nahtive-native #view-lesson #lesson-stage-card #language-lab{padding:0!important;border-top:0!important;background:transparent!important;}
html.nahtive-native #view-lesson #lesson-stage-card #language-lab .lab-base{padding:13px!important;border-radius:10px!important;}
html.nahtive-native #view-lesson #lesson-stage-card #language-lab .lab-base h2{font-size:25px!important;}
html.nahtive-native #view-lesson #lesson-stage-card #language-lab .native-focus-cue{padding:8px 0!important;}
html.nahtive-native #view-lesson #lesson-stage-card #language-lab #pattern-response{margin:0!important;min-height:80px!important;font-size:16px!important;padding:10px!important;}
html.nahtive-native #view-lesson #lesson-stage-card #language-lab .native-focus-assessment{padding:8px 0 0!important;}
html.nahtive-native #view-lesson #lesson-stage-card .reading-passage{padding:12px!important;font-size:16px!important;line-height:1.6!important;margin:9px 0!important;border-left-width:3px!important;}
html.nahtive-native #view-lesson #lesson-stage-card .reading-question{font-size:18px!important;line-height:1.4!important;}
html.nahtive-native #view-lesson #lesson-stage-card .reading-options{gap:6px!important;margin:9px 0!important;}
html.nahtive-native #view-lesson #lesson-stage-card .assembly-label{margin:0!important;font-size:11px!important;line-height:1.3;}
html.nahtive-native #view-lesson #lesson-stage-card .assembly-response{min-height:65px!important;padding:9px!important;border-radius:10px!important;gap:6px!important;}
html.nahtive-native #view-lesson #lesson-stage-card .assembly-pool{gap:6px!important;}
html.nahtive-native #view-lesson #lesson-stage-card :is(.assembly-pool,.assembly-response) button{min-height:44px!important;padding:8px 10px!important;font-size:14px!important;line-height:1.25!important;}
html.nahtive-native #view-lesson #lesson-stage-card #live-conversation-panel{padding:11px 0!important;background:transparent!important;border:0!important;box-shadow:none!important;}
html.nahtive-native #view-lesson #lesson-stage-card #live-conversation-transcript{max-height:220px!important;overflow-y:auto!important;overscroll-behavior:contain;}
html.nahtive-native #view-lesson #lesson-stage-card #live-conversation-panel .native-focus-hidden{display:none!important;}
html.nahtive-native #view-lesson #lesson-stage-card #live-conversation-status{font-size:14px!important;line-height:1.45!important;}
html.nahtive-native #view-lesson #lesson-stage-card .native-focus-conversation-result{padding:8px 0!important;margin:0!important;}
html.nahtive-native #view-lesson #lesson-stage-card :is(button[onclick="resetStage4Tiles()"],button[onclick="resetStage4Tiles();"]){min-height:44px!important;}
</style>`;
const runtime=`
    // Android focus mode. Only presentation is changed; the original renderer
    // still runs for every task and retains all answer handlers and state.
    let nativeFocusLastKey = '';
    const nativeFocusProcessed = new WeakSet();
    function nativeFocusViewport(){
      const view=document.getElementById('view-lesson');
      if(!view||view.classList.contains('hidden'))return;
      const vp=window.visualViewport;
      if(vp && Math.abs(vp.scale-1)<0.01){
        view.style.setProperty('--native-focus-height',Math.round(vp.height)+'px');
        const focused=document.activeElement;
        if(focused && view.contains(focused) && /^(TEXTAREA|INPUT)$/.test(focused.tagName))requestAnimationFrame(()=>{if(document.activeElement===focused)focused.scrollIntoView({block:'nearest',behavior:'auto'});});
      }
    }
    window.visualViewport?.addEventListener('resize',nativeFocusViewport);
    window.addEventListener('resize',nativeFocusViewport);
    function nativeFocusHide(node){if(node)node.classList.add('native-focus-hidden');}
    function nativeFocusFold(label,nodes){
      nodes=nodes.filter(Boolean);
      const first=nodes[0];
      if(!first||!first.parentElement||nodes.some(n=>n.parentElement!==first.parentElement))return null;
      const detail=document.createElement('details');detail.className='native-focus-details';
      const title=document.createElement('summary');title.textContent=label;
      const content=document.createElement('div');content.className='native-focus-detail-content';
      first.before(detail);detail.append(title,content);for(const node of nodes)content.append(node);
      return detail;
    }
    function nativeFocusTextMatches(parent,selector,prefix){
      return [...parent.querySelectorAll(selector)].find(el=>el.textContent.trim().startsWith(prefix));
    }
    function nativeFocusSpeechDetails(result){
      if(!result||result.querySelector('.native-focus-details'))return;
      const box=result.querySelector('.speech-feedback');if(!box)return;
      const extras=[box.querySelector('.speech-metrics'),box.querySelector('.speech-focus'),box.querySelector('.speech-details')];
      nativeFocusFold('Pronunciation breakdown & practice tips',extras);
      requestAnimationFrame(()=>{if(result.isConnected)box.querySelector('.speech-feedback-top')?.scrollIntoView({block:'nearest',behavior:'auto'});});
    }
    function nativeFocusConversationActive(){
      const stage=document.getElementById('lesson-stage-card');if(!stage)return;
      nativeFocusHide(stage.querySelector('.native-focus-conversation-result'));
      const scenario=stage.querySelector('[data-native-situation]');if(scenario)scenario.open=true;
    }
    function nativeFocusAfterRender(){
      const stage=document.getElementById('lesson-stage-card');
      const view=document.getElementById('view-lesson');
      if(!stage||!view||!state.activeLesson)return;
      nativeFocusViewport();
      const main=view.querySelector('main');
      const checked=state.step===1?state.step1Submitted:state.step===3?state.step3Submitted:state.step===6?state.readingSubmitted:state.step===4?state.step4Checked:state.step===5?!!state.step5FeedbackHtml:false;
      const key=[state.activeLesson.id,state.step,state.labIndex||0,state.readingIndex||0,checked?'review':'task'].join('|');
      if(key!==nativeFocusLastKey){nativeFocusLastKey=key;if(main)main.scrollTop=0;requestAnimationFrame(()=>{if(main&&nativeFocusLastKey===key)main.scrollTop=0;});}
      const root=stage.firstElementChild;
      if(!root||nativeFocusProcessed.has(root))return;
      nativeFocusProcessed.add(root);
      const dock=document.getElementById('lesson-dock-status');
      const idle=['Ready for Stage 2.','Listen to the 1.0x audio and pick the meaning.','Repeat only the practice phrase above.','Continue to language patterns.','Response checked. Retry or continue.','Complete the sentence.','Recall the sentence without the model.','Apply the requested change.','Read the passage and choose an answer.','Reading check complete.','Sentence locked in.','Assemble the phrase, then check your syntax.','Use the microphone for a real conversation. Typed replies do not count.'];
      if(dock && idle.includes(dock.textContent.trim()))dock.textContent='';
      if(state.step===1){
        const top=root.firstElementChild;
        if(top?.children.length>1)nativeFocusHide(top.children[1]);
        const brief=root.querySelector('[class*="bg-blue-50/50"]');
        if(brief){const d=nativeFocusFold('Lesson objective',[brief]);if(d)root.append(d);}
        const audio=root.querySelector('.academy-audio');
        const info=audio?.firstElementChild;
        if(info&&!state.step1TranscriptUnlocked){
          const p=nativeFocusTextMatches(info,'div','Transcript hidden while');nativeFocusHide(p);
        }
        if(info&&state.step1Submitted){
          nativeFocusFold('Replay or read transcript',[audio]);
          for(const b of stage.querySelectorAll('.answer-choice[data-answer-state="neutral"]'))nativeFocusHide(b);
        }
      }else if(state.step===2){
        const top=root.firstElementChild;
        if(top?.children.length>1)nativeFocusHide(top.children[1]);
        const speak=stage.querySelector('#studio-speak');
        if(speak){
          const studio=speak.parentElement;studio.classList.add('native-focus-studio');
          nativeFocusHide(nativeFocusTextMatches(studio,'div','02 — Pronunciation Studio'));
          const explain=[...speak.querySelectorAll(':scope > p')].find(p=>/^Practice (this one speaker|the model phrase)/.test(p.textContent.trim()));
          if(explain)explain.textContent='Repeat only this phrase.';
          const listen=speak.querySelector('button[onclick="playShadowSentence()"]')?.parentElement;
          if(listen){listen.classList.add('native-focus-listen');const label=listen.querySelector('.tracking-widest');if(label)label.textContent='Listen to the model';nativeFocusHide(nativeFocusTextMatches(listen,'div','Hear your practice phrase'));}
          nativeFocusHide(nativeFocusTextMatches(speak,'div','YOUR TURN'));
          const result=speak.querySelector('#shadow-result');
          if(result?.textContent.trim()==='Listen to the model, then repeat only the Spanish phrase above.')result.textContent='';
        }
      }else if(state.step===3){
        const lab=stage.querySelector('#language-lab');if(!lab)return;
        nativeFocusHide(nativeFocusTextMatches(lab,'div','03 — Language Lab'));
        const input=lab.querySelector('#pattern-response');
        const label=lab.querySelector('label[for="pattern-response"]');
        const base=lab.querySelector('.lab-base');
        const cue=lab.querySelector(':scope > .border-y');
        if(cue){
          cue.classList.add('native-focus-cue');
          const cueLabel=cue.firstElementChild,title=lab.querySelector('h2');
          if(cueLabel&&title&&cueLabel.textContent.trim()===title.textContent.trim())nativeFocusHide(cueLabel);
        }
        if(state.step3Submitted){
          nativeFocusFold('Review your prompt and response',[base,cue,label,input]);
          const feedback=lab.querySelector('section[aria-live="polite"]');
          if(feedback){
            feedback.classList.add('native-focus-assessment');
            const metrics=feedback.querySelector(':scope > .grid.grid-cols-2');
            const total=feedback.querySelector(':scope > .border-t');
            nativeFocusFold('Writing score breakdown',[metrics]);
            nativeFocusFold('Language lab summary',[total]);
          }
        }
      }else if(state.step===6){
        nativeFocusHide(nativeFocusTextMatches(stage,'p','READING COMPREHENSION'));
        if(state.readingSubmitted){
          nativeFocusFold('Read passage again',[stage.querySelector('.reading-passage')]);
          for(const b of stage.querySelectorAll('.reading-options button[data-answer-state="neutral"]'))nativeFocusHide(b);
        }
      }else if(state.step===4){
        const instruction=nativeFocusTextMatches(root,'p','Rebuild the response by arranging')||nativeFocusTextMatches(root,'p','Tap the word blocks in order');
        if(instruction)instruction.textContent='Tap the blocks in order.';
      }else if(state.step===5){
        const header=root.firstElementChild;if(header?.children.length>1)nativeFocusHide(header.children[1]);
        // Keep the existing start/end buttons in the DOM for the live-session
        // code, but expose a single equivalent action in the persistent dock.
        const panel=stage.querySelector('#live-conversation-panel');
        if(!panel)return;
        nativeFocusHide(panel.querySelector('#live-conversation-start')?.parentElement);
        nativeFocusHide(nativeFocusTextMatches(panel,'div','06 / Independent performance'));
        nativeFocusHide(nativeFocusTextMatches(panel,'h3','Speak naturally.'));
        const transcript=panel.querySelector('details');
        if(transcript){transcript.open=false;transcript.classList.add('native-focus-details');transcript.addEventListener('toggle',()=>{if(transcript.open){const box=transcript.querySelector('#live-conversation-transcript');if(box)box.scrollTop=box.scrollHeight;}});}
        const parts=[...root.children];
        const situation=parts.find(el=>el.firstElementChild?.textContent.trim()==='Real-World Situation');
        const opening=parts.find(el=>el.firstElementChild?.textContent.trim().startsWith('Useful opening phrase'));
        if(situation)situation.classList.add('native-focus-compact');
        if(opening){opening.classList.add('native-focus-compact');nativeFocusFold('Need a phrase to get started?',[opening]);}
        const assessment=panel.nextElementSibling;
        if(assessment){
          if(!state.step5FeedbackHtml)nativeFocusHide(assessment);
          else{
            assessment.classList.add('native-focus-conversation-result');
            // Prioritize the actual score, short result, and next focus. Extra
            // evidence stays accessible, including the assessment basis.
            const feedback=assessment.querySelector('.space-y-3');
            if(feedback){
              const extras=[...feedback.children].filter(el=>/^(What worked|Evidence from your spoken turns|Skills showing beyond this lesson level)/.test(el.textContent.trim())||el.matches('p.text-xs'));
              nativeFocusFold('Detailed conversation feedback',extras);
            }
            if(situation){const d=nativeFocusFold('Review the situation',[situation]);if(d)d.dataset.nativeSituation='true';}
            header.after(assessment);
          }
        }
      }
    }
    function renderLessonStep(){
      const result=renderLessonStepBase();
      try{nativeFocusAfterRender();}catch(error){console.warn('Ñahtive lesson presentation update skipped:',error);}
      return result;
    }
    function renderLessonStepBase() {`;
function one(s,from,to,label){
  if(!s.includes(from)||s.indexOf(from)!==s.lastIndexOf(from))throw new Error('Expected one '+label+'; no changes made.');
  return s.replace(from,()=>to);
}
function transform(source){
  if(source.includes(marker))return source;
  if(!source.includes('id="nahtive-mobile-shell-v1"'))throw new Error('Install the Android app shell first.');
  let s=one(source,'</head>',css+'\n</head>','head');
  s=one(s,'function renderLessonStep() {',runtime.trimStart(),'lesson renderer');
  const speech="result.querySelectorAll('.speech-word-audio').forEach((b,i)=>b.onclick=()=>playNativeAudio(String(focus[i].word)));";
  s=one(s,speech,speech+"\n        try{nativeFocusSpeechDetails(result);}catch(error){console.warn('Score detail layout skipped:',error);}",'speech results');
  s=one(s,'function startLesson(lessonId) {','function startLesson(lessonId) {\n      nativeFocusLastKey=\'\';','lesson entry');
  s=one(s,'function exitLessonToHome() {','function exitLessonToHome() {\n      nativeFocusLastKey=\'\';','lesson exit');
  const newConversation="if (!practiceMode) { state.step5RetrySession = null; state.step5Passed = false; state.step5LiveTranscript = ''; state.step5ScorePct = 0; state.step5FeedbackHtml = ''; saveActiveSession(); }";
  s=one(s,newConversation,newConversation+"\n        if(!practiceMode)try{nativeFocusConversationActive();}catch(error){console.warn('Conversation presentation update skipped:',error);}",'conversation entry');
  const completion="document.getElementById('lesson-dock-status').textContent = completionSyncFailed ?";
  s=one(s,completion,"document.querySelector('#view-lesson>main')?.scrollTo({top:0,behavior:'auto'});\n      nativeFocusLastKey='';\n      "+completion,'lesson completion');
  return s;
}
if(require.main===module){
  const root=process.cwd(),file=path.join(root,'www','index.html'),backup=path.join(root,'.nahtive-lesson-focus-backup.html');
  if(!fs.existsSync(path.join(root,'capacitor.config.json'))||!fs.existsSync(path.join(root,'android'))||!fs.existsSync(file))throw new Error('Run this in the existing Ñahtive Android project folder.');
  const source=fs.readFileSync(file,'utf8');
  if(source.includes(marker)){console.log('Focused lesson mode already installed.');process.exit(0);}
  if(!source.includes('SocialLogin')||!source.includes('signInWithIdToken'))throw new Error('Native Google sign-in not detected. Nothing changed.');
  const out=transform(source);
  if(!fs.existsSync(backup))fs.writeFileSync(backup,source,{flag:'wx'});
  const temp=file+'.mobile-tmp';fs.writeFileSync(temp,out);fs.renameSync(temp,file);
  console.log('Focused lesson mode installed. Exercises and scoring are unchanged.');
}
module.exports={transform};
