// @ts-nocheck
const P6_BANK={"A1":{"agreement":{"label":"Present-tense agreement","items":[]},"question":{"label":"Question words","items":[]},"ser_estar":{"label":"Ser and estar","items":[]},"vocabulary":{"label":"Everyday words","items":[]}},"A2":{"time_tense":{"label":"Time and verb tense","items":[]},"infinitive":{"label":"Infinitive after a verb or preposition","items":[]},"command":{"label":"Everyday instructions","items":[]},"vocabulary":{"label":"Everyday services and plans","items":[]}},"B1":{"hypothetical":{"label":"Hypothetical outcomes","items":[]},"subjunctive":{"label":"Subjunctive in wishes and uncertain references","items":[]},"past_perfect":{"label":"Past events before other past events","items":[]},"vocabulary":{"label":"Vocabulary in everyday problem-solving","items":[]}},"B2":{"counterfactual":{"label":"Past counterfactuals","items":[]},"subjunctive":{"label":"Subjunctive in requirements and future conditions","items":[]},"hypothetical":{"label":"Qualified hypothetical reasoning","items":[]},"vocabulary":{"label":"Vocabulary for negotiation and clarification","items":[]}},"C1":{"counterfactual":{"label":"Condensed counterfactual arguments","items":[]},"contrast":{"label":"Corrective contrast and argument","items":[]},"regency":{"label":"Precise prepositional complements","items":[]},"concessive":{"label":"Concessive nuance","items":[]},"vocabulary":{"label":"Precise argument vocabulary","items":[]}},"C2":{"infinitive":{"label":"Compressed argument structures","items":[]},"counterfactual":{"label":"Counterfactual reasoning","items":[]},"contrast":{"label":"Precise corrective distinctions","items":[]},"concessive":{"label":"Hypothetical concessions","items":[]},"vocabulary":{"label":"Precise vocabulary for subtle distinctions","items":[]}}};
// Phase 6: evidence-based practice scheduling, separate from proficiency.
const P6_DAY=86400000;
const P6_GENERAL={listening:'Listening comprehension',reading:'Reading comprehension',vocabulary:'Vocabulary retrieval',grammar:'Grammar accuracy',construction:'Sentence construction',speaking:'Spoken communication',pronunciation:'Pronunciation practice',writing:'Written communication'};
const P6_THRESHOLDS={pronunciation:75};
function p6Label(level,topic){return P6_BANK[level]?.[topic]?.label||P6_GENERAL[topic]||null;}
function p6Key(r){return r.level_code+'|'+r.topic+'|'+r.source_key;}
function p6Valid(r,level,now=Date.now()){
 return !!r&&!!P6_BANK[level]&&r.level_code===level&&!!p6Label(level,r.topic)&&typeof r.source_key==='string'&&/^(lesson|assessment|practice|pronunciation):[A-Za-z0-9:_-]{1,180}$/.test(r.source_key)&&Number.isInteger(r.score)&&r.score>=0&&r.score<=100&&Number.isFinite(Date.parse(r.recorded_at))&&Date.parse(r.recorded_at)<=now+300000;
}
function p6Rows(rows,level,now=Date.now()){
 const map=new Map();for(const r of rows||[]){if(!p6Valid(r,level,now))continue;const key=p6Key(r);if(!map.has(key)||Date.parse(r.recorded_at)<Date.parse(map.get(key).recorded_at))map.set(key,r);}
 return [...map.values()].sort((a,b)=>Date.parse(b.recorded_at)-Date.parse(a.recorded_at)||a.source_key.localeCompare(b.source_key));
}
// Group checks in the same lesson/form or practice session. Multiple mistakes in one session do not prove recurrence.
function p6Source(r){const p=r.source_key.split(':');return p[0]==='lesson'||p[0]==='pronunciation'?p[1]:p[0]==='assessment'?p.slice(0,3).join(':'):p[0]==='practice'?p.slice(0,3).join(':'):r.source_key;}
function p6Threshold(topic){return P6_THRESHOLDS[topic]||80;}
function p6Plan(rows,level,now=Date.now()){
 const recent=p6Rows(rows,level,now).filter(r=>Date.parse(r.recorded_at)>=now-60*P6_DAY),topics=new Map();
 for(const r of recent){if(!topics.has(r.topic))topics.set(r.topic,[]);topics.get(r.topic).push(r);}
 const result=[];
 for(const [topic,events] of topics){
  const threshold=p6Threshold(topic),groups=new Map();
  for(const r of events){const s=p6Source(r);if(!groups.has(s))groups.set(s,{score:r.score,at:Date.parse(r.recorded_at),key:s,source:r.source_key});else{const g=groups.get(s);g.score=Math.min(g.score,r.score);g.at=Math.max(g.at,Date.parse(r.recorded_at));}}
  const samples=[...groups.values()].sort((a,b)=>b.at-a.at).slice(0,6),first=samples[0],second=samples[1];
  const freshFailure=samples.find(x=>x.score<threshold),failures=samples.filter(x=>x.score<threshold);
  if(!freshFailure)continue;
  // Two successful, distinct opportunities at least 24h apart after the most recent miss retire the focus.
  const passes=samples.filter(x=>x.score>=threshold&&x.at>freshFailure.at);
  if(passes.length>=2&&passes[0].at-passes.at(-1).at>=P6_DAY)continue;
  const practice=events.filter(x=>x.source_key.startsWith('practice:'));
  const latestPractice=practice[0],due=latestPractice?Date.parse(latestPractice.recorded_at)+P6_DAY:now;
  // One evidence-based focus per learner, not an endless list.
  result.push({topic,label:p6Label(level,topic),recurring:failures.length>=2,misses:failures.length,checks:samples.length,latest:first.score,at:freshFailure.at,due,hasPractice:!!P6_BANK[level]?.[topic],ranking:(P6_BANK[level]?.[topic]?5:0)+(failures.length>=2?35:0)+Math.min(failures.length,3)*8+(100-freshFailure.score)/2});
 }
 return result.sort((a,b)=>b.ranking-a.ranking||b.at-a.at||a.topic.localeCompare(b.topic));
}
function p6NextItems(rows,level,topic,now=Date.now()){
 const items=P6_BANK[level]?.[topic]?.items||[],recent=p6Rows(rows,level,now).filter(r=>r.topic===topic&&r.source_key.startsWith('practice:'));
 if(recent.length&&now-Date.parse(recent[0].recorded_at)<P6_DAY)return [];
 const seen=new Map();for(const r of recent){const item=r.source_key.split(':')[3];if(!seen.has(item))seen.set(item,Date.parse(r.recorded_at));}
 // Unseen first; replay only a week after its last presentation.
 return items.filter(q=>!seen.has(q.id)||now-seen.get(q.id)>=7*P6_DAY).sort((a,b)=>(seen.get(a.id)||0)-(seen.get(b.id)||0)).slice(0,2);
}
function p6AnswerKey(s){return String(s||'').normalize('NFC').toLowerCase().trim().replace(/[¿?¡!.,;:]$/g,'').replace(/^[¿¡]/,'').replace(/\s+/g,' ').trim();}
function p6Answer(item,answer){return item.answers.some(s=>p6AnswerKey(s)===p6AnswerKey(answer));}
// Only infer a specific contrast when exactly one aligned token differs. A mismatch can be a focus, not a diagnosis.
function p6Contrast(level,expected,actual){
 if(level!=='A1')return null;
 const a=p6AnswerKey(expected).split(' '),b=p6AnswerKey(actual).split(' ');if(a.length!==b.length||a.length>32)return null;
 const dif=a.map((w,i)=>w===b[i]?null:[w,b[i]]).filter(Boolean);if(dif.length!==1)return null;
 const [x,y]=dif[0],ser=['soy','eres','es','somos','son'],estar=['estoy','estás','está','estamos','están'];
 if((ser.includes(x)&&estar.includes(y))||(estar.includes(x)&&ser.includes(y)))return 'ser_estar';
 const families=[ser,estar,['tengo','tienes','tiene','tenemos','tienen'],['vivo','vives','vive','vivimos','viven'],['hablo','hablas','habla','hablamos','hablan'],['trabajo','trabajas','trabaja','trabajamos','trabajan'],['estudio','estudias','estudia','estudiamos','estudian'],['voy','vas','va','vamos','van']];
 if(families.some(f=>f.includes(x)&&f.includes(y)))return 'agreement';
 if(['qué','quién','dónde','cómo','cuándo','cuánto'].includes(x)&&['qué','quién','dónde','cómo','cuándo','cuánto'].includes(y))return 'question';
 return null;
}
// Only use the earliest saved check for each distinct Phase 5 form as a historical coaching signal.
// Rechecks still contribute to the proficiency system, but repeating a fixed item cannot inflate Phase 6.
function p6LegacyEvidence(entries,level,now=Date.now()){
 const forms=new Map();
 for(const e of entries||[]){
  const id=e.evidence_id||e.id,at=e.recorded_at||e.at;
  if(typeof id!=='string'||!/^phase5:(listening|reading|language|construction|speaking|writing):[01]:/.test(id)||!Number.isFinite(Date.parse(at))||Date.parse(at)>now+300000||Date.parse(at)<now-60*P6_DAY)continue;
  const [,domain,form]=id.split(':'),key=domain+':'+form;
  if(!forms.has(key)||Date.parse(at)<Date.parse(forms.get(key).at))forms.set(key,{domain,form,at,scores:e.scores||{}});
 }
 const rows=[];
 for(const {domain,form,at,scores} of forms.values()){
  const keys=domain==='language'?['grammar','vocabulary']:domain==='writing'?['writing','grammar','vocabulary']:[domain];
  for(const topic of keys){const score=scores[topic];if(typeof score==='number'&&Number.isFinite(score)&&score>=0&&score<=100)rows.push({level_code:level,topic,source_key:'assessment:'+domain+':'+form+':legacy',score:Math.round(score),recorded_at:at});}
 }
 return rows;
}

export {p6Plan,p6LegacyEvidence};
