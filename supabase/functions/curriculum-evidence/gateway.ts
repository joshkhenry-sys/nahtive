// Service-only canonical task evidence, not CEFR certification or acoustic proof.
type Row=Record<string,any>;
type GatewayDeps={
 authenticate:(authorization:string)=>Promise<string|null>;
 authorizePilot:(user:string,lessonId:string)=>Promise<boolean>;
 rpc:(name:string,body:Row)=>Promise<Row|boolean>;
 assess:(name:string,authorization:string,body:Row)=>Promise<{status:number;body:Row}>;
};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STAGES=new Set(['listening','grammar','lexis','communication']);
const LEVELS=new Set(['A1','A2','B1','B2','C1','C2']);
const key=(v:unknown)=>String(v??'').normalize('NFC').toLocaleLowerCase('es').replace(/[¿?¡!.,;:()"“”]/g,'').replace(/\s+/g,' ').trim();
const exact=(answer:string,targets:unknown[])=>targets.some(v=>typeof v==='string'&&key(v)!==''&&key(answer)===key(v));
const percent=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=100;
const writingThreshold=(level:string)=>level==='A1'?80:level==='A2'?85:90;
const response=(status:number,body:Row)=>({status,body});
const strict=(v:unknown):v is Row=>!!v&&typeof v==='object'&&!Array.isArray(v);
async function fingerprint(input:unknown){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(input)));
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
type Payload={lessonId:string;taskIndex:number;assisted:boolean}&({stage:'communication';turns:{speaker:string;source:string;text:string}[]}|{stage:'listening'|'grammar'|'lexis';answer:string;mode?:'bank'|'guided'|'independent'});
function firstPayload(x:Row):Payload|null{
 const fields=new Set(['lessonId','stage','taskIndex','assisted','answer','turns','mode']);
 if(Object.keys(x).some(k=>!fields.has(k))||typeof x.lessonId!=='string'||!/^GEN-[0-9a-f-]{36}$/i.test(x.lessonId)||!UUID.test(x.lessonId.slice(4))||!STAGES.has(x.stage)||!Number.isInteger(x.taskIndex)||x.taskIndex<0||x.taskIndex>1||typeof x.assisted!=='boolean')return null;
 if(x.stage==='communication'){
  if(x.answer!==undefined||x.mode!==undefined||!Array.isArray(x.turns)||x.turns.length<1||x.turns.length>24)return null;
  const turns=[];
  for(const t of x.turns){
   if(!strict(t)||!['You','Conversation partner'].includes(t.speaker)||typeof t.text!=='string'||t.text.length>700)return null;
   if(t.speaker==='You'&&t.source!=='microphone')continue;
   if(t.text.trim())turns.push({speaker:t.speaker,source:t.speaker==='You'?'microphone':'assistant_audio',text:t.text.trim()});
  }
  if(!turns.some(t=>t.speaker==='You'))return null;
  return {lessonId:x.lessonId,stage:'communication',taskIndex:x.taskIndex,assisted:x.assisted,turns};
 }
 if(x.turns!==undefined||typeof x.answer!=='string'||!x.answer.trim()||x.answer.length>1000)return null;
 if(x.stage==='lexis'&&!['bank','guided','independent'].includes(x.mode))return null;
 if(x.mode!==undefined&&(x.stage!=='lexis'||!['bank','guided','independent'].includes(x.mode)||(x.mode!=='independent'&&!x.assisted)))return null;
 return {lessonId:x.lessonId,stage:x.stage as 'listening'|'grammar'|'lexis',taskIndex:x.taskIndex,assisted:x.assisted,answer:x.answer.trim(),...(x.mode?{mode:x.mode}:{})};
}
function exactWriting(target:string,met=true):Row{
 return {score:met?100:0,task:met?100:0,grammar:met?100:0,construction:met?100:0,spelling:met?100:0,feedback:met?'Correct response.':'Review the word bank and try again.',correction:target};
}
function writingGrade(result:Row,level:string){
 if(!['score','task','grammar','construction','spelling'].every(k=>percent(result[k]))||typeof result.feedback!=='string'||typeof result.correction!=='string')return null;
 const threshold=writingThreshold(level),met=result.task>=90&&result.score>=threshold;
 return {score:met?Math.round(result.score):Math.min(Math.round(result.score),threshold-1),criterion:met,result};
}
export async function handleEvidence(authorization:string,input:unknown,deps:GatewayDeps):Promise<{status:number;body:Row}>{
 if(!authorization.startsWith('Bearer '))return response(401,{error:'Sign in again.'});
 let user:string|null;
 try{user=await deps.authenticate(authorization);}catch{return response(503,{error:'Sign-in verification unavailable.'});}
 if(!user||!UUID.test(user))return response(401,{error:'Sign in again.'});
 const x=strict(input)?firstPayload(input):null;
 if(!x)return response(400,{error:'Invalid evidence submission.',code:'invalid_evidence'});
 try{if(!await deps.authorizePilot(user,x.lessonId))return response(403,{error:'This lesson is outside the private A1–A2 pilot.',code:'pilot_unavailable'});}catch{return response(503,{error:'Pilot eligibility unavailable. Retry the same response.',code:'pilot_check_unavailable'});}
 const args={p_user:user,p_lesson:x.lessonId,p_stage:x.stage,p_task:x.taskIndex};
 let claim:Row;
 try{claim=await deps.rpc('claim_curriculum_stage_v9',{...args,p_fingerprint:await fingerprint(x),p_assisted:x.assisted}) as Row;}catch{return response(503,{error:'Evidence service unavailable. Retry the same response.'});}
 if(claim.status==='recorded')return response(200,{...claim.result,evidence:{score:claim.score,criterionMet:claim.criterionMet,eligible:claim.eligible,source:'server_scored_task'}});
 if(claim.status!=='claimed'){
  const status=claim.status==='not_owned'?404:claim.status==='invalid_task'?400:409;
  return response(status,{error:claim.status==='not_owned'?'Reviewed lesson not found.':claim.status==='retired'?'This lesson version has retired; practice is still available.':claim.status==='processing'?'Your first response is being assessed. Retry shortly.':'The first response is already saved or awaiting review. Later attempts are practice only.',code:claim.status});
 }
 const lease=claim.lease;
 const release=async(noObservation=false)=>{try{await deps.rpc('release_curriculum_stage_v9',{...args,p_lease:lease,p_no_observation:noObservation});}catch{/* lease expires; fingerprint and first answer are retained */}};
 const fail=async(status:number,body:Row)=>{await release();return response(status,body);};
 try{
  if(!UUID.test(lease)||!['A1','A2'].includes(claim.level)||!LEVELS.has(claim.level)||!strict(claim.lesson)||!strict(claim.objective))throw Error('Invalid canonical task');
  let grade:{score:number;criterion:boolean;result:Row}|null=null;
  const lesson=claim.lesson,level=claim.level;
  if(x.stage==='listening'){
   const q=lesson.blindListening;
   if(!strict(q)||!Array.isArray(q.options)||typeof q.correct!=='string'||!q.options.includes(q.correct))throw Error('Invalid canonical listening task');
   // Reject arbitrary answer text: the submitted choice must be one issued option.
   const choice=q.options.find((v:unknown)=>typeof v==='string'&&v.normalize('NFC').trim()===x.answer?.normalize('NFC').trim());
   if(choice===undefined){await release(true);return response(400,{error:'Choose an option from the issued lesson.',code:'invalid_choice'});}
   const met=choice===q.correct;grade={score:met?100:0,criterion:met,result:{correct:met,score:met?100:0}};
  }else if(x.stage==='grammar'||x.stage==='lexis'){
   const task=x.stage==='grammar'?(x.taskIndex===0?lesson.patternDrill:lesson.patternPractice):lesson.assemble;
   if(!strict(task))throw Error('Invalid canonical writing task');
   const target=x.stage==='grammar'?task.correct:task.targetEs;
   const cue=x.stage==='grammar'?task.cueEn:task.promptEn;
   if(typeof target!=='string'||!target.trim()||typeof cue!=='string'||!cue.trim())throw Error('Invalid writing cue');
   let result:Row;
   const match=exact(x.answer!,[target,...(Array.isArray(task.acceptedResponses)?task.acceptedResponses:[]),task.missingWord]);
   if(match)result=exactWriting(target);
   else if(x.stage==='lexis'&&x.mode==='bank')result=exactWriting(target,false);
   else{
    const canonicalCue=x.stage==='lexis'?cue+' Required lexical evidence: '+claim.objective.description+'; '+claim.objective.evidence+'; use the taught lexical expression where specified.':cue;
    const r=await deps.assess('assess-writing',authorization,{answer:x.answer,target,cue:canonicalCue.slice(0,1000),base:x.stage==='grammar'?String(task.baseEs||''):'',level});
    if(r.status!==200)return await fail(r.status,r.body);
    result=r.body;
   }
   grade=writingGrade(result,level);
  }else if(x.stage==='communication'){
   const scenario=lesson.opiScenario?.situationEn;
   if(typeof scenario!=='string'||!scenario.trim())throw Error('Invalid canonical speaking scenario');
   const r=await deps.assess('evaluate-conversation',authorization,{turns:x.turns,level,scenario,mode:'lesson_assessment',lessonTitle:String(lesson.title||''),objective:claim.objective});
   if(r.status!==200)return await fail(r.status,r.body);
   const e=r.body.evaluation;
   if(strict(e)&&e.sufficientEvidence===false){await release(true);return response(200,{evaluation:e,evidence:null});}
   if(strict(e)&&e.sufficientEvidence===true&&e.rubricVersion==='guided-objective-v2'&&percent(e.score)&&typeof e.objectiveMet==='boolean'){
    grade={score:Math.round(e.score),criterion:e.objectiveMet,result:{evaluation:e}};
   }
  }
  if(!grade)throw Error('Assessment response invalid');
  const done=await deps.rpc('finish_curriculum_stage_v9',{...args,p_lease:lease,p_score:grade.score,p_criterion:grade.criterion,p_result:grade.result}) as Row;
  if(done.status!=='recorded')return await fail(409,{error:'Evidence was not committed. Retry the same response.',code:done.status});
  return response(200,{...done.result,evidence:{score:done.score,criterionMet:done.criterionMet,eligible:done.eligible,source:'server_scored_task'}});
 }catch{return await fail(503,{error:'Assessment unavailable. Your first response can be retried.',code:'evidence_unavailable'});}
}
