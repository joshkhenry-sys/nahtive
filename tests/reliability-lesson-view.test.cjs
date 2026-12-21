'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const ctx=vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname,'..','src/learning/lesson-view.js'),'utf8'),ctx);
const view=ctx.NahtiveLessonView;
const escapeHtml=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function node(){
 const classes=new Set(),attrs={};
 return {innerHTML:'',textContent:'',disabled:false,hidden:false,dataset:{},style:{},attrs,classes,classList:{add(...names){names.forEach(n=>classes.add(n))},remove(...names){names.forEach(n=>classes.delete(n))},toggle(n,v){if(v===undefined)v=!classes.has(n);if(v)classes.add(n);else classes.delete(n)}},setAttribute(n,v){attrs[n]=v}};
}
const makeDocument=()=>{const nodes={};return {nodes,getElementById:id=>nodes[id]??(nodes[id]=node())}};
const lesson={id:'test',level:'A2',title:'<Names>',chunkDrill:{chunkEs:'Me llamo Ana.',meaningEn:'My name is Ana.',vocabulary:[]},opiScenario:{targetEs:'Me llamo Ana.',situationEn:'Introduce yourself.',hintEn:'Say your name.'},assemble:{targetEs:'Me llamo Ana.',promptEn:'Introduce yourself.'}};
test('view module is explicitly injected, independent of global state and provider clients',()=>{
 assert.ok(Object.isFrozen(view));assert.equal(typeof ctx.document,'undefined');assert.equal(typeof ctx.state,'undefined');assert.equal(typeof ctx.fetch,'undefined');assert.equal(Object.keys(view).length,11);
});
test('header keeps five and six activity routes, clears obsolete primary handlers and calculates progress',()=>{
 const doc=makeDocument(),primary=doc.getElementById('lesson-primary-btn'),bar=doc.getElementById('lesson-progress-bar');bar.parentElement=node();primary.dataset.defaultLabel='old';primary.classList.add('opacity-60','cursor-wait');
 const handler=()=>{};
 view.renderHeader(doc,{step:6},lesson,()=>({}),handler);
 assert.equal(doc.nodes['lesson-step-counter'].textContent,'4 / 6');assert.equal(bar.style.width,'50%');assert.equal(bar.parentElement.attrs['aria-valuenow'],'50');assert.equal(primary.onclick,handler);assert.equal(primary.dataset.defaultLabel,undefined);assert.equal(primary.classes.size,0);
 view.renderHeader(doc,{step:5,step5Passed:true},lesson,()=>null,handler);
 assert.equal(doc.nodes['lesson-step-counter'].textContent,'5 / 5');assert.equal(bar.style.width,'100%');
});
test('pronunciation view handles both an isolated reference and missing reference without recording',()=>{
 const card=node(),dock=node(),primary=node(),state=Object.freeze({step2PhraseRevealed:false});
 view.renderPronunciation(state,lesson,card,dock,primary,{getPronunciationTarget:()=>({es:'Me llamo Ana.',en:'My name is Ana.',isolated:true}),phase4Coach:()=>'<Coach>',escapeHtml});
 assert.ok(card.innerHTML.includes('id="studio-speak"'));assert.ok(card.innerHTML.includes('id="studio-type-tab"'));assert.ok(card.innerHTML.includes('&lt;Coach&gt;'));assert.equal(primary.textContent,'Continue to language patterns →');
 view.renderPronunciation(state,lesson,card,dock,primary,{getPronunciationTarget:()=>({es:'',en:'',isolated:true}),phase4Coach:()=>{throw Error('no reference')},escapeHtml});
 assert.ok(card.innerHTML.includes('does not have a reliable single-speaker reference'));assert.ok(!card.innerHTML.includes('id="shadow-record"'));
});
test('grammar view escapes learner input and only reveals model after submission',()=>{
 const task={baseEs:'Vivo aquí.',cueEn:'<He>',correct:'Vive aquí.',labMode:'Transform'},card=node(),dock=node(),primary=node();
 const state={step3Answer:'<unsafe>',step3Submitted:false};
 view.renderGrammar(Object.freeze(state),lesson,[task],0,task,card,dock,primary,escapeHtml);
 assert.ok(card.innerHTML.includes('&lt;unsafe&gt;'));assert.ok(!card.innerHTML.includes('Vive aquí.'));assert.equal(primary.textContent,'Check response');
 view.renderGrammar({step3Submitted:true,step3Correct:true,labResults:[100],labFirstResults:[100]},lesson,[task],0,task,card,dock,primary,escapeHtml);
 assert.ok(card.innerHTML.includes('Vive aquí.'));assert.ok(card.innerHTML.includes('Written assessment'));assert.equal(primary.textContent,'Continue training →');
});
test('sentence view retains input modes, chosen tiles, and correct-response controls',()=>{
 const card=node(),dock=node(),primary=node(),tile={id:'t1',word:'Me'};
 const deps={sentenceResponse:()=>'',sentenceFullDeck:()=>[tile],sentencePrompt:()=>lesson.assemble.promptEn,sentenceWords:s=>s.split(' '),sentenceFeedback:()=>'',sentenceScaffold:()=> 'Me ____ Ana.',sentenceTileLabel:s=>s.toLowerCase(),escapeHtml};
 const state={step4Mode:'bank',step4BuiltTiles:[],step4PoolTiles:[tile]};
 view.renderSentenceTraining(Object.freeze(state),lesson,card,dock,primary,deps);
 assert.ok(card.innerHTML.includes('Word bank'));assert.ok(card.innerHTML.includes('pickPoolTile(0)'));assert.equal(primary.disabled,true);
 view.renderSentenceTraining({...state,step4Mode:'guided',step4Typed:'Me llamo Ana.',step4Correct:true},lesson,card,dock,primary,{...deps,sentenceResponse:()=> 'Me llamo Ana.'});
 assert.ok(card.innerHTML.includes('Me ____ Ana.'));assert.ok(card.innerHTML.includes('Correct response'));assert.ok(card.innerHTML.includes('id="sentence-typed-response"'));assert.equal(primary.textContent,'Continue to speaking →');assert.equal(primary.disabled,false);
});
test('speaking status changes update controls and hide stale feedback without touching recording',()=>{
 const root=node(),heading=node(),listen=node(),feedback=node();
 root.querySelector=s=>({'[data-speaking-status-heading]':heading,'.speaking-practice-listen':listen,'.speaking-practice-feedback':feedback})[s];
 const doc={querySelector:()=>root};
 view.setLessonSpeakingPhase(doc,'live');assert.equal(heading.textContent,'Microphone active');assert.equal(listen.disabled,true);assert.equal(feedback.hidden,true);
 view.setLessonSpeakingPhase(doc,'retry');assert.equal(heading.textContent,'Ready to grade');assert.equal(listen.disabled,false);
 view.setLessonSpeakingPhase(doc,'unsupported');assert.equal(heading.textContent,'Ready to speak');
});
test('guided speaking view filters typed turns and preserves retry/active/completed button labels',()=>{
 const card=node(),dock=node(),primary=node(),replay=node(),doc={querySelector:()=>null};
 const state={step5Passed:false,liveConversation:[{speaker:'You',source:'typed',text:'hide this'},{speaker:'You',source:'microphone',text:'Me llamo Ana.'}]};
 const deps={getPronunciationTarget:()=>({es:''}),hasStage5Attempt:()=>true,escapeHtml,encodeArg:encodeURIComponent};
 view.renderGuidedSpeakingPractice(doc,Object.freeze(state),null,false,lesson,card,primary,dock,replay,false,deps);
 assert.ok(card.innerHTML.includes('Me llamo Ana.'));assert.ok(!card.innerHTML.includes('hide this'));assert.equal(primary.textContent,'Start conversation');
 view.renderGuidedSpeakingPractice(doc,{...state,step5RetrySession:{}},null,false,lesson,card,primary,dock,replay,false,deps);assert.equal(primary.textContent,'Retry assessment');
 view.renderGuidedSpeakingPractice(doc,state,{},false,lesson,card,primary,dock,replay,false,deps);assert.equal(primary.textContent,'Finish & grade');
 view.renderGuidedSpeakingPractice(doc,{...state,step5Passed:true},null,false,lesson,card,primary,dock,replay,false,deps);assert.equal(primary.textContent,'Complete lesson');
});
test('allowance view binds real controller actions without creating a service request',()=>{
 const stage=node(),primary=node(),dock=node(),replay=node(),calls=[];
 const finish=()=>calls.push('finish'),premium=service=>calls.push(service);
 assert.equal(view.renderAllowance({service:'assessment',premium:false},true,stage,primary,dock,replay,finish,premium),true);
 assert.ok(stage.innerHTML.includes('Conversation recorded.'));assert.ok(stage.innerHTML.includes('Speaking is not yet assessed'));assert.equal(primary.textContent,'Explore Premium');assert.deepEqual(calls,[]);
 primary.onclick();assert.deepEqual(calls,['assessment']);
 view.renderAllowance({service:'live',premium:true},false,stage,primary,dock,replay,finish,premium);
 assert.equal(primary.textContent,'Save & finish later');primary.onclick();assert.deepEqual(calls,['assessment','finish']);
});
