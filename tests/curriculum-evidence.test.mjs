import test from 'node:test';
import assert from 'node:assert/strict';
import {handleEvidence} from '../supabase/functions/curriculum-evidence/gateway.ts';
const user='00000000-0000-4000-8000-000000000001',lease='00000000-0000-4000-8000-000000000099',lessonId='GEN-00000000-0000-4000-8000-000000000010';
const canonical={status:'claimed',lease,level:'A2',lesson:{blindListening:{options:['First','Second','Third'],correct:'Second'},patternDrill:{correct:'Estoy aquí',cueEn:'Say you are here.'},patternPractice:{correct:'Estaba aquí',cueEn:'Say you were here.'},assemble:{targetEs:'Sacar la basura',promptEn:'Take out the trash'},opiScenario:{situationEn:'A friend visited a museum. React positively and ask what they liked.'}},objective:{id:'A2-O',type:'spoken_interaction',description:'React and ask',evidence:'Two specified actions'},threshold:80};
const inputs=(stage,extra={})=>({lessonId,stage,taskIndex:0,assisted:false,...extra});
const speaking=inputs('communication',{turns:[{speaker:'Conversation partner',text:'Ayer fui al museo.',source:'assistant_audio'},{speaker:'You',text:'¡Qué bien! ¿Qué te gustó más?',source:'microphone'}]});
const writing={score:92,task:100,grammar:91,construction:91,spelling:90,correction:'Estoy aquí',feedback:'Good.'};
function setup({claim=canonical,assessment={status:200,body:writing},auth=user,pilot=true}={}){
 const calls=[],assessments=[];
 const deps={authenticate:async()=>auth,authorizePilot:async()=>{if(pilot==='outage')throw Error('lookup unavailable');return pilot;},rpc:async(name,body)=>{calls.push({name,body});if(name.startsWith('claim'))return claim;if(name.startsWith('release'))return true;return {status:'recorded',result:body.p_result,score:body.p_score,criterionMet:body.p_criterion,eligible:true};},assess:async(name,authorization,body)=>{assessments.push({name,authorization,body});return assessment;}};
 return {calls,assessments,post:(input,authorization='Bearer valid')=>handleEvidence(authorization,input,deps)};
}
test('client cannot inject score, objective, account, or level; absent auth rejected',async()=>{
 const f=setup();
 for(const extra of [{score:100},{userId:user},{level:'A1'},{objective:'other'},{target:'fake'}])assert.equal((await f.post(inputs('listening',{answer:'Second',...extra}))).status,400);
 assert.equal((await f.post(inputs('listening',{answer:'Second'}),'')).status,401);
 assert.equal(f.calls.length,0);
 assert.equal((await setup({auth:null}).post(inputs('listening',{answer:'Second'}))).status,401);
});
test('canonical listening wrong answer recorded with verified owner; no paid grader',async()=>{
 const f=setup(),r=await f.post(inputs('listening',{answer:'First'}));
 assert.equal(r.body.correct,false);assert.equal(r.body.evidence.score,0);assert.equal(f.calls[0].body.p_user,user);assert.equal(f.calls[1].body.p_score,0);assert.equal(f.assessments.length,0);
});
test('invalid listening answer releases unobserved attempt',async()=>{
 const f=setup();assert.equal((await f.post(inputs('listening',{answer:'invented'}))).status,400);assert.equal(f.calls[1].body.p_no_observation,true);
});
test('ownership, first response change, and active lease denied before paid grader',async()=>{
 for(const status of ['not_owned','first_response_pending','first_response_recorded','processing','retired','invalid_task']){
 const f=setup({claim:{status}}),r=await f.post(speaking);assert.equal(r.body.code,status);assert.equal(f.assessments.length,0);assert.equal(f.calls.length,1);
 }
});
test('identical first response receives cached grade',async()=>{
 const f=setup({claim:{status:'recorded',result:{correct:false},score:0,criterionMet:false,eligible:true}});const r=await f.post(inputs('listening',{answer:'First'}));assert.equal(r.body.evidence.score,0);assert.equal(f.calls.length,1);
});
test('grammar task 1 uses its own canonical answer; accepted alternatives use authenticated grader',async()=>{
 const f=setup();assert.equal((await f.post(inputs('grammar',{taskIndex:1,answer:'Estaba aquí'}))).body.evidence.score,100);assert.equal(f.assessments.length,0);
 const g=setup();assert.equal((await g.post(inputs('grammar',{taskIndex:1,answer:'Aquí estaba'}))).body.evidence.score,92);assert.equal(g.assessments[0].body.target,'Estaba aquí');assert.equal(g.assessments[0].body.level,'A2');assert.equal(g.assessments[0].authorization,'Bearer valid');
});
test('lexical word-bank exposure must be assisted; independent exact response no paid call',async()=>{
 const f=setup();for(const extra of [{answer:'Sacar la basura',mode:'bank'},{answer:'Sacar la basura'}])assert.equal((await f.post(inputs('lexis',extra))).status,400);
 assert.equal((await f.post(inputs('lexis',{answer:'Sacar la basura',mode:'independent'}))).body.evidence.score,100);assert.equal(f.assessments.length,0);
});
test('technical failure frees lease, retains first fingerprint; no grade',async()=>{
 const f=setup({assessment:{status:429,body:{code:'ai_daily_limit'}}});assert.equal((await f.post(inputs('grammar',{answer:'Aquí estoy'}))).status,429);assert.equal(f.calls[1].body.p_no_observation,false);assert.equal(f.calls.length,2);
});
test('conversation uses canonical scenario, ignores supplied typed turns; no observation is ungraded',async()=>{
 const f=setup({assessment:{status:200,body:{evaluation:{sufficientEvidence:false}}}});const r=await f.post({...speaking,turns:[...speaking.turns,{speaker:'You',source:'typed',text:'Fake speech'}]});assert.equal(r.body.evidence,null);assert.equal(f.assessments[0].body.scenario,canonical.lesson.opiScenario.situationEn);assert.equal(f.assessments[0].body.turns.length,2);assert.equal(f.calls[1].body.p_no_observation,true);
});
test('guided objective grade finalized only from validated grader response',async()=>{
 const f=setup({assessment:{status:200,body:{evaluation:{score:88,objectiveMet:true,sufficientEvidence:true,rubricVersion:'guided-objective-v2'}}}});assert.equal((await f.post(speaking)).body.evidence.score,88);
 const g=setup({assessment:{status:200,body:{evaluation:{score:100,objectiveMet:true,sufficientEvidence:true,rubricVersion:'legacy'}}}});assert.equal((await g.post(speaking)).status,503);assert.equal(g.calls[1].body.p_no_observation,false);
});

