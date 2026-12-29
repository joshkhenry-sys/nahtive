
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const source=html.slice(html.indexOf('    function p9PilotFounder()'),html.indexOf('    function renderP9Pilot()'));
assert.ok(source.includes('p9SubmitStage'));
const lesson={id:'GEN-test',level:'A2',bankLessonId:'bank-1',contentSource:'curriculum_bank',curriculum:{objectiveType:'grammar'}};
function fixture({founder=true,optIn=true,level='A2',result={data:{score:100,evidence:{source:'server_scored_task'}}}}={}){
 const active={...lesson,level},state={user:{id:'owner'},activeLesson:active,completedIds:[],p9LessonId:active.id,p7EvidenceVersion:7};
 let calls=0,practices=0;
 const ctx=vm.createContext({state,billingOwner:'owner',billingEntitlement:{founder},localStorage:{getItem:()=>optIn?'1':null},learnerStorageKey:x=>'owner:'+x,sbClient:{functions:{invoke:async()=>{calls++;return typeof result==='function'?await result():result;}}},paidAIRequestError:async e=>e});
 vm.runInContext(source,ctx);
 const run=(first=true)=>ctx.p9SubmitStage(active,'grammar',0,false,{answer:'Hola'},async()=>{practices++;return {score:90};},first);
 return {state,ctx,active,run,counts:()=>[calls,practices]};
}
test('new founder A1/A2 bank lesson is eligible only after opt-in',()=>{
 for(const [founder,optIn,level,expected] of [[true,true,'A1',true],[true,true,'A2',true],[false,true,'A2',false],[true,false,'A2',false],[true,true,'B1',false]]){
  const f=fixture({founder,optIn,level});assert.equal(f.ctx.p9NewLessonEligible(f.active),expected);
 }
 const f=fixture();f.state.completedIds.push(f.active.id);assert.equal(f.ctx.p9NewLessonEligible(f.active),false);
});
test('off-pilot, advanced, existing and retried tasks use only practice',async()=>{
 for(const mode of ['off','advanced','existing','retry','other-stage']){
  const f=fixture({optIn:mode!=='off',level:mode==='advanced'?'B2':'A2'});
  if(mode==='existing')f.state.p9LessonId=null;
  if(mode==='other-stage')f.active.curriculum={objectiveType:'listening'};
  assert.equal((await f.run(mode!=='retry')).score,90);assert.deepEqual(f.counts(),[0,1]);
 }
});
test('fresh pilot submission calls a single grader, not a second practice grader',async()=>{
 const f=fixture();assert.equal((await f.run()).score,100);assert.deepEqual(f.counts(),[1,0]);
});
test('explicit pilot denial may use legacy practice but technical uncertainty never double grades',async()=>{
 const denied=fixture({result:{error:{code:'pilot_unavailable'}}});assert.equal((await denied.run()).score,90);assert.deepEqual(denied.counts(),[1,1]);
 const outage=fixture({result:{error:Error('timeout')}});await assert.rejects(outage.run(),/timeout/);assert.deepEqual(outage.counts(),[1,0]);
});
test('stale account or lesson cannot apply returned pilot result',async()=>{
 let resolve;const f=fixture({result:()=>new Promise(r=>resolve=r)}),pending=f.run();
 f.state.user.id='new-owner';resolve({data:{score:100}});await assert.rejects(pending,/Lesson changed/);assert.deepEqual(f.counts(),[1,0]);
});
test('REST entrypoint denies nonfounders, historical and advanced lessons before RPC; founder canonical lesson reaches claim',async()=>{
 const realFetch=globalThis.fetch;let handler,mode='nonfounder',calls=[];
 const uid='00000000-0000-4000-8000-000000000001',lessonId='GEN-00000000-0000-4000-8000-000000000010';
 globalThis.Deno={env:{get:k=>k==='SUPABASE_URL'?'https://example.invalid':'mock-secret'},serve:fn=>{handler=fn;}};
 globalThis.fetch=async(url,opt)=>{
  const u=new URL(url);calls.push({path:u.pathname,params:u.searchParams});
  if(u.pathname==='/auth/v1/user')return Response.json({id:uid});
  if(u.pathname==='/rest/v1/billing_entitlements')return Response.json(mode==='nonfounder'?[]:[{founder:true}]);
  if(u.pathname==='/rest/v1/curriculum_bank_issues_v8'){
   assert.equal(u.searchParams.get('user_id'),'eq.'+uid);assert.equal(u.searchParams.get('lesson_id'),'eq.'+lessonId);
   return Response.json(mode==='historical'?[{objective_id:'A2-O',issued_at:'2026-12-01T00:00:00Z'}]:[{objective_id:mode==='advanced'?'B1-O':'A2-O',issued_at:'2026-12-30T00:00:00Z'}]);
  }
  if(u.pathname.endsWith('/claim_curriculum_stage_v9'))return Response.json({status:'recorded',result:{correct:true},score:100,criterionMet:true,eligible:true});
  throw Error('Unexpected call '+u.pathname);
 };
 try{
  await import('../supabase/functions/curriculum-evidence/index.ts');
  const post=()=>handler(new Request('https://example.invalid',{method:'POST',headers:{Authorization:'Bearer mock','Content-Type':'application/json'},body:JSON.stringify({lessonId,stage:'listening',taskIndex:0,assisted:false,answer:'Sí'})}));
  for(mode of ['nonfounder','historical','advanced']){calls=[];assert.equal((await post()).status,403);assert.equal(calls.some(c=>c.path.includes('/rpc/')),false);}
  mode='founder';calls=[];const r=await post();assert.equal(r.status,200);assert.equal((await r.json()).evidence.score,100);assert.equal(calls.filter(c=>c.path.includes('/rpc/')).length,1);
 }finally{globalThis.fetch=realFetch;delete globalThis.Deno;}
});
