import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {auditInventory,validateRetention,enroll,recordRetrieval,dueQueue} from "./retention.mjs";
const get=f=>JSON.parse(fs.readFileSync(new URL("./"+f+".json",import.meta.url),"utf8"));
const DAY=86400000, T=Date.UTC(2026,11,28), bank=get("cards"), inventory=get("inventory"), card=bank.cards[0];
const state=()=>enroll(card,{cardId:card.id,...card.sources[0],itemTaught:true,at:T});
const event=(i=0,at=T+DAY,overrides={})=>({attemptId:"attempt-"+i,variantId:card.variants[i].id,at,evidenceAvailable:true,technicalFailure:false,assisted:false,firstIndependentAttempt:true,outcome:"met",...overrides});
test("all links and 36 draft cards pass",()=>assert.deepEqual(validateRetention(inventory,bank),[]));
test("audit matches 512 lessons, 2037 vocabulary listings and 69 grammar objectives",()=>{let a=auditInventory(inventory);assert.equal(a.levels.reduce((n,l)=>n+l.lessons,0),512);assert.equal(a.levels.reduce((n,l)=>n+l.explicitListings,0),2037);assert.equal(a.levels.reduce((n,l)=>n+l.grammarObjectives,0),69);});
test("an invalid version cannot be linked",()=>{let b=get("cards");b.cards[0].sources[0].contentVersion=99;assert.ok(validateRetention(inventory,b).some(x=>x.includes("unverified lesson/version")));});
test("wrong sense is not accepted as a taught link",()=>{let b=get("cards");b.cards[0].approvedSourceGlosses=["unrelated meaning"];assert.ok(validateRetention(inventory,b).some(x=>x.includes("expression/gloss")));});
test("grammar link must match actual objective",()=>{let b=get("cards");b.cards[4].sourceGrammarObjective="A1-U02-OBJ3";assert.ok(validateRetention(inventory,b).some(x=>x.includes("grammar source")));});
test("duplicate task variants fail",()=>{let b=get("cards");b.cards[0].variants[1].promptEn=b.cards[0].variants[0].promptEn;assert.ok(validateRetention(inventory,b).some(x=>x.includes("duplicate prompt")));});
test("unreviewed bank cannot mark cards published",()=>{let b=get("cards");b.cards[0].status="published";assert.ok(validateRetention(inventory,b).some(x=>x.includes("publication gate")));});
test("exposure requires specific verified item source",()=>{assert.equal(enroll(card,{cardId:card.id,...card.sources[0],itemTaught:false,at:T}),null);assert.equal(enroll(card,{cardId:card.id,...card.sources[0],contentVersion:99,itemTaught:true,at:T}),null);assert.equal(enroll(card,{cardId:"wrong",...card.sources[0],itemTaught:true,at:T}),null);assert.equal(state().dueAt,T+DAY);});
test("due independent retrieval grows interval 3 then 7 then 21 days",()=>{let s=state();for(const [i,days] of [[0,3],[1,7],[2,21]]){const at=s.dueAt;let r=recordRetrieval(card,s,event(i,at));assert.equal(r.status,"retrieved");s=r.state;assert.equal(s.dueAt,at+days*DAY);assert.equal(s.successStreak,i+1);}assert.equal(s.needsFreshVariant,true);});
test("a partly met response resets interval without marking proficiency",()=>{let s=recordRetrieval(card,state(),event()).state;let r=recordRetrieval(card,s,event(1,s.dueAt,{outcome:"partly_met"}));assert.equal(r.status,"revisit");assert.equal(r.state.successStreak,0);assert.equal(r.state.dueAt,s.dueAt+DAY);});
test("early practice cannot promote retention and consumes seen variant",()=>{let s=state();let r=recordRetrieval(card,s,event(0,T+1000));assert.equal(r.status,"practice_only");assert.equal(r.state.dueAt,s.dueAt);assert.equal(r.state.successStreak,0);assert.deepEqual(r.state.usedVariantIds,[card.variants[0].id]);});
test("assisted attempt cannot promote retention",()=>{let s=state();let r=recordRetrieval(card,s,event(0,s.dueAt,{assisted:true}));assert.equal(r.status,"practice_only");assert.equal(r.state.dueAt,s.dueAt);assert.equal(r.state.successStreak,0);});
test("technical failure does not count or defer due review",()=>{let s=state();let r=recordRetrieval(card,s,event(0,s.dueAt,{technicalFailure:true}));assert.equal(r.status,"unobservable");assert.deepEqual(r.state,s);});
test("missing evidence remains unobservable",()=>{let s=state();let r=recordRetrieval(card,s,event(0,s.dueAt,{evidenceAvailable:false}));assert.equal(r.status,"unobservable");assert.deepEqual(r.state,s);});
test("same attempt cannot advance twice even with different timestamp",()=>{let s=recordRetrieval(card,state(),event()).state;let r=recordRetrieval(card,s,event(1,s.dueAt,{attemptId:"attempt-0"}));assert.equal(r.status,"duplicate_attempt");assert.deepEqual(r.state,s);});
test("a previously seen prompt cannot extend the streak",()=>{let s=recordRetrieval(card,state(),event()).state;let r=recordRetrieval(card,s,event(0,s.dueAt,{attemptId:"new"}));assert.equal(r.status,"practice_only");assert.equal(r.state.successStreak,1);assert.equal(r.state.dueAt,s.dueAt);});
test("unknown variant and chronological reversal fail closed",()=>{let s=state();assert.equal(recordRetrieval(card,s,event(0,T+DAY,{variantId:"unknown"})).status,"invalid");assert.equal(recordRetrieval(card,s,event(0,T-1)).status,"invalid");});
test("queue has no early reviews and exposes no model answers",()=>{let s=state();assert.equal(dueQueue([card],[s],T).reviews.length,0);let q=dueQueue([card],[s],s.dueAt);assert.equal(q.reviews.length,1);assert.equal(q.reviews[0].modelEs,undefined);assert.equal(q.reviews[0].variantId,card.variants[0].id);});
test("queue cap leaves due work visible and does not lock progression",()=>{let cards=bank.cards.slice(0,8),states=cards.map(c=>enroll(c,{cardId:c.id,...c.sources[0],itemTaught:true,at:T}));let q=dueQueue(cards,states,T+DAY,6);assert.equal(q.reviews.length,6);assert.equal(q.remainingDue,2);});
test("exhausted variants request fresh authored prompts rather than recycling as evidence",()=>{let s=state();for(let i=0;i<3;i++)s=recordRetrieval(card,s,event(i,s.dueAt)).state;let q=dueQueue([card],[s],s.dueAt);assert.equal(q.reviews.length,0);assert.deepEqual(q.needsFreshVariant,[{cardId:card.id,dueAt:s.dueAt}]);});
test("failed capture after the prompt was seen retires it without penalizing skill",()=>{let s=state();let r=recordRetrieval(card,s,event(0,s.dueAt,{technicalFailure:true,promptSeen:true}));assert.equal(r.status,"unobservable");assert.equal(r.state.dueAt,s.dueAt);assert.equal(r.state.successStreak,s.successStreak);assert.deepEqual(r.state.usedVariantIds,[card.variants[0].id]);});

test("refreshed A1 references are current and all 147 pilot sources remain supported",()=>{
  assert.ok(inventory.lessons.filter(x=>x.level==="A1").every(x=>x.contentVersion===2));
  assert.equal(bank.cards.reduce((n,c)=>n+c.sources.length,0),147);
  const versions=new Map(inventory.lessons.map(x=>[x.id,x.contentVersion]));
  for(const c of bank.cards){assert.ok(c.sources.length>0);for(const s of c.sources)assert.equal(versions.get(s.lessonId),s.contentVersion);}
});
