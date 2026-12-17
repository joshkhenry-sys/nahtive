#!/usr/bin/env node
'use strict';
// Shared sentence training. Patch existing www/index.html, not the native sign-in, audio, or lesson engine.
const fs=require('node:fs'),path=require('node:path');
const marker='id="nahtive-sentence-construction-v4"';
const css=`<style id="nahtive-sentence-construction-v4">
@layer nahtive-sentence-construction {
 #view-lesson:has(#sentence-construction-training){background:#f8f7f3!important;}
 #view-lesson:has(#sentence-construction-training)>main{background:#f8f7f3!important;justify-content:flex-start!important;align-items:stretch!important;padding-top:clamp(16px,3vh,30px)!important;max-width:760px!important;width:100%!important;}
 #view-lesson:has(#sentence-construction-training) #lesson-stage-card{display:block!important;flex:0 0 auto!important;min-height:0!important;padding:0!important;margin:0!important;background:transparent!important;box-shadow:none!important;border:0!important;border-radius:0!important;}
 #view-lesson #sentence-construction-training{display:flex!important;flex-direction:column!important;gap:16px!important;width:100%!important;max-width:640px!important;margin:0 auto!important;color:#0b1d36!important;}
 #view-lesson #sentence-construction-training>*{margin:0!important;}
 #view-lesson #sentence-construction-training .sentence-task-label{font-size:14px!important;font-weight:600!important;line-height:1.3!important;color:#536174!important;}
 #view-lesson #sentence-construction-training .sentence-prompt{font-size:clamp(24px,5vw,32px)!important;font-weight:700!important;line-height:1.23!important;letter-spacing:-.035em!important;color:#0b1d36!important;margin:0!important;}
 #view-lesson #sentence-construction-training .sentence-instruction{font-size:15px!important;line-height:1.45!important;color:#536174!important;margin:0!important;}
 #view-lesson #sentence-construction-training .sentence-response-label{display:block!important;font-size:13px!important;color:#536174!important;font-weight:600!important;margin:0 0 8px!important;}
 #view-lesson #sentence-construction-training .sentence-response{display:flex!important;flex-wrap:wrap!important;align-items:center!important;gap:7px!important;min-height:76px!important;box-sizing:border-box!important;padding:11px!important;background:#fff!important;border:1px solid #bfc7d1!important;border-radius:12px!important;}
 #view-lesson #sentence-construction-training .sentence-placeholder{font-size:15px!important;color:#687484!important;line-height:1.4!important;}
 #view-lesson #sentence-construction-training .sentence-bank{display:flex!important;flex-wrap:wrap!important;gap:8px!important;align-items:center!important;min-width:0!important;}
 #view-lesson #sentence-construction-training .sentence-tile{display:inline-flex!important;align-items:center!important;justify-content:center!important;box-sizing:border-box!important;min-height:46px!important;max-width:100%!important;min-width:42px!important;padding:9px 15px!important;border-radius:9px!important;background:#fff!important;color:#0b1d36!important;font-size:18px!important;font-weight:600!important;line-height:1.2!important;border:1px solid #c3c9d0!important;box-shadow:none!important;overflow-wrap:anywhere!important;transition:background-color .12s,border-color .12s!important;}
 #view-lesson #sentence-construction-training .sentence-tile:not(:disabled):hover{border-color:#b28b00!important;background:#fff8dd!important;}
 #view-lesson #sentence-construction-training .sentence-tile[data-chosen="true"]{background:#ECEDE7!important;border-color:#d8dbd6!important;color:#6a7480!important;opacity:1!important;cursor:default!important;}
 #view-lesson #sentence-construction-training .sentence-tile[data-answer="true"]{background:#fff1b8!important;border-color:#d6b84e!important;color:#0b1d36!important;}
 #view-lesson #sentence-construction-training .sentence-tile[data-answer="true"]:disabled{opacity:1!important;}
 #view-lesson #sentence-construction-training .sentence-controls{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:10px!important;flex-wrap:wrap!important;}
 #view-lesson #sentence-construction-training .sentence-link{padding:4px 0!important;min-height:38px!important;border:0!important;background:transparent!important;color:#536174!important;font-size:14px!important;font-weight:600!important;text-decoration:underline!important;text-underline-offset:3px!important;box-shadow:none!important;}
 #view-lesson #sentence-construction-training .sentence-link:disabled{opacity:.5!important;}
 #view-lesson #sentence-construction-training .sentence-scaffold{font-size:clamp(19px,4vw,24px)!important;line-height:1.45!important;font-weight:700!important;padding:13px 15px!important;border-radius:10px!important;background:#edf1f5!important;color:#0b1d36!important;overflow-wrap:anywhere!important;}
 #view-lesson #sentence-construction-training textarea{box-sizing:border-box!important;width:100%!important;resize:vertical!important;min-height:84px!important;padding:12px 14px!important;border:1px solid #bfc7d1!important;border-radius:12px!important;background:#fff!important;color:#0b1d36!important;font-size:19px!important;line-height:1.45!important;box-shadow:none!important;}
 #view-lesson #sentence-construction-training .sentence-feedback{padding:13px 15px!important;border-radius:10px!important;background:#fff2cd!important;color:#0b1d36!important;display:grid!important;gap:6px!important;font-size:15px!important;line-height:1.4!important;}
 #view-lesson #sentence-construction-training .sentence-feedback[hidden]{display:none!important;}
 #view-lesson #sentence-construction-training .sentence-feedback[data-result="correct"]{background:#e6f1e9!important;}
 #view-lesson #sentence-construction-training .sentence-feedback h3{font-size:16px!important;color:#0b1d36!important;margin:0!important;}
 #view-lesson #sentence-construction-training .sentence-feedback p{margin:0!important;line-height:1.45!important;}
 #view-lesson #sentence-construction-training .sentence-model{font-size:20px!important;font-weight:700!important;color:#0b1d36!important;overflow-wrap:anywhere!important;}
 #view-lesson:has(#sentence-construction-training)>footer>div{display:flex!important;flex-direction:column!important;align-items:stretch!important;max-width:640px!important;width:100%!important;}
 #view-lesson:has(#sentence-construction-training) #lesson-primary-btn{width:100%!important;background:#f5b800!important;color:#0b1d36!important;font-size:17px!important;min-height:50px!important;border-radius:12px!important;}
 #view-lesson:has(#sentence-construction-training) #lesson-primary-btn:disabled{background:#DCE0E3!important;color:#536174!important;opacity:1!important;cursor:not-allowed!important;}
 #view-lesson:has(#sentence-construction-training) #lesson-dock-status:empty{display:none!important;}
 @media(max-width:600px){
  #view-lesson:has(#sentence-construction-training)>main{padding-top:18px!important;}
  #view-lesson #sentence-construction-training{gap:13px!important;}
  #view-lesson #sentence-construction-training .sentence-tile{font-size:17px!important;padding:9px 12px!important;}
  #view-lesson #sentence-construction-training .sentence-bank{gap:7px!important;}
 }
}
</style>`;

