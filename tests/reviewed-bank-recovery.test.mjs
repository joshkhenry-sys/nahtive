import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const gen=fs.readFileSync(new URL('../supabase/functions/generate-lesson/index.ts',import.meta.url),'utf8');
const start=gen.indexOf('    if (phase7 && learningObjective?.id) {',gen.indexOf('let finalized = false;'));
const end=gen.indexOf('    if (!apiKey)',start);
const finallyStart=gen.lastIndexOf('  } finally {');
assert.ok(start>=0&&end>start&&finallyStart>end);
const fragment=gen.slice(start,end);
const finallyBlock=gen.slice(finallyStart,gen.lastIndexOf('});'));
async function exerciseBank({mode=true,bankStatus='miss',releaseFailure=false,objective={id:'A2.01'}}={}){
 const calls=[];
 let releases=0;
 const run=vm.runInNewContext('(async function(){let finalized=false;try{'+fragment+'return {status:"legacy"};'+finallyBlock+'})',{
  phase7:mode,learningObjective:objective,authenticatedUserId:'owner',requestId:'reservation',level:'A2',console,
  jsonResponse:(body,status=200)=>({body,status}),
  lessonQuotaRpc:async(name,params)=>{
   calls.push({name,...params});
   if(name==='issue_curriculum_bank_lesson_v8')return {status:bankStatus,lesson:bankStatus==='completed'?{id:'new'}:undefined,quota:{remaining:2}};
   if(releaseFailure&&releases++===0)throw Error('simulated release outage');
   return {status:'failed',quota:{remaining:3}};
  }
 });
 try{return {response:await run(),calls};}catch(error){return {error,calls};}
}
test('bank miss confirms quota refund and never reaches paid generation',async()=>{
 const {response,calls}=await exerciseBank();
 assert.equal(response.status,409);assert.equal(response.body.code,'reviewed_bank_unavailable');
 assert.equal(response.body.quota.remaining,3);assert.equal(calls.length,2);
 assert.equal(calls[1].name,'finish_lesson_generation_v2');assert.equal(calls[1].p_success,false);
});
test('bank success keeps its reservation and returns saved content',async()=>{
 const {response,calls}=await exerciseBank({bankStatus:'completed'});
 assert.equal(response.status,200);assert.equal(response.body.lesson.id,'new');assert.equal(calls.length,1);
});
test('release outage retries through finally and never promises a refund before confirmation',async()=>{
 const {error,calls}=await exerciseBank({releaseFailure:true});
 assert.match(error.message,/release outage/);assert.equal(calls.filter(x=>x.name==='finish_lesson_generation_v2').length,2);
});
test('invalid bank status fails closed; older clients remain compatible',async()=>{
 const a=await exerciseBank({bankStatus:'invalid_reservation'});
 assert.match(a.error.message,/reservation/);assert.equal(a.calls.at(-1).p_success,false);
 const b=await exerciseBank({mode:false});
 assert.equal(b.response.status,'legacy');assert.equal(b.calls.some(x=>x.name==='issue_curriculum_bank_lesson_v8'),false);
});
const helper=html.slice(html.indexOf('    function selectReviewedBankRecovery('),html.indexOf('    async function generatePracticalLesson('));
const lesson=(id,overrides={})=>({id,generated:true,level:'A2',contentSource:'curriculum_bank',curriculum:{objectiveId:'A2.01'},...overrides});
function fixture(lessons=[],remote=[]){
 const state={user:{id:'owner'},selectedLevel:'A2',completedIds:['done']},calls=[],opened=[];
 const chain={select(...args){calls.push(['select',...args]);return this;},eq(...args){calls.push(['eq',...args]);return this;},order(){return this;},async limit(){return {data:remote.map(lesson_data=>({lesson_data}))};}};
 const ctx=vm.createContext({state,allLessons:lessons,isValidLesson:l=>l.valid!==false,sbClient:{from(name){calls.push(['from',name]);return chain;}},persistGeneratedLessons(){},startLesson:id=>opened.push(id)});
 vm.runInContext(helper,ctx);
 return {state,calls,opened,call:()=>ctx.openReviewedBankRecovery('owner','A2','A2.01')};
}
test('review recovers an unfinished reviewed lesson over a completed one without network',async()=>{
 const f=fixture([lesson('done'),lesson('unfinished'),lesson('legacy',{contentSource:'generated'}),lesson('wrong',{level:'B1'})]);
 assert.equal(await f.call(),'opened');assert.deepEqual(f.opened,['unfinished']);assert.equal(f.calls.length,0);
});
test('older saved bank lesson is fetched by owner, level and objective',async()=>{
 const f=fixture([], [lesson('done'),lesson('foreign-objective',{curriculum:{objectiveId:'A2.99'}})]);
 assert.equal(await f.call(),'opened');assert.deepEqual(f.opened,['done']);
 assert.ok(f.calls.some(x=>x[0]==='eq'&&x[1]==='user_id'&&x[2]==='owner'));
 assert.ok(f.calls.some(x=>x[0]==='eq'&&x[1]==='lesson_data->curriculum->>objectiveId'&&x[2]==='A2.01'));
});
test('unreviewed or unrelated content is not opened',async()=>{
 const f=fixture([lesson('legacy',{contentSource:'generated'})],[lesson('wrong',{level:'B1'}),lesson('bad',{valid:false})]);
 assert.equal(await f.call(),'none');assert.equal(f.opened.length,0);
});
test('a changed account or level never opens old recovery data',async()=>{
 const f=fixture([lesson('done')]);f.state.user.id='different';
 assert.equal(await f.call(),'stale');assert.equal(f.opened.length,0);
});
