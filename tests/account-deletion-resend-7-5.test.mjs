import test from 'node:test';
import assert from 'node:assert/strict';
import {createResendDeletionMailer,createResendDeletionWebhook,COMPLETION_SUBJECT} from '../supabase/functions/_shared/account-deletion-resend.mjs';
const J='00000000-0000-4000-8000-000000000001',A='00000000-0000-4000-8000-000000000002',M='00000000-0000-4000-8000-000000000003';
const now=Date.parse('2026-12-26T17:00:00Z'),mail='synthetic@example.invalid';
const j={job_id:J,user_id:A,phase:'verified',completion_email:mail};
test('accepted email is not delivery; stable idempotency key, exact recipient, no resend once receipt exists',async()=>{
 let calls=0,recorded=[];
 const queue={stillOwned:async()=>true,beginEmail:async()=>new Date(now).toISOString(),recordEmail:async(job,id)=>{recorded.push([job.job_id,id]);return true;}};
 const send=createResendDeletionMailer({apiKey:'synthetic',from:'privacy@nahtive.com',queue,now:()=>now,fetchImpl:async(url,opts)=>{
  calls++;assert.equal(url,'https://api.resend.com/emails');assert.equal(opts.headers['Idempotency-Key'],'nahtive-account-deletion/'+J);
  assert.deepEqual(JSON.parse(opts.body).to,[mail]);return Response.json({id:M});
 }});
 assert.equal((await send(j,{idempotencyKey:J})).delivered,false);
 assert.deepEqual(recorded,[[J,M]]);
 assert.equal((await send({...j,notification_provider_id:M},{idempotencyKey:J})).delivered,false);
 assert.equal((await send({...j,notification_provider_id:M,notification_delivered_at:new Date(now).toISOString()},{idempotencyKey:J})).delivered,true);
 assert.equal(calls,1);
});
test('expired ambiguous attempt, wrong phase or lease never calls Resend',async()=>{
 let calls=0;
 const queue={stillOwned:async()=>true,beginEmail:async()=>new Date(now-24*3600000).toISOString(),recordEmail:async()=>true};
 const send=createResendDeletionMailer({apiKey:'synthetic',from:'privacy@nahtive.com',queue,now:()=>now,fetchImpl:async()=>{calls++;throw Error('unexpected');}});
 assert.equal((await send(j,{idempotencyKey:J})).needsReview,true);
 assert.equal((await send({...j,phase:'preflight'},{idempotencyKey:J})).delivered,false);
 assert.equal((await send(j,{idempotencyKey:A})).delivered,false);
 assert.equal(calls,0);
});
test('webhook must carry a valid fresh signature and a delivered event bound to the recipient',async()=>{
 const raw=new Uint8Array(32).fill(42),secret='whsec_'+Buffer.from(raw).toString('base64'),id='msg_test',timestamp=String(now/1000);
 const key=await crypto.subtle.importKey('raw',raw,{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const calls=[];
 const handler=createResendDeletionWebhook({secret,now:()=>now,queue:{recordDelivery:async(...args)=>{calls.push(args);return args[0]===M&&args[1]===mail;}}});
 async function req(data,{tamper=false,ts=timestamp}={}){
  const payload=JSON.stringify(data), sig=Buffer.from(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(id+'.'+ts+'.'+payload))).toString('base64');
  return new Request('https://example.invalid',{method:'POST',body:tamper?payload+' ':payload,headers:{'svix-id':id,'svix-timestamp':ts,'svix-signature':'v1,'+sig}});
 }
 const event={type:'email.delivered',data:{email_id:M,to:[mail],subject:COMPLETION_SUBJECT}};
 assert.equal((await handler(await req(event,{tamper:true}))).status,401);
 assert.equal((await handler(await req(event,{ts:String(now/1000-301)}))).status,401);
 assert.equal((await handler(await req({...event,type:'email.sent'}))).status,204);
 assert.equal(calls.length,0);
 assert.equal((await handler(await req({...event,data:{...event.data,to:['wrong@example.invalid']}}))).status,503);
 assert.equal((await handler(await req(event))).status,204);
 assert.deepEqual(calls,[[M,'wrong@example.invalid'],[M,mail]]);
});

test('preflight webhook acknowledges only the provider synthetic address and cannot touch customer data',async()=>{
 const {createDeletionDeliveryProbeQueue}=await import('../supabase/functions/_shared/account-deletion-email-probe.mjs');
 const raw=new Uint8Array(24).fill(42),secret='whsec_'+Buffer.from(raw).toString('base64'),id='msg_probe',timestamp=String(now/1000);
 const key=await crypto.subtle.importKey('raw',raw,{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const handler=createResendDeletionWebhook({secret,now:()=>now,queue:createDeletionDeliveryProbeQueue()});
 async function request(recipient,tamper=false){
  const payload=JSON.stringify({type:'email.delivered',data:{email_id:M,to:[recipient],subject:COMPLETION_SUBJECT}});
  const sig=Buffer.from(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(id+'.'+timestamp+'.'+payload))).toString('base64');
  return new Request('https://example.invalid',{method:'POST',body:tamper?payload+' ':payload,headers:{'svix-id':id,'svix-timestamp':timestamp,'svix-signature':'v1,'+sig}});
 }
 assert.equal((await handler(await request('delivered@resend.dev',true))).status,401);
 assert.equal((await handler(await request('delivered@resend.dev'))).status,204);
 assert.equal((await handler(await request('synthetic@example.invalid'))).status,503);
 assert.equal((await handler(await request('delivered@resend.dev'))).status,204);
 assert.equal((await createResendDeletionWebhook({queue:createDeletionDeliveryProbeQueue()})(await request('delivered@resend.dev'))).status,503);
});

test('production receipt store sends only exact verified receipt RPC; fails closed on misconfiguration and mismatched receipt',async()=>{
 const {createDeletionDeliveryStore}=await import('../supabase/functions/_shared/account-deletion-delivery-store.mjs');
 let calls=0;let match=true;
 const store=createDeletionDeliveryStore({projectUrl:'https://synthetic.supabase.co',serviceKey:'fixture-key-not-real-0000000000000000000',fetchImpl:async(url,options)=>{
  calls++;assert.equal(url,'https://synthetic.supabase.co/rest/v1/rpc/record_account_deletion_delivery_v1');
  assert.equal(options.method,'POST');assert.equal(options.redirect,'error');
  assert.deepEqual(JSON.parse(options.body),{p_provider_id:M,p_recipient:mail});
  return Response.json(match);
 }});
 assert.equal(await store.recordDelivery(M,'delivered@resend.dev'),true);assert.equal(calls,0);
 assert.equal(await store.recordDelivery('invalid',mail),false);assert.equal(calls,0);
 assert.equal(await store.recordDelivery(M,mail),true);match=false;
 assert.equal(await store.recordDelivery(M,mail),false);assert.equal(calls,2);
 assert.equal(await createDeletionDeliveryStore().recordDelivery(M,mail),false);
});
