import {test} from 'node:test';
import assert from 'node:assert/strict';
import {getA1Scope,validateA1Scope} from '../supabase/functions/generate-lesson/a1-curriculum-scope.ts';
import {PHASE7_FOUNDATION} from '../supabase/functions/generate-lesson/phase7-foundation.ts';
import {PHASE2_UNITS} from '../supabase/functions/generate-lesson/phase2-curriculum.ts';
import {speechEvidencePolicy,scoreConversation} from '../supabase/functions/evaluate-conversation/assessment.ts';
const entries=Object.entries({...PHASE7_FOUNDATION,...Object.fromEntries(Object.entries(PHASE2_UNITS).map(([k,v])=>[k,v.objectives]))}).filter(([k])=>k.startsWith('A1.')).flatMap(([,v])=>Object.entries(v));
test('all 64 canonical A1 objectives have scope and authoritative evidence',()=>{
 assert.equal(entries.length,64);
 for(const [id,obj] of entries){const s=getA1Scope('A1',{id});assert.ok(s,id);assert.equal(s.objectiveType,obj.type,id);assert.ok(s.listeningLimit);assert.ok(s.speakingLimit);}
 assert.equal(getA1Scope('A2',{id:'A1-U01-OBJ1'}),null);assert.equal(getA1Scope('A1',{id:'A1-U12-OBJ99'}),null);
});
test('all 12 grammar objectives reject two fill-in drills and disguised transforms',()=>{
 const grammar=entries.filter(([,o])=>o.type==='grammar');assert.equal(grammar.length,12);
 for(const [id] of grammar){const s=getA1Scope('A1',{id});assert.match(validateA1Scope({patternDrill:{activityType:'completion'},patternPractice:{activityType:'completion'}},s).join(' '),/single-change/);assert.match(validateA1Scope({patternPractice:{activityType:'transform',baseEs:'Tengo ____ años.',correct:'Tengo veinte años.',cueEn:'Say twenty.'}},s).join(' '),/single-change/);}
});
test('a fully modeled one-change drill passes',()=>{
 assert.deepEqual(validateA1Scope({patternPractice:{activityType:'transform',baseEs:'Tengo dieciocho años.',correct:'Tengo veinte años.',cueEn:'Change the age to twenty.'},opiScenario:{targetEs:'Tengo veinte años.'}},getA1Scope('A1',{id:'A1-U01-OBJ3'})),[]);
});
test('early name scope still rejects untaught age',()=>{
 assert.ok(validateA1Scope({opiScenario:{targetEs:'Tengo veinte años.'}},getA1Scope('A1',{id:'A1-U01-OBJ1'})).length);
});
test('A1 brief reply satisfies minimum evidence',()=>{
 assert.deepEqual(speechEvidencePolicy('A1',false),{learnerTurnsRequired:1,minimumWords:1,minimumUniqueWords:1});
 assert.equal(speechEvidencePolicy('A1',true).minimumWords,1);
});
test('A1 completed short task is not penalized for unavailable repair or turn taking',()=>{
 const r=scoreConversation('A1',{taskCompletion:4,comprehensibility:4,languageControl:3,turnTaking:0,repairStrategy:0,turnTakingTested:false,repairTested:false});
 assert.equal(r.objectiveMet,true);assert.equal(r.score,96);
});
test('A1 grammar alone cannot pass an incomplete task',()=>{
 const r=scoreConversation('A1',{taskCompletion:2,comprehensibility:4,languageControl:4,turnTaking:4,turnTakingTested:true,repairStrategy:4,repairTested:false});
 assert.equal(r.objectiveMet,false);assert.equal(r.score,69);
});
