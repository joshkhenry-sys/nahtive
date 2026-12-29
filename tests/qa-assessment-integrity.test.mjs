import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
function extract(name) {
 const start=html.search(new RegExp('(?:^|\\n)[ \t]*(?:async )?function '+name+'\\('));
 assert.ok(start>=0,name);
 const next=html.slice(start+1).search(/\n\s*(?:async )?function [\w$]+\(/);
 assert.ok(next>=0,name);
 // Extract until the first whole closing brace whose indentation equals the function declaration.
 const src=html.slice(start+1);
 const indent=src.match(/^([ \t]*)(?:async )?function /)[1].split('\n').at(-1);
 const end=src.search(new RegExp('\\n'+indent+'}\\s*(?=\\n|$)'));
 if(end>=0&&end<next)return src.slice(0,end+indent.length+2);
 // one-line functions
 return src.slice(0,src.indexOf('\n'));
}
const names=['conversationEvidenceWords','p7ListeningEligible','p7ListeningReady','p7ObjectiveEvidence','p7RecordSpeakingAttempt','p7FirstConstructionEvidence','phase1WritingThreshold','phase1WritingKey','p7GrammarScore','sentenceKey','sentenceResponse','sentenceModelOptions','sentenceMatches','p9StageApplies','p9SubmitStage','checkSentenceTraining'];
const lesson={id:'test',level:'A2',curriculum:{objectiveType:'lexis',masteryThreshold:80},assemble:{promptEn:'Say you need to take out the trash before leaving.',targetEs:'Necesito sacar la basura antes de salir.',acceptedResponses:[]}};
const result=(score=96,task=100)=>({score,task,grammar:score,construction:score,spelling:score,feedback:'Feedback'});
function fixture(invoke=async()=>({data:result()})){
 const state={p7EvidenceVersion:7,step:4,user:{id:'test-user'},activeLesson:lesson,step4Mode:'independent',step4OriginalMode:'independent',step4Typed:'',step4Attempts:0,step4HelpUsed:false,personalizationEnabled:false};
 const nodes=new Map();
 const ctx=vm.createContext({state,document:{getElementById:id=>{if(!nodes.has(id))nodes.set(id,{});return nodes.get(id);}},sbClient:{functions:{invoke}},sentencePrompt:a=>a.promptEn,p6Sentence(){},saveActiveSession(){},renderLessonStep(){},recordSentenceTraining(){},playNativeAudio(){},p7GrammarFirst(){return{}},hasStage5Attempt(){return true},paidAIRequestError:async e=>e,console});
 vm.runInContext('let sentenceCheckBusy=false,sentenceCheckEpoch=0;\n'+names.map(extract).join('\n'),ctx);
 return {state,nodes,ctx,call:(name,...args)=>ctx[name](...args)};
}
test('all inline scripts compile',()=>{
 let count=0;
 for(const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
  if(/src=|application\/ld\+json|type=["']application\/json/.test(m[1]))continue;
  new vm.Script(m[2]);count++;
 }
 assert.ok(count>=10);
});
test('listening requires completed audio, and transcript practice remains ungraded',()=>{
 const f=fixture(), l={curriculum:{objectiveType:'listening'}};
 Object.assign(f.state,{step1Submitted:true,step1Correct:true});
 assert.equal(f.call('p7ObjectiveEvidence',l).masteryEligible,false);
 f.state.p7ListeningCompleted=true;
 assert.equal(f.call('p7ObjectiveEvidence',l).score,100);
 f.state.p7ListeningHelp=true;
 assert.equal(f.call('p7ObjectiveEvidence',l).masteryEligible,false);
 f.state.step1Submitted=false;f.state.p7ListeningCompleted=false;
 assert.equal(f.call('p7ListeningReady'),true);
 f.state.p7ListeningHelp=false;
 assert.equal(f.call('p7ListeningReady'),false);
});
test('unaided wrong first response is evidence; retry or later help cannot erase it',async()=>{
 const f=fixture(async()=>({data:result(35,30)}));
 f.state.step4Typed='Necesito lavar el coche.';
 await f.call('checkSentenceTraining',lesson);
 assert.equal(f.call('p7ObjectiveEvidence',lesson).masteryEligible,true);
 assert.equal(f.call('p7ObjectiveEvidence',lesson).criterionMet,false);
 assert.equal(f.call('p7ObjectiveEvidence',lesson).score,35);
 f.state.step4Typed=lesson.assemble.targetEs;
 await f.call('checkSentenceTraining',lesson);
 assert.equal(f.state.step4Correct,true);
 assert.equal(f.call('p7ObjectiveEvidence',lesson).criterionMet,false);
 f.state.step4HelpUsed=true;
 assert.equal(f.call('p7ObjectiveEvidence',lesson).score,35);
});
test('valid nonmatching response uses assessor; known response incurs no call',async()=>{
 let n=0;const f=fixture(async()=>{n++;return {data:result()};});
 f.state.step4Typed='Antes de salir, tengo que sacar la basura.';
 await f.call('checkSentenceTraining',lesson);
 assert.equal(n,1);assert.equal(f.state.step4Correct,true);
 assert.equal(f.call('p7ObjectiveEvidence',lesson).score,96);
 const g=fixture(async()=>{throw Error('must not invoke');});
 g.state.step4Typed=lesson.assemble.targetEs;
 await g.call('checkSentenceTraining',lesson);
 assert.equal(g.call('p7ObjectiveEvidence',lesson).score,100);
});
test('offline and malformed assessment are unobservable, not negative evidence',async()=>{
 for(const invoke of [async()=>({error:Error('offline')}),async()=>({data:{score:99}})]){
  const f=fixture(invoke);f.state.step4Typed='Otra respuesta';
  await f.call('checkSentenceTraining',lesson);
  assert.equal(f.state.step4Attempts,0);
  assert.equal(f.call('p7ObjectiveEvidence',lesson).masteryEligible,false);
  assert.match(f.nodes.get('lesson-dock-status').textContent,/unavailable/);
 }
});
test('switching from exposed bank to independent does not confer independent evidence',async()=>{
 const f=fixture();f.state.step4OriginalMode='bank';f.state.step4Typed=lesson.assemble.targetEs;
 await f.call('checkSentenceTraining',lesson);
 assert.equal(f.state.step4Correct,true);
 assert.equal(f.call('p7ObjectiveEvidence',lesson).masteryEligible,false);
});
test('stale async review cannot overwrite a different lesson',async()=>{
 let resolve;const f=fixture(()=>new Promise(r=>resolve=r));f.state.step4Typed='Otra respuesta';
 const pending=f.call('checkSentenceTraining',lesson);f.state.activeLesson={...lesson,id:'different'};
 resolve({data:result()});await pending;
 assert.equal(f.state.step4Attempts,0);
 assert.equal(f.state.step4FirstEvidence,undefined);
});
test('transcription markers are ignored and digits are usable',()=>{
 let f=fixture();
 assert.equal(f.call('conversationEvidenceWords','[lip smack] [noise]').length,0);
 assert.equal(f.call('conversationEvidenceWords','[lip smack] 5').join(' '),'5');
 assert.equal(f.call('conversationEvidenceWords','[tengo hambre]').join(' '),'tengo hambre');
});
test('practice pass at 75 does not establish 80-point independent mastery',()=>{
 const f=fixture();
 Object.assign(f.state,{step5ScorePct:75,step5Passed:true,p7SpeakingHelp:false,p7SpeakingFirstEvidence:{eligible:true,score:75,met:true}});
 const l={curriculum:{objectiveType:'spoken_interaction',masteryThreshold:80}};
 assert.equal(f.call('p7ObjectiveEvidence',l).criterionMet,false);
 f.state.p7SpeakingFirstEvidence.score=80;
 assert.equal(f.call('p7ObjectiveEvidence',l).criterionMet,true);
});

test('audio completion event belongs to real current clip, not silent priming or an old lesson',async()=>{
 const state={step:1,activeLesson:{blindListening:{promptEs:'Hola.'}},p7ListeningCompleted:false,user:{id:'test'}};
 const players=[];
 class FakeAudio{
  constructor(){players.push(this);}
  addEventListener(){}
  async play(){}
  pause(){}
  load(){}
 }
 const ctx=vm.createContext({state,Audio:FakeAudio,shadowCapture:null,phase4StopReplay(){},liveVoiceSession:null,
  createSilentAudioUrl:()=> 'silent',document:{getElementById:()=>null,querySelector:()=>null},URL:{createObjectURL:()=> 'actual',revokeObjectURL(){}},Blob,Uint8Array,atob,
  voiceAudioCache:new Map([['marin:Hola.',btoa('test')]]),readCachedVoiceAudio:async()=>null,saveCachedVoiceAudio:async()=>{},saveActiveSession(){},console});
 vm.runInContext('let currentAudioObj=null;\n'+extract('playNativeAudio'),ctx);
 assert.equal(await ctx.playNativeAudio('Hola.'),true);
 assert.equal(state.p7ListeningCompleted,false);
 players[0].loop=true;players[0].onended();
 assert.equal(state.p7ListeningCompleted,false);
 await ctx.playNativeAudio('Hola.');
 state.activeLesson={blindListening:{promptEs:'Otro.'}};
 players[1].onended();
 assert.equal(state.p7ListeningCompleted,false);
 state.activeLesson={blindListening:{promptEs:'Hola.'}};
 await ctx.playNativeAudio('Hola.');
 players[2].onerror();
 assert.equal(state.p7ListeningCompleted,false);
 await ctx.playNativeAudio('Hola.');
 players[3].onended();
 assert.equal(state.p7ListeningCompleted,true);
});

test('first observed speaking failure remains evidence after a successful retry',()=>{
 const f=fixture();f.call('p7RecordSpeakingAttempt',55,false);
 f.state.p7SpeakingHelp=true;f.call('p7RecordSpeakingAttempt',95,true);
 const l={curriculum:{objectiveType:'spoken_interaction',masteryThreshold:80}};
 assert.equal(f.call('p7ObjectiveEvidence',l).masteryEligible,true);
 assert.equal(f.call('p7ObjectiveEvidence',l).score,55);
 assert.equal(f.call('p7ObjectiveEvidence',l).criterionMet,false);
});

test('reviewed bank miss releases reservation without entering paid-generation path',async()=>{
 const source=fs.readFileSync(new URL('../supabase/functions/generate-lesson/index.ts',import.meta.url),'utf8');
 const start=source.indexOf('    if (phase7 && learningObjective?.id) {',source.indexOf('let finalized = false;'));
 const end=source.indexOf('    if (!apiKey)',start);
 const finallyStart=source.lastIndexOf('  } finally {');
 assert.ok(start>=0&&end>start&&finallyStart>end);
 const finalBlock=source.slice(finallyStart,source.lastIndexOf('});'));
 for(const [mode,bankStatus,expected] of [[true,'miss',409],[true,'completed',200],[false,'miss','legacy']]){
  const calls=[];
  const run=vm.runInNewContext('(async function(){let finalized=false;try{'+source.slice(start,end)+'return {status:"legacy"};'+finalBlock+'})',{
   phase7:mode,learningObjective:{id:'test'},authenticatedUserId:'owner',requestId:'reservation',level:'A2',console,
   jsonResponse:(body,status=200)=>({body,status}),
   lessonQuotaRpc:async(name,params)=>{calls.push([name,params]);return name==='issue_curriculum_bank_lesson_v8'?{status:bankStatus,lesson:bankStatus==='completed'?{id:'new'}:undefined}:{status:'released'};}
  });
  const result=await run();
  assert.equal(result.status,expected);
  if(mode&&bankStatus==='miss'){assert.equal(result.body.code,'reviewed_bank_unavailable');assert.equal(calls[1][0],'finish_lesson_generation_v2');assert.equal(calls[1][1].p_success,false);}
  if(mode&&bankStatus==='completed')assert.equal(calls.length,1);
 }
});
