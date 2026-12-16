import test from "node:test";
import assert from "node:assert/strict";
import { purchaseFromSession } from "./purchase.ts";
const id="cs_live_fixture11111111111111111";
const session={id,object:"checkout.session",client_reference_id:"user-1",livemode:true,mode:"subscription",status:"complete",payment_status:"paid",subscription:"sub_testfixture",invoice:"in_fixture",currency:"usd",amount_total:2199,total_details:{amount_tax:200},line_items:{has_more:false,data:[{price:{id:"price_premium"},quantity:1}]}};
const verify=(overrides={})=>purchaseFromSession({...session,...overrides},"user-1","price_premium",id);
test("verified paid Premium returns amount excluding tax and opaque stable transaction reference",async()=>{
 const a=await verify(),b=await verify();assert.deepEqual(a,b);assert.equal(a.value,19.99);assert.equal(a.currency,"USD");assert.match(a.transaction_id,/^np_[a-f0-9]{64}$/);assert.deepEqual(Object.keys(a).sort(),["currency","transaction_id","value"]);
 assert.notEqual((await verify({invoice:"in_other"})).transaction_id,a.transaction_id);
});
test("rejects wrong account, test mode, unpaid, canceled/uncompleted, wrong product, free checkout",async()=>{
 for(const override of [{client_reference_id:"other"},{livemode:false},{payment_status:"unpaid"},{payment_status:"no_payment_required"},{status:"open"},{mode:"payment"},{invoice:null},{id:"other"},{amount_total:0},{line_items:{has_more:false,data:[{price:{id:"price_other"},quantity:1}]}},{line_items:{has_more:true,data:session.line_items.data}},{total_details:{amount_tax:-1}},{currency:null}])assert.equal(await verify(override),null);
});
test("handles Stripe minor-unit currencies",async()=>{
 assert.equal((await verify({currency:"jpy",amount_total:2000,total_details:{amount_tax:0}})).value,2000);
 assert.equal((await verify({currency:"ugx",amount_total:50000,total_details:{amount_tax:0}})).value,500);
 assert.equal((await verify({currency:"kwd",amount_total:19990,total_details:{amount_tax:0}})).value,19.99);
});
