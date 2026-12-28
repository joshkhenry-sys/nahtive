import test from 'node:test';
import assert from 'node:assert/strict';
import {createProductionDeletionWorker} from '../supabase/functions/_shared/account-deletion-production.mjs';
const A='00000000-0000-4000-8000-000000000001',J='00000000-0000-4000-8000-000000000002',M='00000000-0000-4000-8000-000000000003',C='00000000-0000-4000-8000-000000000004';
const email='synthetic@example.invalid',customer='cus_synthetic',subscription='sub_synthetic';
function fixture(paid){
 const at=new Date(Date.now()-30*60000).toISOString();
 let phase='preflight',identity=true,banned=false,billingCheckpoint=false,completionEmail=null,providerId=null,started=null,delivered=null,finished=false,terminal=false;
 const calls=[];
 const job=()=>({job_id:J,user_id:A,requested_at:at,phase,completion_email:completionEmail,claim_token:C,lease_until:new Date(Date.now()+300000).toISOString(),needs_review:false,notification_provider_id:providerId,notification_started_at:started,notification_delivered_at:delivered});
 const state=()=>({owner:A,jobId:J,requestExists:identity,identityAbsent:!identity,billingAdmissionVerified:true,nativeStoreDisabled:true,providerAdmissionsVerified:true,retentionReviewed:true,retentionDisclosed:true,billingCheckpointVerified:billingCheckpoint,drained:true,sessionsRevoked:true,banned:banned||!identity});
 const billingRow=()=>identity&&paid?{user_id:A,founder:false,stripe_customer_id:customer,stripe_subscription_id:subscription,subscription_status:terminal?'canceled':'active'}:null;
 const db={auth:{admin:{
   getUserById:async id=>{assert.equal(id,A);return identity?{data:{user:{id:A,email,email_confirmed_at:at}}}:{error:{status:404,code:'user_not_found'}};},
   updateUserById:async id=>{assert.equal(id,A);banned=true;return {error:null};},
   deleteUser:async(id,soft)=>{assert.equal(id,A);assert.equal(soft,false);assert.equal(billingCheckpoint,true);assert.equal(terminal||!paid,true);calls.push('auth-delete');identity=false;return {error:null};}
  }},from(table){
   const query={select:()=>query,eq:()=>query,gt:()=>query,neq:()=>query,not:()=>query,maybeSingle:async()=>({data:table==='account_deletion_worker_policy_v1'?{enabled:true}:table==='account_deletion_jobs_v1'?job():table==='billing_entitlements'?billingRow():table==='account_deletion_requests_v1'&&identity?{user_id:A,requested_at:at,billing_consent_version:'delete-web-cancel-now-v1'}:null}),then:(resolve)=>resolve({count:0,error:null})};
   return query;
  },async rpc(name,args={}){
   let data;
   switch(name){
    case 'claim_account_deletion_job_v1': data=finished?null:job();break;
    case 'account_deletion_runtime_state_v1': data=state();break;
    case 'account_deletion_billing_admissions_v1': data={owner:A,jobId:J,requestExists:identity,admissions:[]};break;
    case 'record_account_deletion_billing_verified_v1': billingCheckpoint=true;data=true;break;
    case 'clean_account_deletion_converse_v1': calls.push('voice-cleanup');data={owner:A,jobId:J,converseResidualCleared:true};break;
    case 'clean_account_deletion_learning_v1': calls.push('cleanup');data={owner:A,jobId:J,learningResidualCleared:true};break;
    case 'account_deletion_data_inventory_v1': data={owner:A,jobId:J,schemaKnown:true,identityAbsent:!identity,requestExists:identity,cascadeRows:identity?1:0,residualRows:0,storageRows:0};break;
    case 'advance_account_deletion_job_v1': assert.equal(args.p_from,phase);phase=args.p_to;if(args.p_email)completionEmail=args.p_email;data=true;break;
    case 'begin_account_deletion_email_v1': started=new Date().toISOString();data=started;break;
    case 'record_account_deletion_email_v1': providerId=args.p_provider_id;data=true;break;
    case 'defer_account_deletion_job_v1': data=true;break;
    case 'finish_account_deletion_job_v1': assert.ok(delivered);finished=true;data=true;break;
    default:throw Error('unhandled rpc '+name);
   }
   return {data,error:null};
  }};
 const sub=()=>({id:subscription,object:'subscription',customer,livemode:true,status:terminal?'canceled':'active',metadata:{user_id:A},schedule:null});
 const sess={id:'cs_live_synthetic',object:'checkout.session',customer,livemode:true,client_reference_id:A,subscription,status:'complete',payment_status:'paid'};
 const fetchImpl=async(input,opts)=>{
  const url=new URL(input);
  if(url.hostname==='api.resend.com'){assert.equal(identity,false);calls.push('email');assert.deepEqual(JSON.parse(opts.body).to,[email]);return Response.json({id:M});}
  assert.equal(url.hostname,'api.stripe.com');
  if(url.pathname==='/v1/subscriptions/'+subscription){if(opts.method==='DELETE'){assert.equal(paid,true);assert.equal(url.searchParams.get('invoice_now'),'false');assert.equal(url.searchParams.get('prorate'),'false');terminal=true;calls.push('stripe-cancel');}return Response.json(sub());}
  assert.equal(opts.method,'GET');
  const rows=paid?(url.pathname==='/v1/subscriptions'?[sub()]:url.pathname==='/v1/checkout/sessions'?[sess]:[]):[];
  return Response.json({object:'list',has_more:false,data:rows});
 };
 return {run:createProductionDeletionWorker({db,stripeKey:'rk_live_synthetic_fixture',resendKey:'synthetic',resendFrom:'noreply@nahtive.com',fetchImpl}),calls,deliver:()=>{delivered=new Date().toISOString();}};
}
for(const paid of [false,true])test('production composition traverses verified '+(paid?'paid':'free')+' synthetic account and waits for signed delivery receipt',async()=>{
 const f=fixture(paid);
 assert.deepEqual(await f.run(),{status:'advanced'});
 assert.deepEqual(await f.run(),{status:'advanced'});
 assert.deepEqual(await f.run(),{status:'advanced'});
 assert.deepEqual(await f.run(),{status:'retry'});
 assert.deepEqual(f.calls,paid?['stripe-cancel','voice-cleanup','cleanup','auth-delete','email']:['voice-cleanup','cleanup','auth-delete','email']);
 f.deliver();assert.deepEqual(await f.run(),{status:'complete'});
 assert.deepEqual(await f.run(),{status:'idle'});
});
