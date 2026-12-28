import fs from "node:fs";
import { fileURLToPath } from "node:url";
export const LEVELS = ["A1","A2","B1","B2","C1","C2"];
const DAY = 86_400_000;
const INTERVALS = [1,3,7,21,45]; // pilot hypotheses; not certified mastery thresholds
const norm = s => String(s??"").normalize("NFC").trim().toLowerCase().replace(/\s+/g," ");
const text = s => typeof s==="string" && s.trim().length>0;
const instant = n => Number.isSafeInteger(n) && n >= 0 && n <= 8.64e15 - 45*DAY;
const sourceKey = s => [s.lessonId,s.objectiveId,s.contentVersion].join("|");

/** Counts explicit vocabulary labels, NOT inflected occurrences or proven learning. */
export function auditInventory(inventory) {
  const across = new Map();
  const levels = LEVELS.map(level=>{
    const lessons=inventory.lessons.filter(l=>l.level===level), occurrences=new Map();
    for (const l of lessons) for (const [es] of l.vocabulary) {
      const k=norm(es);
      if(!occurrences.has(k)) occurrences.set(k,new Set());
      occurrences.get(k).add(l.objectiveId);
      if(!across.has(k)) across.set(k,new Set());
      across.get(k).add(level);
    }
    return {level,lessons:lessons.length,distinctLabels:occurrences.size,explicitListings:lessons.reduce((n,l)=>n+l.vocabulary.length,0),singleObjective:[...occurrences.values()].filter(a=>a.size===1).length,grammarObjectives:new Set(lessons.filter(l=>l.grammar).map(l=>l.objectiveId)).size};
  });
  return {levels,distinctAcrossLevels:across.size,labelsInMultipleLevels:[...across.values()].filter(s=>s.size>1).length};
}

export function validateRetention(inventory,bank) {
  const errors=[];
  if(inventory?.version!==1||!Array.isArray(inventory.lessons)||bank?.version!==1||bank?.status!=="draft"||!Array.isArray(bank.cards))return ["invalid draft contract"];
  const lessons=new Map(), cardIds=new Set(), variantIds=new Set();
  for(const l of inventory.lessons){
    if(lessons.has(l.id))errors.push("duplicate lesson "+l.id);
    lessons.set(l.id,l);
    if(!text(l.id)||!text(l.objectiveId)||!LEVELS.includes(l.level)||!Number.isInteger(l.contentVersion)||l.contentVersion<1||!Array.isArray(l.vocabulary)||!l.vocabulary.every(v=>Array.isArray(v)&&v.length===2&&v.every(text)))errors.push("invalid lesson "+l.id);
  }
  for(const c of bank.cards){
    const fail=m=>errors.push(c.id+": "+m);
    if(cardIds.has(c.id))fail("duplicate card");
    cardIds.add(c.id);
    if(!LEVELS.includes(c.level)||!["lexis","grammar"].includes(c.kind)||!text(c.target)||c.status!=="draft_native_review_required")fail("invalid card or publication gate");
    if(!Array.isArray(c.sources)||!c.sources.length||new Set(c.sources.map(sourceKey)).size!==c.sources.length)fail("missing or duplicate source");
    else for(const s of c.sources){
      const l=lessons.get(s.lessonId);
      if(!l||l.level!==c.level||l.objectiveId!==s.objectiveId||l.contentVersion!==s.contentVersion){fail("unverified lesson/version link");continue;}
      if(c.kind==="lexis"&&(!text(c.sourceExpression)||!Array.isArray(c.approvedSourceGlosses)||!l.vocabulary.some(([es,en])=>norm(es)===norm(c.sourceExpression)&&c.approvedSourceGlosses.some(g=>norm(g)===norm(en)))))fail("expression/gloss not taught in linked source");
      if(c.kind==="grammar"&&(!l.grammar||l.objectiveId!==c.sourceGrammarObjective))fail("grammar source not linked");
    }
    if(!Array.isArray(c.variants)||c.variants.length<3){fail("at least three distinct transfer variants required");continue;}
    const prompts=new Set(),models=new Set();
    for(const v of c.variants){
      if(variantIds.has(v.id))fail("duplicate variant ID");
      variantIds.add(v.id);
      if(!text(v.id)||!v.id.startsWith(c.id+"-V")||!text(v.promptEn)||!text(v.modelEs)||norm(v.promptEn)===norm(v.modelEs)||v.evaluation!=="meaning_and_target_in_context")fail("invalid transfer variant");
      if(prompts.has(norm(v.promptEn))||models.has(norm(v.modelEs)))fail("duplicate prompt or model");
      prompts.add(norm(v.promptEn));models.add(norm(v.modelEs));
    }
  }
  for(const level of LEVELS)for(const [kind,count] of [["lexis",4],["grammar",2]])if(bank.cards.filter(c=>c.level===level&&c.kind===kind).length!==count)errors.push(level+": wrong pilot count for "+kind);
  return errors;
}

/** Enrollment requires a trusted event confirming the specific item was actually taught from a linked source.
 * A completed lesson by itself, or a self-declared exposure, is not evidence of item exposure.
 */
