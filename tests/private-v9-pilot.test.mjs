
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const source=html.slice(html.indexOf('    function p9VerifiedEnabled()'),html.indexOf('    function renderP9Progress()'));
assert.ok(source.includes('p9SubmitStage'));
const lesson={id:'GEN-test',level:'A2',bankLessonId:'bank-1',contentSource:'curriculum_bank',curriculum:{objectiveType:'grammar'}};
function fixture({signedIn=true,level='A2',result={data:{score:100,evidence:{source:'server_scored_task'}}}}={}){
 const active={...lesson,level},state={user:signedIn?{id:'owner'}:null,activeLesson:active,completedIds:[],p9LessonId:active.id,p7EvidenceVersion:7};
 let calls=0,practices=0;
 const ctx=vm.createContext({state,sbClient:{functions:{invoke:async()=>{calls++;return typeof result==='function'?await result():result;}}},paidAIRequestError:async e=>e});
 vm.runInContext(source,ctx);
 const run=(first=true)=>ctx.p9SubmitStage(active,'grammar',0,false,{answer:'Hola'},async()=>{practices++;return {score:90};},first);
 return {state,ctx,active,run,counts:()=>[calls,practices]};
}
test('new reviewed lessons are eligible for all signed-in learners at all six levels',()=>{
 for(const level of ['A1','A2','B1','B2','C1','C2']){const f=fixture({level});assert.equal(f.ctx.p9NewLessonEligible(f.active),true);}
 assert.equal(fixture({signedIn:false}).ctx.p9NewLessonEligible(lesson),false);
 const f=fixture();f.state.completedIds.push(f.active.id);assert.equal(f.ctx.p9NewLessonEligible(f.active),false);
 assert.equal(f.ctx.p9NewLessonEligible({...f.active,contentSource:'generated'}),false);
});
test('signed-out, existing and retried tasks use only practice',async()=>{
 for(const mode of ['off','existing','retry','other-stage']){
  const f=fixture({signedIn:mode!=='off'});
  if(mode==='existing')f.state.p9LessonId=null;
  if(mode==='other-stage')f.active.curriculum={objectiveType:'listening'};
  assert.equal((await f.run(mode!=='retry')).score,90);assert.deepEqual(f.counts(),[0,1]);
 }
});
test('fresh verified submission calls a single grader, not a second practice grader',async()=>{
 const f=fixture();assert.equal((await f.run()).score,100);assert.deepEqual(f.counts(),[1,0]);
});
test('explicit eligibility denial may use legacy practice but technical uncertainty never double grades',async()=>{
 const denied=fixture({result:{error:{code:'pilot_unavailable'}}});assert.equal((await denied.run()).score,90);assert.deepEqual(denied.counts(),[1,1]);
 const outage=fixture({result:{error:Error('timeout')}});await assert.rejects(outage.run(),/timeout/);assert.deepEqual(outage.counts(),[1,0]);
});
test('stale account or lesson cannot apply returned verified result',async()=>{
 let resolve;const f=fixture({result:()=>new Promise(r=>resolve=r)}),pending=f.run();
 f.state.user.id='new-owner';resolve({data:{score:100}});await assert.rejects(pending,/Lesson changed/);assert.deepEqual(f.counts(),[1,0]);
});
test('REST entrypoint authorizes new owned lessons at all six levels, rejects historical or foreign lessons, preserves prior founder eligibility',async()=>{
 const realFetch=globalThis.fetch;let handler,mode='new',level='A1',calls=[];
 const uid='00000000-0000-4000-8000-000000000001',lessonId='GEN-00000000-0000-4000-8000-000000000010';
 globalThis.Deno={env:{get:k=>k==='SUPABASE_URL'?'https://example.invalid':'mock-secret'},serve:fn=>{handler=fn;}};
 globalThis.fetch=async(url,opt)=>{
  const u=new URL(url);calls.push({path:u.pathname,params:u.searchParams});
  if(u.pathname==='/auth/v1/user')return Response.json({id:uid});
  if(u.pathname==='/rest/v1/billing_entitlements')return Response.json(mode==='grandfather'?[{founder:true}]:[]);
  if(u.pathname==='/rest/v1/curriculum_bank_issues_v8'){
   assert.equal(u.searchParams.get('user_id'),'eq.'+uid);assert.equal(u.searchParams.get('lesson_id'),'eq.'+lessonId);
   if(mode==='foreign')return Response.json([]);
   const issued_at=mode==='historical'?'2026-12-01T00:00:00Z':mode==='grandfather'||mode==='old-nonfounder'?'2026-12-29T20:00:00Z':'2026-12-30T01:00:00Z';
   return Response.json([{objective_id:level+'-O',issued_at}]);
  }
  if(u.pathname.endsWith('/claim_curriculum_stage_v9'))return Response.json({status:'recorded',result:{correct:true},score:100,criterionMet:true,eligible:true});
  throw Error('Unexpected call '+u.pathname);
 };
 try{
  await import('../supabase/functions/curriculum-evidence/index.ts');
  const post=()=>handler(new Request('https://example.invalid',{method:'POST',headers:{Authorization:'Bearer mock','Content-Type':'application/json'},body:JSON.stringify({lessonId,stage:'listening',taskIndex:0,assisted:false,answer:'Sí'})}));
  for(mode of ['historical','foreign','old-nonfounder']){calls=[];assert.equal((await post()).status,403);assert.equal(calls.some(c=>c.path.includes('/rpc/')),false);}
  mode='new';
  for(level of ['A1','A2','B1','B2','C1','C2']){calls=[];const r=await post();assert.equal(r.status,200);assert.equal((await r.json()).evidence.score,100);assert.equal(calls.some(c=>c.path.includes('billing_entitlements')),false);}
  level='A2';mode='grandfather';calls=[];assert.equal((await post()).status,200);
  level='B1';assert.equal((await post()).status,403);
 }finally{globalThis.fetch=realFetch;delete globalThis.Deno;}
});
