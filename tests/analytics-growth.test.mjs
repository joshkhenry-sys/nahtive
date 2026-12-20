import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const source=readFileSync(new URL("../nahtive-analytics.js",import.meta.url),"utf8");
const NOW=Date.UTC(2026,11,20,12,0,0);
const userId="12345678-1234-4234-8234-123456789abc";
function harness(consent,search="",hash="",hostname="www.nahtive.com"){
 const location={protocol:"https:",hostname,pathname:"/",search,hash};
 const persistent=new Map(consent?[["nahtive-analytics-consent-v1",consent]]:[]);
 const session=new Map(),listeners={},tags=[],timeoutFns=[];
 const store=m=>({getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),get length(){return m.size;},key:i=>Array.from(m.keys())[i]});
 const history={state:null,replaceState(_state,_title,path){const u=new URL(path,"https://www.nahtive.com");location.pathname=u.pathname;location.search=u.search;location.hash=u.hash;}};
 const document={head:{appendChild(el){if(el.src)tags.push(el.src);}},referrer:"https://example.org/private?email=private@email.com",title:"Title",cookie:"",createElement:()=>({}),readyState:"loading",addEventListener(){},querySelector(){return null;},querySelectorAll(){return [];}};
 const window={addEventListener:(event,fn)=>listeners[event]=fn};
 class MockDate extends Date {static now(){return NOW;}}
 vm.runInNewContext(source,{window,document,localStorage:store(persistent),sessionStorage:store(session),location,history,URL,URLSearchParams,Date:MockDate,setInterval:fn=>{timeoutFns.push(fn);return 1;},clearInterval(){}});
 return {window,location,listeners,session,persistent,tags,timeoutFns,a:window.nahtiveAnalytics,commands:()=>Array.from(window.dataLayer||[],a=>Array.from(a)),events:()=>Array.from(window.dataLayer||[],a=>Array.from(a)).filter(a=>a[0]==="event")};
}
test("consented marketing link is sanitized before tag, recognized campaign fields precede config",()=>{
 const h=harness("granted","?utm_source=instagram&utm_medium=social&utm_campaign=dec_launch&utm_content=video_1&utm_term=person%40example.com&utm_id=secret");
 assert.equal(h.a.track("lesson_start"),true);assert.equal(h.location.search,"");assert.equal(h.tags.length,1);
 const commands=h.commands(),configIndex=commands.findIndex(a=>a[0]==="config"),sets=Object.fromEntries(commands.filter(a=>a[0]==="set").map(a=>[a[1],a[2]]));
 assert.equal(sets.campaign_source,"instagram");assert.equal(sets.campaign_medium,"social");assert.equal(sets.campaign_name,"dec_launch");assert.equal(sets.campaign_content,"video_1");
 assert.ok(commands.findIndex(a=>a[1]==="campaign_source")<configIndex);
 assert.equal(h.events()[0][2].page_location,"https://www.nahtive.com/");
 assert.equal(h.events()[0][2].page_referrer,"https://example.org/");
 assert.doesNotMatch(JSON.stringify(commands),/person@example|secret|utm_term|utm_id|private@email/);
});
test("unknown query, checkout/auth query, token hash, duplicate fields, or non-web host never load analytics",()=>{
 for(const h of [
  harness("granted","?utm_source=instagram&utm_medium=social&code=secret"),
  harness("granted","?utm_source=instagram&utm_medium=social&session_id=raw"),
  harness("granted","?utm_source=instagram&utm_medium=social&utm_source=facebook"),
  harness("granted","?utm_source=instagram&utm_medium=social","#access_token=secret"),
  harness("granted","?utm_source=unknown&utm_medium=social"),
  harness("granted","?utm_source=instagram&utm_medium=social","","localhost"),
  harness("denied","?utm_source=instagram&utm_medium=social"),
  harness(null,"?utm_source=instagram&utm_medium=social")
 ]) {assert.equal(h.a.track("lesson_start"),false);assert.equal(h.tags.length,0);assert.equal(h.events().length,0);assert.notEqual(h.location.search,"");}
});
test("unsafe free-text labels are dropped, raw UTM URL scrubbed",()=>{
 const h=harness("granted","?utm_source=tiktok&utm_medium=paid-social&utm_campaign=someone%40example.com&utm_content=eyJThisIsAToken");
 assert.equal(h.a.track("lesson_start"),true);assert.equal(h.location.search,"");
 assert.doesNotMatch(JSON.stringify(h.commands()),/someone|example\.com|eyJThis|campaign_name|campaign_content/);
});
function user(createdDelta,lastDelta=createdDelta,id=userId){return {id,created_at:new Date(NOW+createdDelta).toISOString(),last_sign_in_at:new Date(NOW+lastDelta).toISOString(),email:"private@example.com"};}
function names(h){return h.events().map(e=>e[1]);}
test("signup only after explicit sign-in, no PII, one per browser",()=>{
 const h=harness("granted");h.a.settleLogin(user(0));assert.deepEqual(names(h),[]);
 h.a.markLoginStart();h.a.settleLogin(user(-1000,0));h.a.settleLogin(user(-1000,0));
 assert.deepEqual(names(h),["page_view","login","sign_up"]);
 assert.doesNotMatch(JSON.stringify(h.events()),/private@example|12345678-1234/);
 h.a.markLoginStart();h.a.settleLogin(user(-1000,0));assert.deepEqual(names(h),["page_view","login","sign_up","login","returning_login"]);
});
test("returning account and ambiguous recent account never count as signup",()=>{
 const h=harness("granted");h.a.markLoginStart();h.a.settleLogin(user(-86400000,0));assert.deepEqual(names(h),["page_view","login","returning_login"]);
 const a=harness("granted");a.a.markLoginStart();a.a.settleLogin({id:userId,created_at:new Date(NOW).toISOString()});assert.deepEqual(names(a),["page_view","login"]);
});
test("auth callbacks wait for safe URL, consent withdrawal clears queued login and signup marker",()=>{
 const h=harness("granted","?code=secret");h.a.markLoginStart();h.a.settleLogin(user(0));assert.equal(h.events().length,0);h.location.search="";h.timeoutFns[0]();assert.deepEqual(names(h),["page_view","login","sign_up"]);
 const k="nahtive-analytics-signup-v1:"+userId;assert.equal(h.persistent.get(k),"1");
 h.listeners.storage({key:"nahtive-analytics-consent-v1",newValue:"denied"});assert.equal(h.persistent.has(k),false);assert.equal(h.a.track("first_lesson_complete"),false);
 const d=harness("denied");d.a.markLoginStart();d.a.settleLogin(user(0));assert.equal(d.events().length,0);
});
test("first lesson conversion accepted only with permission; no account or score parameters",()=>{
 const h=harness("granted");assert.equal(h.a.track("first_lesson_complete",{score:90,user_id:userId}),true);
 const event=h.events().find(e=>e[1]==="first_lesson_complete");assert.equal(Object.hasOwn(event[2],"score"),false);assert.equal(Object.hasOwn(event[2],"user_id"),false);
});