export function enroll(card,exposure){
  if(!exposure||exposure.cardId!==card.id||exposure.itemTaught!==true||!instant(exposure.at)||!card.sources.some(s=>sourceKey(s)===sourceKey(exposure)))return null;
  return {cardId:card.id,exposureAt:exposure.at,lastAttemptAt:null,dueAt:exposure.at+DAY,successStreak:0,usedVariantIds:[],heardAttemptIds:[],needsFreshVariant:false};
}
function validState(card,s){
  return s&&s.cardId===card.id&&instant(s.exposureAt)&&instant(s.dueAt)&&(s.lastAttemptAt===null||instant(s.lastAttemptAt))&&Number.isInteger(s.successStreak)&&s.successStreak>=0&&Array.isArray(s.usedVariantIds)&&Array.isArray(s.heardAttemptIds);
}
/** Returns status and a new state. No answer matching or automatic grading is performed here.
 * 'outcome' is a separate trusted reviewer's level-appropriate judgement of target retrieval.
 */
export function recordRetrieval(card,state,e){
  if(!validState(card,state)||!e||!text(e.attemptId)||!instant(e.at)||e.at<state.exposureAt||(state.lastAttemptAt!==null&&e.at<=state.lastAttemptAt)||!card.variants.some(v=>v.id===e.variantId))return {status:"invalid",state};
  if(state.heardAttemptIds.includes(e.attemptId))return {status:"duplicate_attempt",state};
  if(e.technicalFailure!==false||e.evidenceAvailable!==true||e.outcome==="unobservable"){
    // A failed recording is not a failed retrieval. If the prompt was seen,
    // retire it from unseen evidence without changing the review date or streak.
    if(e.promptSeen===true){
      const usedVariantIds=[...new Set([...state.usedVariantIds,e.variantId])];
      return {status:"unobservable",state:{...state,lastAttemptAt:e.at,usedVariantIds,heardAttemptIds:[...state.heardAttemptIds,e.attemptId],needsFreshVariant:!card.variants.some(v=>!usedVariantIds.includes(v.id))}};
    }
    return {status:"unobservable",state};
  }
  if(!["met","partly_met","not_met"].includes(e.outcome))return {status:"invalid",state};
  if(e.at<state.dueAt||state.usedVariantIds.includes(e.variantId)||e.assisted!==false||e.firstIndependentAttempt!==true){
    // Exposure to a prompt/model invalidates that variant as later unseen evidence.
    const usedVariantIds=[...new Set([...state.usedVariantIds,e.variantId])];
    return {status:"practice_only",state:{...state,lastAttemptAt:e.at,usedVariantIds,heardAttemptIds:[...state.heardAttemptIds,e.attemptId],needsFreshVariant:!card.variants.some(v=>!usedVariantIds.includes(v.id))}};
  }
  const successStreak=e.outcome==="met"?state.successStreak+1:0;
  const interval=INTERVALS[Math.min(successStreak,INTERVALS.length-1)];
  const usedVariantIds=[...state.usedVariantIds,e.variantId];
  return {status:e.outcome==="met"?"retrieved":"revisit",state:{...state,lastAttemptAt:e.at,dueAt:e.at+interval*DAY,successStreak,usedVariantIds,heardAttemptIds:[...state.heardAttemptIds,e.attemptId],needsFreshVariant:!card.variants.some(v=>!usedVariantIds.includes(v.id))}};
}
/** Keep new learning available; return a bounded due review queue, never force payment or progression. */
export function dueQueue(cards,states,now,limit=6){
  if(!instant(now)||!Number.isInteger(limit)||limit<0||limit>20)throw Error("invalid queue parameters");
  const byId=new Map(cards.map(c=>[c.id,c]));
  const actionable=[],needsFreshVariant=[];
  for(const s of states){
    const c=byId.get(s.cardId);
    if(!c||!validState(c,s)||s.dueAt>now)continue;
    const v=c.variants.find(v=>!s.usedVariantIds.includes(v.id));
    if(!v){needsFreshVariant.push({cardId:c.id,dueAt:s.dueAt});continue;}
    actionable.push({cardId:c.id,variantId:v.id,promptEn:v.promptEn,dueAt:s.dueAt,successStreak:s.successStreak,level:c.level});
  }
  actionable.sort((a,b)=>a.successStreak-b.successStreak||a.dueAt-b.dueAt||a.cardId.localeCompare(b.cardId));
  return {reviews:actionable.slice(0,limit),remainingDue:Math.max(0,actionable.length-limit),needsFreshVariant};
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
 const inventory=JSON.parse(fs.readFileSync(new URL("./inventory.json",import.meta.url),"utf8"));
 const bank=JSON.parse(fs.readFileSync(new URL("./cards.json",import.meta.url),"utf8"));
 const errors=validateRetention(inventory,bank);
 if(errors.length){console.error(errors.join("\n"));process.exitCode=1;}else console.log(JSON.stringify({cards:bank.cards.length,variants:bank.cards.flatMap(c=>c.variants).length,...auditInventory(inventory)},null,2));
}
