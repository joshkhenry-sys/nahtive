import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { createScheduledDeletionHandler } from "../_shared/account-deletion-scheduled-handler.mjs";
import { createProductionDeletionWorker } from "../_shared/account-deletion-production.mjs";
const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const rpc=async(name:string,args:Record<string,unknown>={})=>{
 const {data,error}=await db.rpc(name,args);
 if(error)throw Error("worker_rpc_unavailable");return data;
};
Deno.serve(createScheduledDeletionHandler({
 verify:async(token:string)=>await rpc("verify_account_deletion_worker_token_v1",{p_token:token})===true,
 ready:async()=>await rpc("account_deletion_runtime_ready_v1")===true,
 checkConfiguration:async()=>{
  const stripe=Deno.env.get("STRIPE_DELETION_RESTRICTED_KEY")||Deno.env.get("STRIPE_SECRET_KEY")||"";
  const sender=Deno.env.get("RESEND_FROM_EMAIL")||"";
  if(!stripe.startsWith("rk_live_"))return {configured:false,missing:["restricted_key"]};
  if(!Deno.env.get("RESEND_API_KEY")||!/^[a-z0-9._+-]+@(?:[a-z0-9-]+\.)*nahtive\.com$/i.test(sender))return {configured:false,missing:["resend"]};
  // Read-only capability probe; no resources, IDs, keys or provider payloads
  // are returned or logged. This is not proof of live write permissions.
  const paths=[["subscriptions","subscriptions?status=all&limit=1"],["checkout_sessions","checkout/sessions?limit=1"],["invoices","invoices?limit=1"],["invoice_items","invoiceitems?limit=1"],["payment_intents","payment_intents?limit=1"],["charges","charges?limit=1"],["subscription_schedules","subscription_schedules?limit=1"]];
  const results=await Promise.all(paths.map(async ([name,path])=>{
   try{
    const r=await fetch("https://api.stripe.com/v1/"+path,{headers:{Authorization:"Bearer "+stripe,"Stripe-Version":"2026-12-16.endive"},redirect:"error",signal:AbortSignal.timeout(8000)});
    if(!r.ok)return {name,reason:"http_"+r.status};const v=await r.json();
    return v?.object==="list"&&Array.isArray(v.data)&&v.data.every((x:any)=>x.livemode===true)?null:{name,reason:"invalid_list_or_mode"};
   }catch{return {name,reason:"transport_or_parse"};}
  }));
  const failures=results.filter((x):x is {name:string,reason:string}=>x!==null);return {configured:failures.length===0,missing:failures.map(x=>x.name),failures};
 },
 build:()=>createProductionDeletionWorker({
   db,stripeKey:Deno.env.get("STRIPE_DELETION_RESTRICTED_KEY")||Deno.env.get("STRIPE_SECRET_KEY"),
   resendKey:Deno.env.get("RESEND_API_KEY"),resendFrom:Deno.env.get("RESEND_FROM_EMAIL"),
 }),
}));