test('pilot denial and lookup outage occur before any claim or grader call',async()=>{
 for(const [pilot,status] of [[false,403],['outage',503]]){
  const f=setup({pilot}),r=await f.post(inputs('listening',{answer:'Second'}));
  assert.equal(r.status,status);assert.equal(f.calls.length,0);assert.equal(f.assessments.length,0);
 }
});
test('canonical reviewed tasks work at all six levels and reject unsupported levels',async()=>{
 for(const level of ['A1','A2','B1','B2','C1','C2']){
  const f=setup({claim:{...canonical,level}}),r=await f.post(inputs('listening',{answer:'Second'}));
  assert.equal(r.status,200);assert.equal(r.body.evidence.score,100);assert.equal(f.assessments.length,0);
 }
 const invalid=setup({claim:{...canonical,level:'X1'}}),r=await invalid.post(speaking);
 assert.equal(r.status,503);assert.equal(invalid.assessments.length,0);assert.equal(invalid.calls.at(-1).name,'release_curriculum_stage_v9');
});
test('advanced writing alternative uses original bearer and canonical level',async()=>{
 const f=setup({claim:{...canonical,level:'C2'}}),r=await f.post(inputs('grammar',{answer:'Aquí estoy'}));
 assert.equal(r.status,200);assert.equal(f.assessments.length,1);assert.equal(f.assessments[0].body.level,'C2');assert.equal(f.assessments[0].authorization,'Bearer valid');
});
