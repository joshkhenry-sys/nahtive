#!/usr/bin/env node
'use strict';
// Staging helper only. Does not change the checked-in or installed app.
// Produces a separate candidate HTML file for review after the SQL and
// authenticated billing-membership endpoint are integrated and verified.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const before=`    let billingOwner=null,billingEntitlement=null;
    async function refreshBillingEntitlement(){
      const owner=state.user?.id;if(!owner||!sbClient)return;
      void refreshDailyQuota();
      const {data,error}=await sbClient.from('billing_entitlements').select('founder,subscription_status,stripe_customer_id').eq('user_id',owner).maybeSingle();
      if(error||state.user?.id!==owner)return;
      billingOwner=owner;billingEntitlement=data;
      state.plan=data?.founder||['active','trialing'].includes(data?.subscription_status)?'pro':'free';renderPlanUi();
      renderAccountMembership();
      const portal=document.getElementById('billing-portal');if(portal)portal.hidden=!data?.stripe_customer_id||!!data?.founder;
    }`;
const after=`    let billingOwner=null,billingEntitlement=null,billingReadRevision=0;
    async function refreshBillingEntitlement(){
      const owner=state.user?.id;if(!owner||!sbClient)return;
      const revision=++billingReadRevision;
      try{
        const {data,error}=await sbClient.functions.invoke('billing-membership',{body:{}});
        const membership=data?.membership;
        if(error||state.user?.id!==owner||data?.owner!==owner||revision!==billingReadRevision||!membership||
          typeof membership.founder!=='boolean'||typeof membership.premium!=='boolean'||typeof membership.has_stripe_customer!=='boolean'||
          membership.premium!==(membership.founder||['active','trialing'].includes(membership.subscription_status)))return;
        billingOwner=owner;billingEntitlement=membership;
        state.plan=membership.premium?'pro':'free';renderPlanUi();
        renderAccountMembership();
        const portal=document.getElementById('billing-portal');if(portal)portal.hidden=!membership.has_stripe_customer||membership.founder;
        void refreshDailyQuota();
      }catch{}
    }`;
function patch(s){
 if(s.includes(after))return s;
 if(s.split(before).length!==2)throw Error('Unexpected billing client version; no files changed.');
 const next=s.replace(before,()=>after);
 for(const tag of next.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi))
  if(!/\bsrc\s*=/.test(tag[1])&&!/application\/(?:ld\+json|json)/.test(tag[1]))new vm.Script(tag[2]);
 return next;
}
if(require.main===module){
 try{
  const [input,output,...rest]=process.argv.slice(2);
  if(!input||!output||rest.length||path.resolve(input)===path.resolve(output)||fs.existsSync(output))throw Error('Usage: provide existing input HTML and a NEW separate output file.');
  const result=patch(fs.readFileSync(input,'utf8'));fs.writeFileSync(output,result,{flag:'wx'});console.log('Separate candidate HTML written; do not deploy until backend and store gates are verified.');
 }catch(e){console.error(e.message);process.exitCode=2;}
}
module.exports={patch,before,after};
