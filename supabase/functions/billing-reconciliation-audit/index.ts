import Stripe from "npm:stripe@17.7.0";
import {createClient} from "npm:@supabase/supabase-js@2.49.4";
Deno.serve(async req=>{
const role=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
if(!role||req.headers.get("Authorization")!=="Bearer "+role)return Response.json({error:"Unauthorized"},{status:401});
if(req.method!=="POST")return Response.json({error:"Method not allowed"},{status:405});
try{
const key=Deno.env.get("STRIPE_SECRET_KEY"),price=Deno.env.get("STRIPE_PRICE_ID");
if(!key||!price)return Response.json({error:"Not configured"},{status:503});
const db=createClient(Deno.env.get("SUPABASE_URL")!,role);
const stripe=new Stripe(key,{httpClient:Stripe.createFetchHttpClient(),timeout:8000,maxNetworkRetries:0});
const {data,error}=await db.from("billing_entitlements").select("user_id,founder,stripe_customer_id,stripe_subscription_id,subscription_status").not("stripe_subscription_id","is",null).order("user_id").limit(21);
if(error)throw error;
const summary={mode:"read_only",checked:0,mismatch:0,identity_mismatch:0,errors:0,founders_skipped:0,truncated:data.length>20};
for(const row of data.slice(0,20)){
if(row.founder){summary.founders_skipped++;continue;}
try{const sub=await stripe.subscriptions.retrieve(row.stripe_subscription_id);
const customer=typeof sub.customer==="string"?sub.customer:sub.customer.id;
summary.checked++;
if(!sub.livemode||sub.metadata.user_id!==row.user_id||customer!==row.stripe_customer_id||!sub.items.data.some(i=>i.price.id===price)){summary.identity_mismatch++;continue;}
if(sub.status!==row.subscription_status)summary.mismatch++;
}catch{summary.errors++;}
}
return Response.json(summary);
}catch{return Response.json({error:"Audit failed"},{status:503});}
});