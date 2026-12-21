'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),ctx=vm.createContext({});
for(const file of ['learner-storage','cloud-sync'])vm.runInContext(fs.readFileSync(path.join(root,'src/account',file+'.js'),'utf8'),ctx,{filename:file});
const storage=ctx.NahtiveLearnerStorage,cloud=ctx.NahtiveCloudSync,plain=x=>JSON.parse(JSON.stringify(x));
const keys={PROGRESS:'progress-v3',PLAN:'plan',VOICE_PERSONA:'voice',GENERATED:'generated',ACTIVE_SESSION:'active-v1'};
const a={id:'A'},b={id:'B'},lesson={id:'l1',generated:true,level:'A2',title:'Names',curriculum:{objectiveId:'o1'}};
const valid=x=>!!x?.id;
function store(){
 const map=new Map();
 return {map,getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)};
}
function ownerHarness(){
 const state={user:a,completedIds:['local'],skillScore:50,streak:1,selectedLevel:'A1',lastPracticeDate:'2026-12-18',voicePersona:'Aoede',plan:'free',curriculumProgress:[]};
 const scope=storage.createOwnerScope(()=>state.user?.id||null);
 return {state,scope,token:scope.capture(),switchTo(user){scope.invalidate();storage.resetLearnerState(state,user);}};
}
function deferred(){let resolve,reject;const promise=new Promise((r,j)=>{resolve=r;reject=j});return {promise,resolve,reject};}
function fakeClient(handler){
 const calls=[];
 function emit(call){calls.push(plain(call));return Promise.resolve(handler(call));}
 return {calls,from(table){
   const query={table,filters:{}};
   const chain={select(fields){query.operation='select';query.fields=fields;return this;},eq(k,v){query.filters[k]=v;return this;},order(){return this;},limit(n){query.limit=n;return this;},maybeSingle(){return emit(query);},then(resolve,reject){return emit(query).then(resolve,reject);},upsert(row,options){return emit({table,operation:'upsert',row,options});}};
   return chain;
 },rpc(name,args){return emit({table:name,operation:'rpc',args});}};
}
test('legacy owner keys isolate local progress, generated lessons and guest storage',()=>{
 const local=store(),h=ownerHarness();
 assert.equal(storage.ownerKey(keys.PROGRESS,'A'),'progress-v3:owner:A');assert.equal(storage.ownerKey(keys.PROGRESS,null),'progress-v3:owner:guest');
 assert.equal(storage.saveProgress(local,keys,h.state),true);storage.persistGenerated(local,keys.GENERATED,'A',[lesson,{id:'not-generated'}]);
 h.switchTo(b);storage.loadProgress(local,keys,h.state,{Aoede:{}});assert.deepEqual(plain(h.state.completedIds),[]);
 const list=[];storage.loadGenerated(local,keys.GENERATED,'B',list,valid);assert.equal(list.length,0);
 h.state.completedIds=['B-only'];storage.saveProgress(local,keys,h.state);h.switchTo(a);
 storage.loadProgress(local,keys,h.state,{Aoede:{}});storage.loadGenerated(local,keys.GENERATED,'A',list,valid);
 assert.deepEqual(plain(h.state.completedIds),['local']);assert.equal(h.state.skillScore,50);assert.deepEqual(plain(list),[lesson]);assert.equal(h.state.plan,'free');
});
test('corrupt or unavailable storage does not grant premium or throw from local progress reads',()=>{
 const h=ownerHarness(),local=store();
 local.setItem(storage.ownerKey(keys.PROGRESS,'A'),'{broken');local.setItem(storage.ownerKey(keys.PLAN,'A'),'pro');h.state.plan='pro';
 storage.loadProgress(local,keys,h.state,{});assert.equal(h.state.plan,'free');assert.deepEqual(plain(h.state.completedIds),['local']);
 const unavailable={getItem(){throw Error('blocked')},setItem(){throw Error('quota')},removeItem(){throw Error('blocked')}};
 assert.equal(storage.saveSession(unavailable,keys.ACTIVE_SESSION,'A',{}),false);assert.equal(storage.readSession(unavailable,keys.ACTIVE_SESSION,'A'),null);
 assert.equal(storage.saveProgress(unavailable,keys,h.state),false);assert.doesNotThrow(()=>storage.loadProgress(unavailable,keys,h.state,{}));
});
test('active sessions and delayed speaking drafts are owner scoped and retain legacy format',()=>{
 const local=store(),session=store(),snapshot={lessonId:'l1',step:5,step1Correct:true,liveConversation:[{speaker:'You',source:'microphone',text:'Hola'}]};
 assert.equal(storage.saveSession(session,keys.ACTIVE_SESSION,'A',snapshot),true);
 assert.equal(storage.readSession(session,keys.ACTIVE_SESSION,'B'),null);
 assert.equal(storage.copySpeakingDraft(local,session,keys.ACTIVE_SESSION,'A','l1'),true);
 assert.equal(storage.copySpeakingDraft(local,session,keys.ACTIVE_SESSION,'B','l1'),false);
 assert.equal(storage.copySpeakingDraft(local,session,keys.ACTIVE_SESSION,'A','different'),false);
 assert.deepEqual(plain(storage.readSpeakingDraft(local,'A','l1')),snapshot);assert.equal(storage.readSpeakingDraft(local,'B','l1'),null);
 assert.equal(storage.speakingDraftKey('A','l1'),'nahtive-speaking-pending:l1:owner:A');
 storage.saveSession(session,keys.ACTIVE_SESSION,'A',null);assert.equal(storage.readSession(session,keys.ACTIVE_SESSION,'A'),null);
 storage.forgetSpeakingDraft(local,'A','l1');assert.equal(storage.readSpeakingDraft(local,'A','l1'),null);
});
test('actual speaking-draft controller refuses to copy stale snapshot if fresh save failed',()=>{
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 const start=html.indexOf('    function saveSpeakingDraft(){'),end=html.indexOf('    function pendingSpeakingDraft',start);
 const local=store(),session=store(),h=ownerHarness();h.state.activeLesson=lesson;h.state.step=5;
 storage.saveSession(session,keys.ACTIVE_SESSION,'A',{lessonId:'l1',step:5,step5ScorePct:12});
 const mock=vm.createContext({state:h.state,KEYS:keys,localStorage:local,sessionStorage:session,NahtiveLearnerStorage:storage,saveActiveSession:()=>false});
 vm.runInContext(html.slice(start,end),mock);
 assert.equal(mock.saveSpeakingDraft(),false);assert.equal(local.map.size,0);
});
test('generation guard rejects A to B to A without rejecting same-account token refresh',()=>{
 const h=ownerHarness();h.state.user={id:'A',email:'new metadata'};assert.equal(h.scope.isCurrent(h.token),true);
 h.switchTo(b);assert.equal(h.scope.isCurrent(h.token),false);h.switchTo(a);assert.equal(h.scope.isCurrent(h.token),false);
 assert.equal(h.scope.isCurrent(h.scope.capture()),true);
});
test('generated lesson save cannot continue into another owner profile after switching',async()=>{
 const h=ownerHarness(),gate=deferred(),client=fakeClient(()=>gate.promise);
 const pending=cloud.syncProgress(client,h.state,[lesson],h.token,h.scope.isCurrent,valid);
 assert.equal(client.calls[0].row[0].user_id,'A');
 h.switchTo(b);h.state.completedIds=['B-only'];gate.resolve({error:null});
 assert.equal(await pending,false);assert.equal(client.calls.length,1);
});
test('A to B to A during a pending save also cancels the stale profile request',async()=>{
 const h=ownerHarness(),gate=deferred(),client=fakeClient(()=>gate.promise);
 const pending=cloud.syncProgress(client,h.state,[lesson],h.token,h.scope.isCurrent,valid);
 h.switchTo(b);h.switchTo(a);gate.resolve({error:null});assert.equal(await pending,false);
 assert.equal(client.calls.length,1);
});
test('same-account sync writes the owner and current profile fields in legacy format',async()=>{
 const h=ownerHarness(),gate=deferred(),client=fakeClient(call=>call.table==='generated_lessons'?gate.promise:{error:null});
 const pending=cloud.syncProgress(client,h.state,[lesson],h.token,h.scope.isCurrent,valid);h.state.completedIds.push('new');gate.resolve({error:null});
 assert.equal(await pending,true);assert.equal(client.calls[1].table,'learner_profiles');assert.deepEqual(client.calls[1].row.completed_ids,['local','new']);assert.equal(client.calls[1].row.user_id,'A');assert.equal(client.calls[1].options.onConflict,'user_id');
});
function restoreOpts(h,client,extra={}){
 return {client,state:h.state,lessons:[],token:h.token,isCurrent:h.scope.isCurrent,isValidLesson:valid,restoreAssessmentEvidence:async()=>true,preferencesCurrent:()=>true,clearSentenceHistory(){},onProfileReady(){},onRestored(){},...extra};
}
test('cloud restore merges valid lessons/local completion and never uploads merged profile',async()=>{
 const h=ownerHarness(),seen=[],client=fakeClient(call=>({
  learner_profiles:{data:{completed_ids:['remote','local'],skill_score:77,streak:3,selected_level:'B1',personalization_enabled:false},error:null},
  learner_competency_progress:{data:[{competency_id:'o1'}],error:null},
  generated_lessons:{data:[{lesson_data:{id:'remote',title:'New'}},{lesson_data:{id:'l1',title:'Duplicate'}}],error:null}
 })[call.table]);
 const opts=restoreOpts(h,client,{lessons:[lesson],clearSentenceHistory:()=>seen.push('clear'),onProfileReady:()=>seen.push('profile'),onRestored:()=>seen.push('done')});
 assert.equal(await cloud.restoreCloud(opts),true);assert.deepEqual(plain(h.state.completedIds),['remote','local']);assert.equal(h.state.skillScore,77);assert.equal(h.state.selectedLevel,'B1');
 assert.deepEqual(seen,['clear','profile','done']);assert.equal(opts.lessons.length,2);assert.equal(opts.lessons[1].generated,true);assert.ok(client.calls.every(c=>c.operation==='select'&&c.filters.user_id==='A'));
});
test('delayed profile restore cannot overwrite new account or an A to B to A generation',async()=>{
 for(const back of [false,true]){
  const h=ownerHarness(),gate=deferred(),client=fakeClient(()=>gate.promise),seen=[];
  const pending=cloud.restoreCloud(restoreOpts(h,client,{onProfileReady:()=>seen.push('profile'),onRestored:()=>seen.push('done')}));
  for(let i=0;i<20&&client.calls.length<1;i++)await Promise.resolve();
  assert.equal(client.calls.length,1);h.switchTo(b);if(back)h.switchTo(a);
  gate.resolve({data:{completed_ids:['stale'],skill_score:99},error:null});
  assert.equal(await pending,false);assert.deepEqual(plain(h.state.completedIds),[]);assert.deepEqual(seen,[]);assert.equal(client.calls.length,1);
 }
});
test('restore stops on an account switch during the remote lesson query',async()=>{
 const h=ownerHarness(),gate=deferred(),client=fakeClient(c=>c.table==='generated_lessons'?gate.promise:{data:c.table==='learner_profiles'?null:[],error:null});
 const opts=restoreOpts(h,client);
 const pending=cloud.restoreCloud(opts);
 for(let i=0;i<20&&client.calls.length<3;i++)await Promise.resolve();
 assert.equal(client.calls.length,3);h.switchTo(b);gate.resolve({data:[{lesson_data:lesson}],error:null});
 assert.equal(await pending,false);assert.equal(opts.lessons.length,0);
});
test('assessment recovery only reads and writes owner-scoped evidence; new data wins and pending uploads preserve owner',async()=>{
 const h=ownerHarness(),local=store();
 storage.writeAssessment(local,'A','A1',[{id:'same',scores:{grammar:80},at:'2026-12-20'},{id:'local',scores:{grammar:90},at:'2026-12-21'}]);
 storage.writeAssessment(local,'B','A1',[{id:'other',scores:{grammar:1},at:'2026-12-21'}]);
 const client=fakeClient(c=>c.operation==='select'?{data:[{level:'A1',evidence_id:'same',scores:{grammar:20},recorded_at:'2026-12-19'}],error:null}:{error:null});
 assert.equal(await cloud.restoreAssessmentEvidence(client,local,h.token,h.scope.isCurrent),true);
 assert.equal(storage.readAssessment(local,'A','A1')[0].scores.grammar,80);assert.equal(storage.readAssessment(local,'B','A1')[0].id,'other');
 assert.ok(client.calls[1].row.every(r=>r.user_id==='A'&&r.level==='A1'));
});
test('assessment recovery stops between level uploads when owner switches',async()=>{
 const h=ownerHarness(),local=store(),gate=deferred();
 storage.writeAssessment(local,'A','A1',[{id:'x',scores:{grammar:80},at:'2026-12-21'}]);
 storage.writeAssessment(local,'A','A2',[{id:'y',scores:{grammar:90},at:'2026-12-21'}]);
 const client=fakeClient(c=>c.operation==='select'?{data:[],error:null}:gate.promise);
 const pending=cloud.restoreAssessmentEvidence(client,local,h.token,h.scope.isCurrent);
 for(let i=0;i<20&&client.calls.length<2;i++)await Promise.resolve();
 assert.equal(client.calls.length,2);h.switchTo(b);gate.resolve({error:null});assert.equal(await pending,false);assert.equal(client.calls.length,2);
});
test('attempt and curriculum follow-up requests stop after switched account',async()=>{
 for(const kind of ['attempt','curriculum']){
  const h=ownerHarness(),gate=deferred(),client=fakeClient(()=>gate.promise);
  const pending=kind==='attempt'?cloud.syncGeneratedAttempt(client,h.token,h.scope.isCurrent,lesson,{user_id:'A',lesson_id:'l1'}):cloud.syncCurriculumObjectiveProgress(client,h.state,h.token,h.scope.isCurrent,lesson,{score:90,criterionMet:true,masteryEligible:true,basis:'test'});
  h.switchTo(b);gate.resolve({error:null});assert.equal(await pending,false);assert.equal(client.calls.length,1);
 }
});
test('attempt payload preserves assessed mean, exposure and assisted evidence policy',()=>{
 const h=ownerHarness(),state={...h.state,step1Correct:true,p7ListeningHelp:false,step2Listened:true,step3Correct:true,readingSubmitted:true,readingResults:[100,0],step4OriginalMode:'independent',step4Mode:'independent',step4Attempts:1,step4Correct:true,step4HelpUsed:false,step5ScorePct:80,step5LiveTranscript:'Hola'};
 const row=cloud.attemptRow(state,lesson,'A',()=>({masteryEligible:true,score:90}));
 assert.equal(row.user_id,'A');assert.equal(row.overall_score,84);assert.equal(row.stage_scores.phrase_exposure,100);assert.equal(row.stage_scores.sentence_assembly,100);assert.equal(row.stage_scores.reading,50);assert.equal(row.speaking_score,80);
 state.step4HelpUsed=true;state.p7ListeningHelp=true;
 const assisted=cloud.attemptRow(state,lesson,'A',()=>({masteryEligible:false,score:90}));
 assert.equal(assisted.stage_scores.listening,null);assert.equal(assisted.stage_scores.pattern_drill,null);assert.equal(assisted.stage_scores.sentence_assembly,null);assert.equal(assisted.overall_score,65);
});
test('active-account cloud error is propagated while superseded response is ignored',async()=>{
 const h=ownerHarness(),error=Error('fixture denied'),client=fakeClient(()=>({error}));
 await assert.rejects(cloud.syncProgress(client,h.state,[],h.token,h.scope.isCurrent,valid),/fixture denied/);
 const gate=deferred(),staleClient=fakeClient(()=>gate.promise);
 const stale=cloud.syncProgress(staleClient,h.state,[lesson],h.token,h.scope.isCurrent,valid);h.switchTo(b);gate.resolve({error});
 assert.equal(await stale,false);
});
