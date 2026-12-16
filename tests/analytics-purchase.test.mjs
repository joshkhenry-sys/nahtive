import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const source=readFileSync(new URL("../nahtive-analytics.js",import.meta.url),"utf8");
const item={transaction_id:"np_"+"a".repeat(64),currency:"USD",value:19.99};
function harness(consent,search=""){
 const location={protocol:"https:",hostname:"www.nahtive.com",pathname:"/",search,hash:""};
 const storage=new Map([["nahtive-analytics-consent-v1",consent]]);
 const listeners={};
 const session=new Map();
 const localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
 const sessionStorage={setItem:(k,v)=>session.set(k,v),getItem:k=>session.get(k)||null,removeItem:k=>session.delete(k)};
 const head={appendChild(){}};
 const document={head,referrer:"https://checkout.stripe.com/secret?token=hidden",title:"Title",cookie:"",createElement:()=>({}),readyState:"loading",addEventListener(){},querySelector(){return null;},querySelectorAll(){return [];}};
 const window={addEventListener:(event,fn)=>listeners[event]=fn};
 vm.runInNewContext(source,{window,document,localStorage,sessionStorage,location,URL,Date,setInterval:()=>1,clearInterval(){}});
 return {window,location,listeners,session,events:()=>Array.from(window.dataLayer||[],a=>Array.from(a)).filter(a=>a[0]==="event")};
}
test("consent grants only a correctly scoped and deduplicated purchase event",()=>{
 const h=harness("granted"),a=h.window.nahtiveAnalytics;
 assert.equal(a.track("begin_checkout"),true);
 assert.equal(a.trackPurchase(item),true);
 assert.equal(a.trackPurchase(item),true);
 const purchase=h.events().filter(e=>e[1]==="purchase");
 assert.equal(purchase.length,1); const payload=purchase[0][2];
 assert.equal(payload.value,19.99);assert.equal(payload.currency,"USD");assert.equal(payload.transaction_id,item.transaction_id);
 assert.equal(payload.page_location,"https://www.nahtive.com/");assert.equal(payload.page_referrer,"https://checkout.stripe.com/");
 assert.equal(payload.items[0].item_id,"nahtive-premium-monthly");
 assert.equal(Object.hasOwn(payload,"user_id"),false);
 assert.equal(a.track("purchase"),false);
});
test("no purchase analytics without consent or with sensitive query strings",()=>{
 for(const h of [harness("denied"),harness(null),harness("granted","?session_id=secret")]){
  assert.equal(h.window.nahtiveAnalytics.trackPurchase(item),false);
  assert.equal(h.events().length,0);
 }
});
test("invalid purchase payloads and withdrawal are rejected",()=>{
 const h=harness("granted"),a=h.window.nahtiveAnalytics;
 for(const bad of [{...item,transaction_id:"cs_live_raw"},{...item,value:0},{...item,currency:"USD&secret"},{...item,value:NaN}])assert.equal(a.trackPurchase(bad),false);
 h.session.set("nahtive-purchase-return-v1","x");
 h.listeners.storage({key:"nahtive-analytics-consent-v1",newValue:"denied"});
 assert.equal(h.session.has("nahtive-purchase-return-v1"),false);
 assert.equal(a.trackPurchase(item),false);
 assert.equal(h.events().length,0);
});