test("homepage first-lesson hook gates on restored authenticated learner and only emits once",()=>{
 const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
 const start=html.indexOf("      const p7FirstCompletion=!state.completedIds.includes(lesson.id);");
 const end=html.indexOf("      const bonus = p7NewLessonBonus",start);
 assert.ok(start>0&&end>start);
 const block=html.slice(start,end);
 function scenario(owner,ready,ids){
  const seen=[],state={completedIds:ids.slice()},lesson={id:"lesson-A"};
  const fn=vm.runInNewContext("(function(){"+block+"})",{owner,growthProfileReadyOwner:ready,state,lesson,window:{nahtiveAnalytics:{track:e=>seen.push(e)}}});
  fn();fn();return seen;
 }
 assert.deepEqual(scenario("account-A","account-A",[]),["lesson_complete","first_lesson_complete"]);
 assert.deepEqual(scenario("account-A","account-A",["prior"]),["lesson_complete"]);
 assert.deepEqual(scenario("account-A","account-B",[]),["lesson_complete"]);
 assert.deepEqual(scenario(null,null,[]),["lesson_complete"]);
 assert.deepEqual(scenario("account-A","account-A",["lesson-A"]),[]);
 assert.match(html,/growthProfileReadyOwner=owner;/);
 assert.match(html,/settleLogin\(session\.user\)/);
 assert.match(html,/settleLogin\(data\?\.user\|\|state\.user\)/);
});
