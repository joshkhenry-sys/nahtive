import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanGuidedTranscript, prepareGuidedTurns, gradeGuidedConversation, scoreConversation } from '../supabase/functions/evaluate-conversation/assessment.ts';

const partner=text=>({speaker:'Conversation partner',source:'assistant_audio',text});
const learner=text=>({speaker:'Learner',source:'microphone',text});
const scenario="A friend says they visited a museum yesterday and enjoyed it. React positively and ask what they liked most.";
// Synthetic reproduction of the A2 museum task, with optional later errors and
// split transcription. The model judgments below are fixtures, not live calls.
const turns=[partner('Ayer fui al museo y me encantó.'),learner('¡Qué bien! ¿Qué te gustó'),learner('más del museo?'),partner('El arte moderno. ¿Has visto algo así últimamente?'),learner('[lip smack] No, estuve muy ocupado.'),learner('Hasta luego.'),partner('Adiós.')];
const prepared=prepareGuidedTurns(turns);
const spoken=prepared.filter(t=>t.speaker==='Learner');
const action=(label,evidence,index=0)=>({action:label,opportunity:true,achieved:true,learnerTurnIndex:index,evidence});
const actions=[action('React positively','¡Qué bien!'),action('Ask what they liked most','¿Qué te gustó más del museo?')];
const answer=(overrides={})=>({sufficientEvidence:true,taskCompletion:3,comprehensibility:3,languageControl:2,turnTaking:2,turnTakingTested:false,repairStrategy:0,repairTested:false,requiredActions:actions,strengths:['Clear positive reaction'],aboveTargetEvidence:[],nextFocus:'Optional: He estado ocupado últimamente.',summary:'Model summary',evidence:[],...overrides});

