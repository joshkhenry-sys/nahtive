// Structural checks and level-scaled training contracts. These do not certify linguistic correctness.
const P7_READING:Record<string,{min:number,max:number,questions:number,goal:string}>={
 A1:{min:8,max:38,questions:1,goal:"one directly stated detail in a familiar notice or brief message"},
 A2:{min:18,max:65,questions:2,goal:"two distinct practical details or a reason in a short everyday message"},
 B1:{min:35,max:100,questions:3,goal:"sequence, cause, and main implication in a connected everyday account"},
 B2:{min:50,max:145,questions:3,goal:"position, supporting evidence, and a qualification in a realistic text"},
 C1:{min:65,max:180,questions:3,goal:"stance, implication, register or a supported inference in nuanced discourse"},
 C2:{min:75,max:210,questions:3,goal:"subtle implication, rhetorical effect, or evidence-supported ambiguity; no obscure trivia"}
};
const P7_LISTENING_MAX:Record<string,number>={A1:40,A2:52,B1:78,B2:135,C1:180,C2:220};
const p7Text=(v:any)=>typeof v==="string"&&v.trim().length>0;
const p7Key=(v:any)=>String(v??"").normalize("NFC").toLocaleLowerCase("es").replace(/[^\p{L}\p{N}]+/gu," ").trim();
const p7Words=(v:any)=>p7Key(v).split(" ").filter(Boolean).length;
function p7Answers(parent:any,model:string,errors:string[],name:string){
 const a=parent?.acceptedResponses;
 if(!Array.isArray(a)||a.length>3||a.some(x=>!p7Text(x)||String(x).length>500)||new Set([p7Key(model),...a.map(p7Key)]).size!==a.length+1)errors.push(name+" acceptedResponses must contain 0–3 distinct equivalent answers, excluding the model.");
}
export function addPhase7Schema(schema:any,level:string){
 const props=schema.properties;
 const str={type:"STRING"},answers={type:"ARRAY",items:str,minItems:0,maxItems:3};
 const question={type:"OBJECT",properties:{questionEn:str,options:{type:"ARRAY",items:str,minItems:3,maxItems:3},correct:str,explanation:str}};
 props.reading={type:"OBJECT",properties:{passageEs:str,...question.properties,additionalQuestions:{type:"ARRAY",items:question,minItems:P7_READING[level].questions-1,maxItems:P7_READING[level].questions-1}}};
 props.patternDrill.properties.acceptedResponses=answers;
 props.patternPractice={type:"OBJECT",properties:{...props.patternDrill.properties}};
 props.assemble.properties.acceptedResponses=answers;
 schema.required=Object.keys(props);
}
export function phase7Prompt(level:string){
 const r=P7_READING[level];
 return `PHASE 7 QUALITY CONTRACT:
- Reading is a distinct written Spanish text, NOT a transcript or paraphrase of blindListening, using the same objective in a fresh situation. Write ${r.min}–${r.max} words and exactly ${r.questions} total comprehension question(s): ${r.goal}. Each question tests a DIFFERENT idea, has three similarly plausible choices, one text-supported answer and a concise explanation grounded in the passage. Do not repeat the listening question or its correct answer. For the initial A1 greeting micro-scope, use only familiar words, names and very simple short lines.
- Provide TWO controlled-production exercises, patternDrill and patternPractice, with distinct target responses and different contexts while practicing the SAME grammar/discourse skill. First supported, then transfer to a new situation. Each cueEn MUST state the intended meaning and change (specific subject/time/object/register as relevant). Do not ask for a missing word without a meaning cue. For completion, cue specifies the complete target meaning and the learner may write a full sentence. Never show the complete target in baseEs or cueEn. No duplicate or artificial fill-in tasks.
- patternDrill, patternPractice and assemble.acceptedResponses are 0–3 independently grammatical, meaning-preserving natural Latin American Spanish alternatives; use [] when none is clear. Do not include the model itself or a distractor. Preserve explicitly required grammar; no forced pronouns, rigid word order or single-country vocabulary. At A1/A2 use everyday phrases; B1 connected meaning; B2–C2 purposeful independent construction, register and nuance, not sentence length alone.
- Reading and listening comprehension must require understanding actual source text, not guessing from absurd distractors or answer length. Listen first, then read new information. Use progressively richer contexts, ordinary-life goals and clear instructions.
- The speaking situation gives the goal only, never the Spanish answer (the optional hint holds the model). Provide an attainable single turn at A1; natural follow-up at A2; connected reasons/clarification at B1; supported positions and response to counterpoints at B2; nuance and flexible register at C1/C2.
- Avoid intentionally testing an untaught prerequisite. Recycle earlier grammar and vocabulary in a new context, not identical wording across exercises. Keep concise instructions and explanations. No new stage beyond the six existing activities.`;
}
export function validatePhase7(lesson:any,level:string){
 const errs:string[]=[],r=lesson?.reading,policy=P7_READING[level];
 if(!policy)return ["Unknown reading level"];
 const n=p7Words(r?.passageEs);
 if(n<policy.min||n>policy.max)errs.push(`reading.passageEs should contain ${policy.min}–${policy.max} level-appropriate Spanish words.`);
 if(p7Key(r?.passageEs)===p7Key(lesson?.blindListening?.promptEs))errs.push("reading passage must be distinct from listening");
 if(!Array.isArray(r?.additionalQuestions)||r.additionalQuestions.length!==policy.questions-1)errs.push("Reading question count must match the level");
 const passage=p7Key(r?.passageEs).split(" "),audio=p7Key(lesson?.blindListening?.promptEs).split(" ");
 // Long shared verbatim stretches are replay, not a new reading task. Do not reject beginner common chunks.
 if(passage.length>=20&&audio.length>=20){
  const grams=(w:string[])=>new Set(w.slice(0,-5).map((_,i)=>w.slice(i,i+6).join(" ")));
  const a=grams(audio),b=grams(passage),shared=[...a].filter(x=>b.has(x)).length;
  if(shared/Math.min(a.size,b.size)>=.75)errs.push("Reading recycles too much verbatim listening text");
 }
 if(!lesson?.blindListening?.options?.includes(lesson?.blindListening?.correct))errs.push("Listening key must exactly match an option");
 const qSeen=new Set([p7Key(lesson?.blindListening?.questionEn)]),aSeen=new Set([p7Key(lesson?.blindListening?.correct)]);
 for(const q of [r,...(Array.isArray(r?.additionalQuestions)?r.additionalQuestions:[])]){
  const qk=p7Key(q?.questionEn),ak=p7Key(q?.correct);
  if(!qk||!ak||!p7Text(q?.explanation)||!Array.isArray(q?.options)||q.options.length!==3||q.options.some((x:any)=>!p7Text(x))||new Set(q.options.map(p7Key)).size!==3||!q.options.includes(q?.correct)){errs.push("Reading question requires three distinct choices, exact answer key and explanation");continue;}
  if(qSeen.has(qk)||aSeen.has(ak))errs.push("Reading questions and answer keys must not duplicate listening or another reading question");
  qSeen.add(qk);aSeen.add(ak);
 }
 for(const [name,p] of [["patternDrill",lesson?.patternDrill],["patternPractice",lesson?.patternPractice]] as const){
  if(!p||!["transform","error_correction","register_shift","completion"].includes(p.activityType)||["baseEs","cueEn","correct","explanation","promptEn","grammarNote"].some(k=>!p7Text(p[k]))) {errs.push(name+" missing valid typed production exercise");continue;}
  if(p7Key(p.baseEs)===p7Key(p.correct))errs.push(name+" exposes the answer in the starting sentence");
  if(!Array.isArray(p.options)||p.options.length<2||p.options.some((x:any)=>!p7Text(x))||new Set(p.options.map(p7Key)).size!==p.options.length||!p.options.includes(p.correct))errs.push(name+" has invalid answer choices");
  p7Answers(p,p.correct,errs,name);
  if(Array.isArray(p.acceptedResponses)&&p.acceptedResponses.some((a:any)=>p.options?.some((o:any)=>p7Key(o)===p7Key(a)&&p7Key(o)!==p7Key(p.correct))))errs.push(name+" alternative collides with a distractor");
 }
 if(p7Key(lesson?.patternDrill?.correct)===p7Key(lesson?.patternPractice?.correct))errs.push("Second pattern must require a distinct response in a new context");
 p7Answers(lesson?.assemble,lesson?.assemble?.targetEs,errs,"assemble");
 if(p7Words(lesson?.blindListening?.promptEs)>P7_LISTENING_MAX[level])errs.push("Listening is too long for this level");
 const vocab=lesson?.chunkDrill?.vocabulary;
 if(Array.isArray(vocab)&&new Set(vocab.map(x=>p7Key(x?.es))).size!==vocab.length)errs.push("Vocabulary entries duplicate one another");
 return errs;
}
