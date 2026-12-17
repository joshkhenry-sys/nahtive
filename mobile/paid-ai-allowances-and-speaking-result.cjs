'use strict';
const fs=require('node:fs'),path=require('node:path');
const marker='id="nahtive-speaking-result-v2"';
const css=`<style id="nahtive-speaking-result-v2">
#view-lesson #lesson-stage-card .speaking-result{display:flex;flex-direction:column;gap:17px!important;padding:4px 0!important;max-width:640px;margin:0 auto!important;}
#view-lesson #lesson-stage-card .speaking-result>*{margin:0!important;min-width:0;}
#view-lesson #lesson-stage-card .speaking-result-heading{background:#0b1d36!important;color:#fff!important;border-radius:17px;padding:22px 20px;display:flex;gap:19px;align-items:center;}
#view-lesson #lesson-stage-card .speaking-result-score{flex:0 0 auto;display:grid;place-items:center;width:96px;height:96px;border-radius:50%;border:5px solid #f5b800;background:#132944!important;color:#fff!important;text-align:center;line-height:1;}
#view-lesson #lesson-stage-card .speaking-result-score strong{color:#fff!important;font-size:37px!important;line-height:1;font-weight:850;display:block;}
#view-lesson #lesson-stage-card .speaking-result-score small{color:#bdc9d8!important;font-size:11px;font-weight:700;display:block;margin-top:5px;}
#view-lesson #lesson-stage-card .speaking-result-heading h2{font-size:clamp(21px,5.5vw,29px)!important;line-height:1.17!important;color:#fff!important;font-weight:800!important;margin:0 0 5px!important;}
#view-lesson #lesson-stage-card .speaking-result-heading p{font-size:13.5px!important;color:#cbd5e1!important;line-height:1.45!important;margin:0!important;}
#view-lesson #lesson-stage-card .speaking-result-focus{border-left:3px solid #f5b800;padding:3px 0 3px 14px;}
#view-lesson #lesson-stage-card .speaking-result-focus h3{font-size:15px!important;line-height:1.35!important;font-weight:800!important;color:#0f172a!important;margin:0 0 6px!important;}
#view-lesson #lesson-stage-card .speaking-result-focus p{font-size:17px!important;line-height:1.5!important;color:#0f172a!important;margin:0!important;}
#view-lesson #lesson-stage-card .speaking-result-details{border-top:1px solid #d8dce0!important;padding:0!important;min-width:0;}
#view-lesson #lesson-stage-card .speaking-result-details>summary{min-height:48px;box-sizing:border-box;padding:13px 0;color:#0f172a!important;font-size:15px!important;font-weight:750;cursor:pointer;line-height:1.45;}
#view-lesson #lesson-stage-card .speaking-result-details>div{padding:0 0 12px;display:flex;flex-direction:column;gap:12px;overflow-wrap:anywhere;}
#view-lesson #lesson-stage-card .speaking-result-details p,#view-lesson #lesson-stage-card .speaking-result-details li{font-size:14px!important;line-height:1.55!important;}
#view-lesson #lesson-stage-card .speaking-result-transcript{max-height:320px;overflow-y:auto;overscroll-behavior:contain;}
#view-lesson #lesson-stage-card .speaking-result-transcript>div{padding:9px 10px;background:#f1f5f9;color:#0f172a;border-radius:7px;}
#view-lesson #lesson-stage-card .speaking-result-transcript>div strong{display:block;font-size:11px;color:#536174;margin-bottom:4px;}
#view-lesson #lesson-stage-card .speaking-result-transcript>div p{margin:0;}
#view-lesson #lesson-stage-card .speaking-result-note{font-size:13px!important;color:#536174!important;line-height:1.5!important;}
html.nahtive-native #view-lesson #lesson-stage-card .speaking-result{padding:3px 0!important;gap:15px!important;}
@media(max-width:350px){#view-lesson #lesson-stage-card .speaking-result-heading{padding:17px 14px;gap:12px;}#view-lesson #lesson-stage-card .speaking-result-score{width:82px;height:82px;}#view-lesson #lesson-stage-card .speaking-result-score strong{font-size:31px!important;}}
</style>`;