test('artifact cleanup does not erase real Spanish; adjacent fragments are merged',()=>{
  assert.equal(cleanGuidedTranscript('[lip smack] Hola [risas] [tengo hambre]'),'Hola [tengo hambre]');
  assert.equal(spoken[0].text,'¡Qué bien! ¿Qué te gustó más del museo?');
  assert.equal(spoken[1].text,'No, estuve muy ocupado. Hasta luego.');
  assert.equal(prepareGuidedTurns([learner('[lip smack]'),{speaker:'Learner',source:'typed',text:'Hola'}]).length,0);
});
test('museum task passes with both actions in one turn despite low optional-turn ratings',()=>{
  const grade=gradeGuidedConversation('A2',answer(),spoken);
  assert.equal(grade.sufficientEvidence,true);
  assert.equal(grade.taskCompletion,4);
  assert.equal(grade.objectiveMet,true);
  assert.equal(grade.score,88);
  assert.equal(grade.requiredActions.length,2);
  assert.match(grade.summary,/Required actions: 2\/2/);
  assert.equal(grade.turnTakingTested,false);
});
test('objective achieved even when language control is weak; all guided levels preserve 70 boundary',()=>{
  for(const level of ['A1','A2','B1','B2','C1','C2']){
    const g=gradeGuidedConversation(level,answer({comprehensibility:2,languageControl:0,turnTaking:0,turnTakingTested:true}),spoken);
    assert.equal(g.objectiveMet,true);
    assert.ok(g.score>=70);
  }
});
test('partial or unrelated speech cannot pass even with flawless grammar',()=>{
  const missing={action:'Ask what they liked most',opportunity:true,achieved:false,learnerTurnIndex:null,evidence:''};
  const g=gradeGuidedConversation('A2',answer({requiredActions:[actions[0],missing],comprehensibility:4,languageControl:4,turnTaking:4}),spoken);
  assert.equal(g.sufficientEvidence,true);
  assert.equal(g.objectiveMet,false);
  assert.ok(g.score<70);
  const none=gradeGuidedConversation('A2',answer({requiredActions:[{...missing,action:'React positively'},missing],comprehensibility:4,languageControl:4}),spoken);
  assert.equal(none.objectiveMet,false);
  assert.equal(none.taskCompletion,0);
});
test('partner takes the learner role: no grade, no failure',()=>{
  const g=gradeGuidedConversation('A2',answer({requiredActions:[{...actions[0],opportunity:false,achieved:false}]}),spoken);
  assert.equal(g.sufficientEvidence,false);
  assert.equal(g.retryable,false);
  assert.equal(g.score,undefined);
});
test('fabricated or partner-only evidence, incorrect index, missing components, and contradictory ratings are rejected',()=>{
  for(const overrides of [
    {requiredActions:[action('React','El arte moderno')]},
    {requiredActions:[action('React','Qué bien',9)]},
    {requiredActions:[]},
    {requiredActions:[actions[0],actions[0]]},
    {comprehensibility:1},
    {languageControl:'3'}
  ]) {
    const g=gradeGuidedConversation('A2',answer(overrides),spoken);
    assert.equal(g.sufficientEvidence,false);
    assert.equal(g.retryable,true);
    assert.equal(g.score,undefined);
  }
});
test('legacy independent/open conversation scoring remains unchanged',()=>{
  const old=scoreConversation('A2',answer({turnTakingTested:true}));
  assert.equal(old.score,68);
  assert.equal(old.objectiveMet,false);
  assert.equal(old.rubricVersion,'phase1-v1');
});
test('edge handler prepares guided inputs, consumes one grading request, and isolates legacy modes',async()=>{
  const realFetch=globalThis.fetch;
  let handler,modelCalls=0,quotaCalls=0,lastPrompt='',fixture=answer();
  globalThis.Deno={env:{get:()=> 'test-only'},serve:fn=>{handler=fn}};
  globalThis.fetch=async(url,options)=>{
    if(String(url).endsWith('/auth/v1/user'))return Response.json({id:'01234567-89ab-cdef-0123-456789abcdef'});
    if(String(url).endsWith('/rest/v1/rpc/consume_ai_service_usage')){quotaCalls++;return Response.json({allowed:true});}
    if(String(url)==='https://api.openai.com/v1/responses'){modelCalls++;lastPrompt=JSON.parse(options.body).input;return Response.json({output_text:JSON.stringify(fixture)});}
    throw Error('Unexpected network request: '+url);
  };
  try{
    await import('../supabase/functions/evaluate-conversation/index.ts');
    const claims=Buffer.from(JSON.stringify({role:'authenticated',sub:'test'})).toString('base64url');
    const post=async(body)=>handler(new Request('https://example.invalid',{method:'POST',headers:{Authorization:'Bearer x.'+claims+'.x','Content-Type':'application/json'},body:JSON.stringify(body)}));
    const body={level:'A2',mode:'lesson_assessment',scenario,turns:turns.map(t=>({...t,speaker:t.speaker==='Learner'?'You':t.speaker}))};
    const response=await post(body);
    assert.equal(response.status,200);
    const {evaluation}=await response.json();
    assert.equal(evaluation.score,88);
    assert.equal(evaluation.objectiveMet,true);
    assert.equal(modelCalls,1);
    assert.equal(quotaCalls,1);
    assert.match(lastPrompt,/Learner \[0\]: ¡Qué bien! ¿Qué te gustó más del museo\?/);
    assert.doesNotMatch(lastPrompt,/\[lip smack\]/);
    assert.match(lastPrompt,/GUIDED LESSON CONTRACT/);
    const noSpeech=await post({...body,turns:[{speaker:'You',source:'microphone',text:'[lip smack]'}]});
    assert.equal((await noSpeech.json()).evaluation.sufficientEvidence,false);
    assert.equal(modelCalls,1);
    fixture=answer({requiredActions:[action('React','invented words')]});
    const retry=await post(body);
    assert.equal(retry.status,502);
    fixture=answer({turnTakingTested:true});
    const legacy=await post({...body,mode:'open_practice'});
    assert.equal((await legacy.json()).evaluation.score,68);
    assert.doesNotMatch(lastPrompt,/GUIDED LESSON CONTRACT/);
    fixture=answer({turnTakingTested:true,taskResults:[{task:1,opportunity:true,learnerTurnIndex:0,taskCompletion:3,evidence:'Qué bien'},{task:2,opportunity:true,learnerTurnIndex:2,taskCompletion:2,evidence:'No, estuve'}]});
    const cumulative=await post({...body,mode:'cumulative_assessment',phase5Form:0});
    assert.equal(cumulative.status,200);
    const independent=(await cumulative.json()).evaluation;
    assert.equal(independent.phase5,true);
    assert.equal(independent.taskCompletion,2);
    assert.equal(independent.objectiveMet,false);
    assert.doesNotMatch(lastPrompt,/GUIDED LESSON CONTRACT/);
  }finally{globalThis.fetch=realFetch;delete globalThis.Deno;}
});

test('museum transcript with duplicated phrases supports the assigned question, not an optional later follow-up',()=>{
 const actual=prepareGuidedTurns([
  partner('Ayer fui al museo y me encantó.'),
  learner('¡Qué bien! ¿Qué te gustó más del museo ¡Qué bien'),
  partner('Me gustó el arte moderno. ¿Tú has visto algo así últimamente?'),
  learner('[lip smack ]No, no fui, no fui. Estuve ocupado.'),
  learner('Hasta luego.'),
  partner('Ah, entiendo. Cuídate.'),
  learner('Adiós'),partner('Adiós.')
 ]).filter(t=>t.speaker==='Learner');
 const rating=gradeGuidedConversation('A2',answer({requiredActions:[action('React positively','¡Qué bien!'),action('Ask what they liked most','¿Qué te gustó más del museo')]}),actual);
 assert.equal(rating.objectiveMet,true);
 assert.equal(rating.score,88);
 assert.equal(rating.turnTaking,null);
 assert.equal(rating.repairStrategy,null);
});
test('missing or explicitly untested rubric flags cannot create perfect interaction scores',()=>{
 for(const flags of [{},{turnTakingTested:false,repairTested:false}]){
  const r=scoreConversation('A2',{taskCompletion:4,comprehensibility:3,languageControl:3,turnTaking:4,repairStrategy:4,...flags});
  assert.equal(r.turnTakingTested,false);
  assert.equal(r.turnTaking,null);
  assert.equal(r.repairStrategy,null);
 }
});