function runtime(){
// SENTENCE_CONSTRUCTION_V4: controlled retrieval, grade locally against a model and known variants.
function sentenceWords(value){return String(value||'').trim().split(/\s+/).filter(Boolean);}
function sentenceKey(value){
 return String(value||'').normalize('NFC').toLocaleLowerCase('es').replace(/[¿?¡!.,;:()"'“”«»]/g,'').replace(/\s+/g,' ').trim();
}
function sentenceTileLabel(word){return sentenceKey(word);}
function sentenceFamilies(){
 return [
  ['soy','eres','es','somos','son'],['estoy','estás','está','estamos','están'],['tengo','tienes','tiene','tenemos','tienen'],['voy','vas','va','vamos','van'],
  ['vivo','vives','vive','vivimos','viven'],['estudio','estudias','estudia','estudiamos','estudian'],['trabajo','trabajas','trabaja','trabajamos','trabajan'],
  ['hablo','hablas','habla','hablamos','hablan'],['llamo','llamas','llama','llamamos','llaman'],['como','comes','come','comemos','comen'],
  ['bebo','bebes','bebe','bebemos','beben'],['quiero','quieres','quiere','queremos','quieren'],['puedo','puedes','puede','podemos','pueden'],
  ['hago','haces','hace','hacemos','hacen'],['necesito','necesitas','necesita','necesitamos','necesitan'],['vengo','vienes','viene','venimos','vienen'],
  ['sé','sabes','sabe','sabemos','saben'],['conozco','conoces','conoce','conocemos','conocen'],['salgo','sales','sale','salimos','salen'],
  ['digo','dices','dice','decimos','dicen'],['doy','das','da','damos','dan'],['pido','pides','pide','pedimos','piden'],
  ['fui','fuiste','fue','fuimos','fueron'],['estuve','estuviste','estuvo','estuvimos','estuvieron'],['tuve','tuviste','tuvo','tuvimos','tuvieron'],
  ['hablé','hablaste','habló','hablamos','hablaron'],['comí','comiste','comió','comimos','comieron'],['viví','viviste','vivió','vivimos','vivieron'],
  ['me','te','se','nos'],['mi','tu','su','nuestro'],['mis','tus','sus','nuestros'],['el','la','los','las'],['un','una','unos','unas'],
  ['yo','tú','él','ella','nosotros','ellos'],['este','esta','estos','estas'],['en','de','a','con','sin'],['por','para'],['antes','después'],
  ['ayer','hoy','mañana'],['sí','no'],['mucho','poco'],['aquí','allí'],['casa','oficina','escuela','tienda']
 ];
}
function sentenceCandidates(lesson){
 const asm=lesson.assemble||{},required=sentenceWords(asm.targetEs);
 const used=new Set(required.map(sentenceKey)), extras=[];
 const limit=lesson.level==='A1'?Math.min(3,required.length+1):lesson.level==='A2'?4:3;
 const add=(raw)=>{
  const key=sentenceKey(raw);
  if(!key||!/^\p{L}+(?:-\p{L}+)?$/u.test(key)||used.has(key)||extras.length>=limit)return;
  // Accent-only contrasts can be unfair in a tile exercise. Preserve ñ.
  const accentKey=w=>w.normalize('NFD').replace(/\u0301/g,'').normalize('NFC');
  if([...used].some(w=>accentKey(w)===accentKey(key)))return;
  used.add(key);extras.push(key);
 };
 const targetKeys=new Set(required.map(sentenceKey));
 // Prefer a conjugation or agreement contrast related to this actual sentence.
 const related=sentenceFamilies().filter(family=>family.some(w=>targetKeys.has(w)));
 // Reuse specific grammar confusions only when they match the current target.
 // Store lesson-derived forms, never the learner's raw typed sentence.
 for(const attempt of sentenceHistory().filter(x=>x.level===lesson.level&&x.lesson!==lesson.id&&x.target!==sentenceKey(asm.targetEs))){
  for(const pair of Array.isArray(attempt.confusions)?attempt.confusions:[]){
   if(Array.isArray(pair)&&pair.length===2&&related.some(f=>f.includes(pair[0])&&f.includes(pair[1]))){
    if(targetKeys.has(pair[0]))add(pair[1]);
    else if(targetKeys.has(pair[1]))add(pair[0]);
   }
  }
  if(extras.length>=limit)break;
 }
 if(related.length){const other=related[0].find(w=>!used.has(w));if(other)add(other);}
 // Recover the authored/generated distractors that the former engine discarded.
 for(const tile of Array.isArray(asm.tiles)?asm.tiles:[])if(typeof tile==='string')add(tile);
 for(const family of related){const other=family.find(w=>!used.has(w));if(other)add(other);}
 const pattern=lesson.patternDrill||{};
 // A rejected form from an aligned transformation can be relevant without another AI call.
 const models=sentenceWords(pattern.correct).map(sentenceKey);
 for(const opt of Array.isArray(pattern.options)?pattern.options:[]){
  if(typeof opt!=='string')continue;
  const alt=sentenceWords(opt).map(sentenceKey);
  if(alt.length!==models.length)continue;
  const diffs=alt.map((w,i)=>w!==models[i]?i:-1).filter(i=>i>=0);
  if(diffs.length===1&&targetKeys.has(models[diffs[0]]))add(alt[diffs[0]]);
 }
 // Only use common functional contrasts when the model already provides a related cue.
 if(extras.length<limit && targetKeys.has('en')){add('de');add('a');}
 if(extras.length<limit && targetKeys.has('no'))add('sí');
 if(extras.length<limit && targetKeys.has('después'))add('antes');
 if(extras.length<limit && targetKeys.has('hoy')){add('ayer');add('mañana');}
 if(extras.length<limit && required.length>1){
   // Common grammatical alternatives rather than unrelated vocabulary.
   if(required.some(w=>/^\p{L}+$/u.test(sentenceKey(w))))for(const w of ['y','no','con','de'])add(w);
 }
 return [...required,...extras];
}
function sentenceDeckSignature(words){return JSON.stringify(words.map(sentenceKey).sort());}
function sentenceModelOptions(asm){
 const result=[asm.targetEs];
 for(const key of ['acceptedResponses','acceptedAnswers','acceptedAlternatives','alternatives'])if(Array.isArray(asm[key]))for(const s of asm[key])if(typeof s==='string'&&s.trim())result.push(s);
 return result.filter(s=>typeof s==='string'&&s.trim());
}
function sentenceMatches(answer,asm){
 const a=sentenceKey(answer);if(!a)return false;
 const movable=['al día siguiente','por la mañana','por la tarde','por la noche','después','luego','hoy','mañana','ahora','ayer'];
 const optionalSubjects=[['yo',['soy','estoy','tengo','voy','vivo','estudio','trabajo','hablo','llamo','como','bebo','quiero','puedo','hago','necesito','vengo','fui','tuve','estuve','hablé','comí','viví']],['tú',['eres','estás','tienes','vas','vives','estudias','trabajas','hablas','llamas','comes','bebes','quieres','puedes','haces','necesitas','vienes']]];
 for(const target of sentenceModelOptions(asm)){
  const b=sentenceKey(target);
  if(a===b)return true;
  for(const time of movable){
   if(b.startsWith(time+' ')&&a===b.slice(time.length+1)+' '+time)return true;
   if(b.endsWith(' '+time)&&a===time+' '+b.slice(0,-time.length-1))return true;
  }
  // Permit omission/inclusion of an unambiguous subject with these common verbs.
  for(const [pronoun,verbs] of optionalSubjects){
   const bare=b.startsWith(pronoun+' ')?b.slice(pronoun.length+1):b;
   if(verbs.includes(bare.split(' ')[0])&&(a===bare||a===pronoun+' '+bare))return true;
  }
 }
 return false;
}
function clearSentenceHistory(){if(state.user)try{localStorage.removeItem(learnerStorageKey('nahtive-sentence-training-v4'));}catch{}}
function sentenceHistory(){
 if(!state.user)return [];
 if(state.personalizationEnabled===false){clearSentenceHistory();return [];}
 try{const value=JSON.parse(localStorage.getItem(learnerStorageKey('nahtive-sentence-training-v4'))||'[]');return Array.isArray(value)?value.filter(x=>x&&typeof x==='object'):[];}catch{return [];}
}
function sentenceMode(lesson){
 const level=lesson.level||'A1',words=sentenceWords(lesson.assemble.targetEs);
 if(['B2','C1','C2'].includes(level))return 'independent';
 const current=sentenceKey(lesson.assemble.targetEs);
 const recent=sentenceHistory().filter(x=>x&&x.level===level&&x.lesson!==lesson.id&&x.target!==current);
 let streak=0,advanced=0;
 for(const rec of recent){if(!rec.first)break;streak++;if(rec.mode==='guided'||rec.mode==='independent')advanced++;}
 if(streak>=3&&advanced>=2)return 'independent';
 if(level==='B1'||words.length>12||streak>=(level==='A2'?2:3))return words.length>2?'guided':'independent';
 return 'bank';
}
function recordSentenceTraining(lesson){
 if(!state.user||state.personalizationEnabled===false)return;
 const target=sentenceKey(lesson.assemble.targetEs);
 const history=sentenceHistory().filter(x=>x.lesson!==lesson.id&&x.target!==target);
 history.unshift({lesson:lesson.id,target,level:lesson.level,mode:state.step4OriginalMode||state.step4Mode,first:!!(state.step4Correct&&state.step4Attempts===1&&!state.step4HelpUsed),confusions:(state.step4Confusions||[]).slice(0,8)});
 try{localStorage.setItem(learnerStorageKey('nahtive-sentence-training-v4'),JSON.stringify(history.slice(0,60)));}catch{}
}
function prepareAssembleTiles(lesson){
 const deck=shuffleArray(sentenceCandidates(lesson));
 state.step4PoolTiles=deck.map((word,order)=>({id:'sentence-'+order,order,word}));
 state.step4BuiltTiles=[];state.step4Typed='';state.step4Checked=false;state.step4Correct=false;state.step4Attempts=0;
 state.step4HelpUsed=false;state.step4ModelShown=false;state.step4Reviewed=false;state.step4Confusions=[];
 state.step4Mode=sentenceMode(lesson);state.step4OriginalMode=state.step4Mode;
}
function sentenceFullDeck(){return [...state.step4PoolTiles,...state.step4BuiltTiles].sort((a,b)=>Number(a.order)-Number(b.order));}
function sentenceResponse(){return state.step4Mode==='bank'?state.step4BuiltTiles.map(t=>t.word).join(' '):String(state.step4Typed||'');}
function restoreSentenceTraining(raw,lesson){
 prepareAssembleTiles(lesson);
 const modes=['bank','guided','independent'];
 const oldBuilt=Array.isArray(raw.step4BuiltTiles)?raw.step4BuiltTiles:[];
 const oldPool=Array.isArray(raw.step4PoolTiles)?raw.step4PoolTiles:[];
 const all=[...oldPool,...oldBuilt];
 const expected=sentenceDeckSignature(sentenceCandidates(lesson));
 const isNew=raw.sentenceVersion===4&&all.length>0&&all.every(t=>t&&typeof t.word==='string'&&Number.isInteger(t.order)&&t.order>=0&&t.order<all.length&&t.id==='sentence-'+t.order)&&new Set(all.map(t=>t.id)).size===all.length&&sentenceDeckSignature(all.map(t=>t.word))===expected;
 if(isNew){
  state.step4PoolTiles=oldPool;state.step4BuiltTiles=oldBuilt;
  state.step4Mode=modes.includes(raw.step4Mode)?raw.step4Mode:state.step4Mode;
  state.step4OriginalMode=modes.includes(raw.step4OriginalMode)?raw.step4OriginalMode:state.step4Mode;
  state.step4Typed=typeof raw.step4Typed==='string'?raw.step4Typed.slice(0,1000):'';
  state.step4Attempts=Math.max(0,Math.min(100,Number(raw.step4Attempts)||0));
  state.step4Confusions=Array.isArray(raw.step4Confusions)?raw.step4Confusions.filter(p=>Array.isArray(p)&&p.length===2&&sentenceFamilies().some(f=>f.includes(p[0])&&f.includes(p[1]))).slice(0,8):[];
  state.step4HelpUsed=Boolean(raw.step4HelpUsed);state.step4ModelShown=Boolean(raw.step4ModelShown);state.step4Reviewed=Boolean(raw.step4Reviewed&&raw.step4ModelShown);
  state.step4Checked=Boolean(raw.step4Checked);
  state.step4Correct=Boolean(raw.step4Correct&&sentenceMatches(sentenceResponse(),lesson.assemble));
 }else if(oldBuilt.length&&oldBuilt.every(t=>t&&typeof t.word==='string')){
  // Preserve a previous in-progress or completed construction when upgrading the exercise.
  const oldAnswer=oldBuilt.map(t=>t.word).join(' ');
  const mapped=[],remaining=[...state.step4PoolTiles];
  for(const word of sentenceWords(oldAnswer)){
   const i=remaining.findIndex(t=>sentenceKey(t.word)===sentenceKey(word));
   if(i<0){mapped.length=0;break;}mapped.push(remaining.splice(i,1)[0]);
  }
  if(mapped.length){
   state.step4Mode='bank';state.step4OriginalMode='bank';state.step4PoolTiles=remaining;state.step4BuiltTiles=mapped;
   state.step4Correct=sentenceMatches(oldAnswer,lesson.assemble);state.step4Checked=state.step4Correct;state.step4Attempts=state.step4Correct?2:0;
   // Older builds did not track first attempts; keep their match, but do not promote proficiency.
  }else if(sentenceMatches(oldAnswer,lesson.assemble)){
   state.step4Mode='independent';state.step4OriginalMode='independent';state.step4Typed=oldAnswer;state.step4Correct=true;state.step4Checked=true;state.step4Attempts=2;
  }
 }
}
function sentencePrompt(asm){
 const value=String(asm.promptEn||'').trim();
 const cleaned=value.replace(/^(?:rebuild|build|assemble|construct|reconstruct)\s+(?:(?:a|the)\s+)?(?:(?:natural|short|correct|Spanish)\s+)*(?:sentence|response|phrase|question)\s*:\s*/i,'').replace(/^[“"]|[”"]$/g,'').trim();
 return cleaned||'Express the meaning in Spanish.';
}
function sentenceScaffold(asm){
 const words=sentenceWords(asm.targetEs);
 return words.map((w,i)=>i===0||i%3===2?w:'____').join(' ');
}
function sentenceFeedback(lesson,response){
 const asm=lesson.assemble,target=sentenceWords(asm.targetEs).map(sentenceKey),actual=sentenceWords(response).map(sentenceKey);
 const first=actual.find(w=>!target.includes(w));
 if(first&&state.step4Mode==='bank'){
  const family=sentenceFamilies().find(f=>f.includes(first)&&f.some(w=>target.includes(w)));
  if(family&&family.length>=5&&family.some(w=>/[a-záéíóú]s$/.test(w)))return 'Check “'+first+'”: choose the form that fits the person and meaning in the prompt.';
  if(family&&family.some(w=>['en','de','a','por','para','con','sin'].includes(w)))return 'Check “'+first+'”: choose the preposition that expresses the intended relationship.';
  return 'Check whether “'+first+'” belongs in the meaning you want to express.';
 }
 if(normalizeText(response)===normalizeText(asm.targetEs))return 'Your word order matches the model. Check the accent marks and Spanish spelling.';
 if(state.step4Mode==='bank'&&actual.length<target.length)return 'The response is incomplete. Check which words are needed for the full meaning.';
 if(state.step4Mode==='bank')return 'Check the word order and grammatical forms. Try again before viewing the model.';
 return 'Your response differs from the model. Check the meaning and grammar, or compare with the model. Other natural phrasings may also be correct.';
}
function setSentenceTyped(value){
 if(state.step4Correct)return;
 state.step4Typed=String(value||'').slice(0,1000);
 state.step4Checked=false;state.step4ModelShown=false;
 const feedback=document.getElementById('sentence-construction-feedback');if(feedback)feedback.hidden=true;
 const primary=document.getElementById('lesson-primary-btn');if(primary)primary.disabled=!state.step4Typed.trim();
 const reset=document.getElementById('sentence-reset-response');if(reset)reset.disabled=!state.step4Typed.trim();
 saveActiveSession();
}
function pickPoolTile(poolIdx){
 if(state.step4Correct||state.step4Mode!=='bank')return;
 const tile=state.step4PoolTiles[poolIdx];if(!tile)return;
 state.step4PoolTiles.splice(poolIdx,1);state.step4BuiltTiles.push(tile);state.step4Checked=false;state.step4ModelShown=false;
 renderLessonStep();
}
function removeBuiltTile(builtIdx){
 if(state.step4Correct||state.step4Mode!=='bank')return;
 const tile=state.step4BuiltTiles[builtIdx];if(!tile)return;
 state.step4BuiltTiles.splice(builtIdx,1);state.step4PoolTiles.push(tile);state.step4Checked=false;state.step4ModelShown=false;
 renderLessonStep();
}
function resetStage4Tiles(){
 if(!state.activeLesson||state.step4Correct)return;
 state.step4PoolTiles=sentenceFullDeck();state.step4BuiltTiles=[];state.step4Typed='';state.step4Checked=false;state.step4ModelShown=false;
 renderLessonStep();
}
function changeSentenceMode(mode){
 if(state.step4Correct||!['bank','guided','independent'].includes(mode)||mode===state.step4Mode)return;
 if(mode==='bank'||(mode==='guided'&&state.step4Mode==='independent'))state.step4HelpUsed=true;
 state.step4PoolTiles=sentenceFullDeck();state.step4BuiltTiles=[];state.step4Typed='';state.step4Checked=false;state.step4ModelShown=false;state.step4Mode=mode;
 renderLessonStep();
}
function revealSentenceModel(){
 if(!state.step4Checked||state.step4Correct)return;
 state.step4HelpUsed=true;state.step4ModelShown=true;renderLessonStep();
}
function continueSentenceAfterReview(){
 if(state.step!==4||!state.activeLesson||!state.step4ModelShown)return;
 state.step4Reviewed=true;state.step4HelpUsed=true;
 recordSentenceTraining(state.activeLesson);
 state.step=5;renderLessonStep();
}
function checkSentenceTraining(lesson){
 const response=sentenceResponse().trim();
 if(state.step4Correct){recordSentenceTraining(lesson);state.step=5;renderLessonStep();return;}
 if(!response)return;
 state.step4Attempts=(state.step4Attempts||0)+1;state.step4Checked=true;
 state.step4Correct=sentenceMatches(response,lesson.assemble);
 if(!state.step4Correct&&state.personalizationEnabled!==false){
  const expected=sentenceWords(lesson.assemble.targetEs).map(sentenceKey),actual=sentenceWords(response).map(sentenceKey);
  const pairs=state.step4Confusions||[];
  for(const family of sentenceFamilies()){
   const wanted=family.find(w=>expected.includes(w)&&!actual.includes(w));
   const wrong=family.find(w=>actual.includes(w)&&!expected.includes(w));
   if(wanted&&wrong&&!pairs.some(p=>p[0]===wanted&&p[1]===wrong)&&pairs.length<8)pairs.push([wanted,wrong]);
  }
  state.step4Confusions=pairs;
 }
 renderLessonStep();
 // Existing model audio on successful construction, never on each failed attempt.
 if(state.step4Correct)playNativeAudio(lesson.assemble.targetEs);
}
function renderSentenceTraining(lesson,stageCard,dockStatus,primaryBtn){
 const asm=lesson.assemble,mode=state.step4Mode||'bank',bank=mode==='bank',guided=mode==='guided',correct=state.step4Correct;
 const response=sentenceResponse(),deck=sentenceFullDeck();
 const title=sentencePrompt(asm);
 const instruction=bank?'Construct the Spanish response. Some words will not be needed.':guided?'Use the partial sentence to write the complete response in Spanish.':'Construct the response in Spanish.';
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
} // runtime wrapper stripped by installer
function one(s,from,to,label){
 if(!s.includes(from)||s.indexOf(from)!==s.lastIndexOf(from))throw Error('Expected one '+label+'; no changes saved.');
 return s.replace(from,()=>to);
}
function replaceRange(s,start,end,replacement,label){
 const a=s.indexOf(start),b=s.indexOf(end,a+start.length);if(a<0||b<0)throw Error('Missing '+label+'; no changes saved.');
 return s.slice(0,a)+replacement+s.slice(b);
}
function transform(source){
 if(source.includes(marker))return source;
 let s=source;
 const start='function validAssemblyChunks(asm) {',end='function languageLabTasks(lesson) {';
 const a=s.indexOf(start),b=s.indexOf(end,a);
 if(a<0||b<0)throw Error('Sentence engine not found; no changes saved.');
 const old=s.slice(a,b);
 const allowed=['validAssemblyChunks','assemblyDeck','assemblyAnswerMatches','assemblyRestoreDeck','assemblyTileLabel','prepareAssembleTiles'];
 const unexpected=[...old.matchAll(/^\s*function (\w+)\(/gm)].map(m=>m[1]).filter(n=>!allowed.includes(n));
 if(unexpected.length)throw Error('Unexpected helpers in sentence engine: '+unexpected.join(', '));
 const runtimeSource=runtime.toString();
 s=replaceRange(s,start,end,runtimeSource.slice(runtimeSource.indexOf('{')+1,runtimeSource.lastIndexOf('}'))+'\n    ','sentence engine');
 const restoreStart=s.includes('if (assemblyRestoreDeck(raw,found)) {')?'if (assemblyRestoreDeck(raw,found)) {':'if (Array.isArray(raw.step4PoolTiles) && raw.step4PoolTiles.length';
 s=replaceRange(s,restoreStart,'state.step5Passed = Boolean(raw.step5Passed','restoreSentenceTraining(raw,found);\n\n        ','saved sentence restore');
 const session='step4PoolTiles: state.step4PoolTiles,';
 s=one(s,session,session+'\n          sentenceVersion:4,step4Mode:state.step4Mode,step4OriginalMode:state.step4OriginalMode,step4Typed:state.step4Typed,step4Checked:state.step4Checked,step4Correct:state.step4Correct,step4Attempts:state.step4Attempts,step4HelpUsed:state.step4HelpUsed,step4ModelShown:state.step4ModelShown,step4Reviewed:state.step4Reviewed,step4Confusions:state.step4Confusions,','session persistence');
 s=replaceRange(s,'// STAGE 4: RAPID SENTENCE ASSEMBLY','// STAGE 5:', '// STAGE 4: SENTENCE CONSTRUCTION\n      else if(state.step===4){renderSentenceTraining(lesson,stageCard,dockStatus,primaryBtn);}\n\n      ','stage renderer');
 // Remove original handlers, now supplied by the shared runtime.
 const oldPick=s.lastIndexOf('function pickPoolTile(poolIdx) {');
 const newPick=s.indexOf('function pickPoolTile(poolIdx){');
 if(oldPick<0||newPick<0||oldPick<newPick)throw Error('Old tile handlers not found.');
 s=s.slice(0,oldPick)+s.slice(s.indexOf('function hasStage5Attempt()',oldPick));
 // The Stage 4 branch in handlePrimaryLessonAction must handle typed response as well.
 const primary=s.indexOf('async function handlePrimaryLessonAction()');
 const p=s.indexOf('if (state.step === 4) {',primary),q=s.indexOf('if (state.step === 5) {',p);
 if(primary<0||p<0||q<0)throw Error('Primary sentence action not found.');
 s=s.slice(0,p)+'if (state.step === 4) {checkSentenceTraining(lesson);return;}\n\n      '+s.slice(q);
 // A native focus observer can otherwise reformat the new exercise. Other stages are unaffected.
 if(s.includes('nativeFocusProcessed.add(root);'))s=one(s,'nativeFocusProcessed.add(root);','nativeFocusProcessed.add(root);\n      if(state.step===4&&root.id==="sentence-construction-training")return;','native observer');
 // Assisted review can continue, but it should not count as independent lexical mastery.
 const criterion="if (type === 'lexis') return { criterionMet: Boolean(state.step4Correct), score: state.step4Correct ? 100 : 0, basis: 'sentence_assembly_lexical_retrieval', masteryEligible: true };";
 if(s.includes(criterion))s=one(s,criterion,"if (type === 'lexis') {const met=Boolean(state.step4Correct&&!state.step4HelpUsed);return {criterionMet:met,score:met?100:0,basis:'sentence_construction_lexical_retrieval',masteryEligible:!state.step4HelpUsed};}",'curriculum evidence');
 const preference='state.personalizationEnabled = nextPersonal;';
 if(s.includes(preference))s=one(s,preference,preference+'\n      if(!nextPersonal)clearSentenceHistory();','local learning memory opt-out');
 const restoredPreference='state.personalizationEnabled = profile.personalization_enabled !== false;';
 if(s.includes(restoredPreference))s=one(s,restoredPreference,restoredPreference+'\n          if(!state.personalizationEnabled)clearSentenceHistory();','local preference restore');
 // Preserve existing score schema for exact independent checks; explicitly mark review-only
 // as unscored in JSON, exclude it from the average and avoid downgrading a lexical competency.
 const oldScore='sentence_assembly: state.step4Correct ? 100 : 0,';
 if(s.includes(oldScore))s=one(s,oldScore,'sentence_assembly: state.step4HelpUsed ? null : (state.step4Correct ? 100 : 0),','sentence attempt score');
 const average='stageScores.sentence_assembly, stageScores.independent_speaking]';
 if(s.includes(average))s=one(s,average,'...(typeof stageScores.sentence_assembly==="number"?[stageScores.sentence_assembly]:[]), stageScores.independent_speaking]','assessed average');
 const evidence='stage_scores: { ...stageScores, live_conversation_evaluation: state.liveConversationEvaluation || null },';
 if(s.includes(evidence))s=one(s,evidence,'stage_scores: { ...stageScores, sentence_construction: {mode:state.step4OriginalMode,attempts:state.step4Attempts,assisted:!!state.step4HelpUsed,reviewed:!!state.step4Reviewed,model_match:!!state.step4Correct}, live_conversation_evaluation: state.liveConversationEvaluation || null },','sentence assessment details');
 const oldCorrect='assembly_correct: state.step4Correct,';
 if(s.includes(oldCorrect))s=one(s,oldCorrect,'assembly_correct: !!(state.step4Correct&&!state.step4HelpUsed),','independent match flag');
 const sync='async function syncCurriculumObjectiveProgress(lesson) {';
 if(s.includes(sync))s=one(s,sync,sync+'\n      if(lesson?.curriculum?.objectiveType==="lexis"&&state.step4HelpUsed)return;','unscored lexical practice');
 const objectiveSave='if (lesson.curriculum) {\n        const evaluation = evaluateCurriculumObjective(lesson);';
 if(s.includes(objectiveSave))s=one(s,objectiveSave,'if (lesson.curriculum && !(lesson.curriculum.objectiveType==="lexis"&&state.step4HelpUsed)) {\n        const evaluation = evaluateCurriculumObjective(lesson);','preserve lexical evidence');
 // The intelligence service accepts missing stage scores, so omit unverified practice.
 const intelligenceScore='assembly: state.step4Correct ? 100 : 0,';
 if(s.includes(intelligenceScore))s=one(s,intelligenceScore,'...(state.step4HelpUsed?{}:{assembly:state.step4Correct?100:0}),','unverified learning-memory score');
 s=one(s,'</head>',css+'\n</head>','lesson stylesheet');
 return s;
}
module.exports={transform,runtime};
if(require.main===module){
 const file=process.argv[2]||path.join(process.cwd(),'www','index.html');
 const source=fs.readFileSync(file,'utf8'),next=transform(source);
 if(source===next){console.log('Sentence construction is already installed.');process.exit(0);}
 const backup=path.join(path.dirname(path.dirname(path.resolve(file))),'.nahtive-sentence-construction-backup.html');
 if(!fs.existsSync(backup))fs.writeFileSync(backup,source,{flag:'wx'});
 fs.writeFileSync(file+'.sentence-tmp',next);fs.renameSync(file+'.sentence-tmp',file);
 console.log('Sentence construction installed. Native login and existing lessons retained.');
}