// This renderer is injected into the existing application. The saved feedback
// HTML already escapes model output; separate its useful portions using the DOM.
function renderFocusedSpeakingResult(stage,primary,dock,replay){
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

async function paidAIRequestError(error,fallback){
  let detail=null;
  try{detail=await error?.context?.json();}catch(_e){}
  const e=new Error(detail?.error||error?.message||fallback);
  e.code=detail?.code||'';
  return e;
}
function one(s,from,to,label){
  if(!s.includes(from)||s.indexOf(from)!==s.lastIndexOf(from))throw new Error('Expected one '+label+'; no changes made.');
  return s.replace(from,()=>to);
}
function transform(source){
  if(source.includes(marker))return source;
  const native=source.includes('id="nahtive-focused-lessons-v1"');
  let s=one(source,'</head>',css+'\n</head>','head');
  const helpers=[renderFocusedSpeakingResult,paidAIRequestError].map(String).join('\n');
  const renderAnchor=native?'function renderLessonStepBase() {':'function renderLessonStep() {';
  s=one(s,renderAnchor,helpers+'\n    '+renderAnchor,'lesson render helpers');
  if(native)s=one(s,'nativeFocusProcessed.add(root);',"nativeFocusProcessed.add(root);\n      if(root.classList.contains('speaking-result'))return;",'native result isolation');
  s=one(s,"else if (state.step === 5) {\n        const opi = lesson._activeOpi || lesson.opiScenario;","else if (state.step === 5) {\n        if(renderFocusedSpeakingResult(stageCard,primaryBtn,dockStatus,replayBtn))return;\n        const opi = lesson._activeOpi || lesson.opiScenario;",'speaking result render');

  // The timer protects ordinary app sessions; the server independently limits
  // session creation. A modified client cannot use the timer as an entitlement.
  s=one(s,"        await pc.setRemoteDescription({ type: 'answer', sdp: result.data.sdp });","        await pc.setRemoteDescription({ type: 'answer', sdp: result.data.sdp });\n        activeSession.usageTimer=setTimeout(()=>{if(liveVoiceSession===activeSession&&!activeSession.closing)void endLiveConversation();},Math.max(30,Math.min(600,Number(result.data.sessionMaxSeconds)||240))*1000);",'conversation timer');
  s=one(s,"      session.closing = true;","      session.closing = true;\n      clearTimeout(session.usageTimer);",'conversation timer cleanup');
  s=one(s,'if(liveVoiceSession){const session=liveVoiceSession;liveVoiceSession=null;Object.values(session.transcriptTimers||{})','if(liveVoiceSession){const session=liveVoiceSession;liveVoiceSession=null;clearTimeout(session.usageTimer);Object.values(session.transcriptTimers||{})','account switch timer cleanup');

  // Expose the server's actionable quota errors rather than generic failures.
  s=one(s,"if(error||!Number.isFinite(data?.score))throw Error('Assessment unavailable');","if(error)throw await paidAIRequestError(error,'Assessment unavailable');if(!Number.isFinite(data?.score))throw Error('Assessment unavailable');",'writing quota message');
  s=one(s,"}catch(e){status.textContent='Assessment unavailable. Your answer is saved; check again.';btn.disabled=false;return;}","}catch(e){status.textContent=e.code==='ai_daily_limit'?e.message+' Your answer is retained.':'Assessment unavailable. Your answer is saved; check again.';btn.disabled=false;return;}",'writing error display');
  s=one(s,"if(error||typeof data?.feedback!=='string')throw Error('Assessment unavailable');","if(error)throw await paidAIRequestError(error,'Assessment unavailable');if(typeof data?.feedback!=='string')throw Error('Assessment unavailable');",'written assessment message');
  s=one(s,"}catch(e){status.textContent='Assessment unavailable. Your answer is retained; please retry.';}finally{button.disabled=false;}","}catch(e){status.textContent=e.code==='ai_daily_limit'?e.message+' Your answer is retained.':'Assessment unavailable. Your answer is retained; please retry.';}finally{button.disabled=false;}",'written limit display');
  s=one(s,"state.step5FeedbackHtml = '<p>Assessment temporarily unavailable. Your spoken exchange is retained. Retry assessment without speaking again.</p>';","state.step5FeedbackHtml = '<p>'+escapeHtml(message)+' Your spoken exchange is retained. Retry assessment without speaking again.</p>';",'conversation grading retry');

  s=one(s,"if(!response.ok)throw Error(output.error||'Assessment returned '+response.status);","if(!response.ok){const error=new Error(output.error||'Assessment returned '+response.status);error.code=output.code;throw error;}",'pronunciation quota response');
  s=one(s,"}catch(e){if(result.isConnected)result.textContent='Speech assessment unavailable: '+e.message;}","}catch(e){if(result.isConnected)result.textContent=e.code==='ai_daily_limit'?e.message:'Speech assessment unavailable: '+e.message;}",'pronunciation quota display');
  s=one(s,"result.querySelectorAll('.speech-word-audio').forEach((b,i)=>b.onclick=()=>playNativeAudio(String(focus[i].word)));","result.querySelectorAll('.speech-word-audio').forEach((b,i)=>b.onclick=()=>playNativeAudio(String(focus[i].word)));\n        if(output.quota?.is_premium===false&&Number.isInteger(output.quota.remaining)&&output.quota.remaining<=3){const note=document.createElement('p');note.className='text-sm text-slateMuted';note.textContent=output.quota.remaining+' pronunciation checks remaining today.';result.append(note);}",'pronunciation remaining notice');
  const audioAnchor="            let message = result.error.message || 'Audio request failed.';\n            try { const detail = await result.error.context?.json(); message = detail?.error || message; } catch (_e) {}\n            throw new Error(message);";
  s=one(s,audioAnchor,"            throw await paidAIRequestError(result.error,'Audio request failed.');",'audio allowance message');
  s=one(s,"        if (badge) badge.textContent = 'Audio unavailable · Retry';","        if(error.code==='ai_daily_limit'&&!document.getElementById('view-lesson')?.classList.contains('hidden')){const dock=document.getElementById('lesson-dock-status');if(dock)dock.textContent=error.message;}\n        if (badge) badge.textContent = 'Audio unavailable · Retry';",'audio limit feedback');

  // Show the plan's allowance on public pricing without implying unlimited
  // costly services. The native preview already hides web billing controls.
  if(s.includes('<li><span>✓</span><span>Saved progress</span></li>')){
    s=one(s,'<li><span>✓</span><span>Saved progress</span></li>','<li><span>✓</span><span>12 pronunciation checks daily</span></li><li><span>✓</span><span>Saved progress</span></li>','free plan details');
  }
  return s;
}
if(require.main===module){
  const root=process.cwd(),file=path.join(root,'www','index.html'),backup=path.join(root,'.nahtive-speaking-result-v2-backup.html');
  if(!fs.existsSync(path.join(root,'android'))||!fs.existsSync(path.join(root,'capacitor.config.json'))||!fs.existsSync(file))throw Error('Run from your existing Ñahtive Android project.');
  const source=fs.readFileSync(file,'utf8');
  if(!source.includes('SocialLogin')||!source.includes('signInWithIdToken'))throw Error('Native sign-in not detected. Nothing changed.');
  const output=transform(source);
  if(output!==source){if(!fs.existsSync(backup))fs.writeFileSync(backup,source,{flag:'wx'});fs.writeFileSync(file+'.mobile-tmp',output);fs.renameSync(file+'.mobile-tmp',file);}
  console.log('Paid AI allowance messages and focused speaking result installed. Existing user data and lesson scoring preserved.');
}
module.exports={transform,renderFocusedSpeakingResult};
