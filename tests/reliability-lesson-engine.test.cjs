'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const ctx=vm.createContext({});
for(const file of ['lesson-language','lesson-grading','lesson-session','lesson-progress']){
 vm.runInContext(fs.readFileSync(path.join(__dirname,'..','src','learning',file+'.js'),'utf8'),ctx,{filename:file});
}
const g=ctx.NahtiveLessonGrading,s=ctx.NahtiveLessonSession,p=ctx.NahtiveLessonProgress;
const plain=value=>JSON.parse(JSON.stringify(value));
const shuffle=a=>a.slice().reverse();
const makeLesson=(level='A2',type='grammar')=>({
 id:'lesson-1',level,curriculum:{objectiveType:type,masteryThreshold:80},
 blindListening:{promptEs:'Me llamo Ana.',contextEn:'Names',options:['Ana','Luis'],correct:'Ana'},
 patternDrill:{options:['Vivo aquí.','Vive aquí.'],correct:'Vivo aquí.'},
 opiScenario:{targetEs:'Vivo aquí.',situationEn:'Introduce yourself.'},
 variation:{blindPromptEs:'Me llamo Luis.',blindQuestionEn:'Name?',blindOptions:['Ana','Luis'],blindCorrect:'Luis',patternBaseEs:'Vivo aquí.',patternCueEn:'He',patternOptions:['Vivo aquí.','Vive aquí.'],patternCorrect:'Vive aquí.',opiTargetEs:'Soy Luis.',opiSituationEn:'Introduce Luis.',opiHintEn:'Soy'}
});
const fullGrade=(score,task=100)=>({score,task,grammar:90,construction:90,spelling:90});
const tasks=()=>[{correct:'Vivo aquí.'},{correct:'Vive aquí.'}];
const mic={speaker:'You',source:'microphone',text:'Vivo aquí.'};
test('engine modules expose immutable APIs without a DOM or service client',()=>{
 for(const m of [g,s,p])assert.ok(Object.isFrozen(m));
 assert.equal(typeof ctx.document,'undefined');assert.equal(typeof ctx.fetch,'undefined');
});
test('writing matches accepted responses, preserving accents and ñ',()=>{
 assert.equal(g.p7ModelMatch('¡VIVO AQUÍ!',{correct:'Vivo aquí.'}),true);
 assert.equal(g.p7ModelMatch('Resido aquí',{correct:'Vivo aquí.',acceptedResponses:['Resido aquí.']}),true);
 assert.equal(g.p7ModelMatch('tengo veinte anos',{correct:'Tengo veinte años.'}),false);
 assert.equal(g.p7ModelMatch('vivo aqui',{correct:'Vivo aquí.'}),false);
 assert.equal(g.p7ModelMatch('estoy',{correct:'Estoy en casa.',missingWord:'estoy'}),true);
 assert.equal(g.p7ModelMatch('anything',{correct:''}),false);
});
test('writing grade retains level thresholds and rejects incomplete or invalid service data',()=>{
 for(const [level,threshold] of [['A1',80],['A2',85],['B1',90],['C2',90]]){
  assert.deepEqual(plain(g.p7GrammarScore(fullGrade(threshold),level)),{score:threshold,met:true});
  assert.deepEqual(plain(g.p7GrammarScore(fullGrade(100,89),level)),{score:threshold-1,met:false});
  assert.equal(g.p7GrammarScore(fullGrade(threshold-1),level).met,false);
 }
 for(const bad of [null,{score:99},fullGrade(NaN),fullGrade(101),fullGrade('95')])assert.throws(()=>g.p7GrammarScore(bad,'A1'),/Assessment unavailable/);
});
test('grammar mastery requires every first, unaided response and excludes legacy sessions',()=>{
 const lesson=makeLesson(),state={p7EvidenceVersion:7,labFirstResults:[85,95],p7GrammarHelp:[]};
 assert.deepEqual(plain(g.p7GrammarFirst(state,lesson,tasks)),{score:90,criterionMet:true,masteryEligible:true});
 state.labFirstResults[0]=70;assert.equal(g.p7GrammarFirst(state,lesson,tasks).criterionMet,false);
 state.p7GrammarHelp[0]=true;assert.equal(g.p7GrammarFirst(state,lesson,tasks).masteryEligible,false);
 state.p7GrammarHelp=[];state.p7EvidenceVersion=0;assert.equal(g.p7GrammarFirst(state,lesson,tasks).score,0);
});
test('objective evidence preserves listening, lexical and speaking eligibility',()=>{
 const state={p7EvidenceVersion:7,step1Submitted:true,step1Correct:true,step4OriginalMode:'independent',step4Mode:'independent',step4Attempts:1,step4Correct:true,step5ScorePct:90,step5Passed:true,p7SpeakingAttempts:1,liveConversation:[mic]};
 const evidence=type=>g.p7ObjectiveEvidence(state,makeLesson('A2',type),tasks);
 for(const type of ['listening','lexis','communication'])assert.equal(evidence(type).criterionMet,true);
 state.p7ListeningHelp=true;state.step4Attempts=2;state.p7SpeakingAttempts=2;
 for(const type of ['listening','lexis','communication'])assert.equal(evidence(type).masteryEligible,false);
});
test('conversation scoring gates task completion and real microphone evidence',()=>{
 assert.deepEqual(plain(g.phase1ConversationResult({taskCompletion:2,comprehensibility:4,score:99})),{score:69,met:false});
 assert.deepEqual(plain(g.phase1ConversationResult({taskCompletion:3,comprehensibility:2,score:80})),{score:80,met:true});
 assert.equal(g.phase1ConversationResult({taskCompletion:4,comprehensibility:4,score:99,objectiveMet:false}).met,false);
 assert.equal(g.hasStage5Attempt({liveConversation:[{...mic,source:'typed'}]}),false);
 assert.equal(g.hasStage5Attempt({liveConversation:[{...mic,text:' '},null]}),false);
 assert.equal(g.hasStage5Attempt({liveConversation:[mic]}),true);
 assert.deepEqual(plain(g.phase1SpeakingEvidence('A2',true)),{turns:2,words:5,unique:3});
});
test('text similarity and deterministic reading option order retain legacy behavior',()=>{
 assert.equal(g.spokenResponseScore('Vivo aqui','Vivo aquí.'),100);
 assert.equal(g.spokenResponseScore('vivo','Vivo aquí.'),50);
 assert.equal(g.spokenResponseScore('','Vivo aquí.'),0);
 assert.equal(g.languageLabScore('Vive aquí','Vivo aquí.'),50);
 const options=['a','b','c','d'],lesson=makeLesson();
 assert.deepEqual(plain(g.p7ReadingOptions(lesson,1,options)),plain(g.p7ReadingOptions(lesson,1,options)));
 assert.deepEqual(plain(g.p7ReadingOptions(lesson,1,options)).sort(),options);
});
test('fresh and replay sessions select only valid variation content and reset progress',()=>{
 const lesson=makeLesson(),valid=ctx.NahtiveLessonLanguage.validListeningText;
 assert.equal(s.variant(lesson,[],valid).activeBlind,lesson.blindListening);
 const replay=s.variant(lesson,[lesson.id],valid);assert.equal(replay.activeBlind.correct,'Luis');assert.equal(replay.activePattern.correct,'Vive aquí.');
 const state={step:5,step1Answer:'old',step5Passed:true,step5RetrySession:{},liveConversation:[mic]};
 let prepared=0;
 s.reset(state,lesson,replay.activeBlind,replay.activePattern,true,shuffle,l=>{assert.equal(l,lesson);prepared++});
 assert.equal(state.step,1);assert.equal(state.step1Answer,null);assert.equal(state.step5Passed,false);assert.equal(state.step5RetrySession,null);assert.deepEqual(plain(state.liveConversation),[]);assert.equal(state.p7EvidenceVersion,0);assert.equal(prepared,1);
 assert.deepEqual(plain(state._step1Opts),['Luis','Ana']);
 lesson.variation.blindPromptEs='Listen to this dialogue.';
 assert.equal(s.variant(lesson,[lesson.id],valid).activeBlind,lesson.blindListening);
});
test('session round trip preserves answers, first evidence, sentence fields and owner-scoped retry',()=>{
 const lesson=makeLesson(),limit={owner:'u1',lessonId:lesson.id,reason:'test'};
 const state={user:{id:'u1'},activeLesson:lesson,step:5,step1Answer:'Ana',step1Correct:true,step1Submitted:true,step1TranscriptUnlocked:true,p7EvidenceVersion:7,p7GrammarHelp:[false,true],p7SpeakingAttempts:1,labFirstResults:[90,80],labResults:[90,95],step3ShuffledOptions:['Vivo aquí.'],step4Typed:'Vivo aquí.',step4Mode:'independent',step4Attempts:1,step4BuiltTiles:[],step4PoolTiles:[],step5Passed:true,step5IsListening:true,step5ScorePct:86,liveConversation:[mic],step5RetrySession:{level:'A2',situation:'Names',ready:true,secret:'discard'}};
 const raw=plain(s.snapshot(state,limit));
 assert.equal(raw.sentenceVersion,4);assert.equal(raw.step5RetrySession.ready,false);assert.equal(raw.step5RetrySession.secret,undefined);assert.equal(raw.step5IsListening,undefined);
 const restored={user:{id:'u1'}};
 let callback=0;
 s.restore(restored,raw,lesson,null,shuffle,(draft,found)=>{assert.equal(draft,raw);assert.equal(found,lesson);assert.equal(restored.step,5);restored.step4Typed=draft.step4Typed;callback++});
 assert.equal(callback,1);assert.equal(restored.activeLesson,lesson);assert.equal(restored.step1Answer,'Ana');assert.equal(restored.step1Correct,true);assert.equal(restored.step4Typed,'Vivo aquí.');assert.equal(restored.step5Passed,true);assert.equal(restored.step5IsListening,false);assert.equal(restored.step5ScorePct,86);assert.deepEqual(plain(restored.labFirstResults),[90,80]);assert.deepEqual(plain(restored.speakingAllowanceLimit),limit);assert.equal(restored.step5RetrySession.ready,false);
 restored.user={id:'other'};s.restore(restored,raw,lesson,null,shuffle,()=>{});assert.equal(restored.speakingAllowanceLimit,null);
});
test('legacy or incomplete saves are not promoted into independent mastery or microphone completion',()=>{
 const lesson=makeLesson(),state={user:{id:'u'}};
 s.restore(state,{lessonId:lesson.id,step5Passed:true,liveConversation:[{...mic,source:'typed'}],step5RetrySession:{mode:'lesson'},readingResults:'invalid'},lesson,{id:'different'},shuffle,()=>{});
 assert.equal(state.activeLesson,lesson);assert.equal(state.step,1);assert.equal(state.p7EvidenceVersion,0);assert.equal(state.p7SpeakingHelp,true);assert.equal(state.p7ListeningHelp,true);assert.equal(state.step5Passed,false);assert.equal(state.step5RetrySession,null);assert.deepEqual(plain(state.readingResults),[]);assert.deepEqual(plain(state.step3ShuffledOptions),shuffle(lesson.patternDrill.options));
});
test('listening remains editable until submission and uses exact normalized answer',()=>{
 const state={step:1,step1Submitted:false,_step1Opts:['Ana','José']};
 assert.equal(p.selectListening(state,'Ana'),true);assert.equal(p.selectListening(state,'Jose\u0301'),true);
 p.submitListening(state,{correct:'José'});assert.equal(state.step1Correct,true);assert.equal(state.step1TranscriptUnlocked,true);
 assert.equal(p.selectListening(state,'Ana'),false);p.advanceListening(state);assert.equal(state.step,2);assert.equal(state._step1Opts,null);
});
test('grammar progression retains first attempt, keeps existing reading stage order',()=>{
 const lesson=makeLesson(),state={step:3,labIndex:0};
 p.submitGrammar(state,tasks()[0],fullGrade(70),0,{score:70,met:false});
 p.submitGrammar(state,tasks()[0],fullGrade(100),0,{score:100,met:true});
 assert.deepEqual(plain(state.labFirstResults),[70]);assert.deepEqual(plain(state.labResults),[100]);
 p.advanceGrammar(state,lesson,tasks(),g.phase1WritingThreshold);assert.equal(state.labIndex,1);assert.equal(state.step3Submitted,false);assert.equal(state.step3Answer,null);
 p.submitGrammar(state,tasks()[1],fullGrade(90),1,{score:90,met:true});
 p.advanceGrammar(state,lesson,tasks(),g.phase1WritingThreshold);assert.equal(state.step,6);assert.equal(state.step3Correct,true);
});
test('reading scores once per question and routes after final answer into sentence construction',()=>{
 const base={correct:'Ana',additionalQuestions:[{correct:'Luis'}]};
 const state={step:6,readingAnswer:'Ana'};
 assert.deepEqual(plain(p.advanceReading(state,base)),{index:0,score:100});assert.equal(state.readingSubmitted,true);
 assert.equal(p.advanceReading(state,base),null);assert.equal(state.readingIndex,1);assert.equal(state.readingAnswer,null);
 state.readingAnswer='Ana';assert.deepEqual(plain(p.advanceReading(state,base)),{index:1,score:0});
 assert.equal(p.advanceReading(state,base),null);assert.equal(state.step,4);assert.deepEqual(plain(state.readingResults),[100,0]);
 state.step=6;assert.equal(p.advanceReading(state,null),null);assert.equal(state.step,4);assert.deepEqual(plain(state.readingResults),[]);
});
