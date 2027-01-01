import Stripe from "npm:stripe@17.7.0";
import {createClient} from "npm:@supabase/supabase-js@2.49.4";
Deno.serve(async req=>{
if(req.method!=="POST")return new Response("Method not allowed",{status:405});
const key=Deno.env.get("STRIPE_SECRET_KEY"), secret=Deno.env.get("STRIPE_WEBHOOK_SECRET"), price=Deno.env.get("STRIPE_PRICE_ID");
if(!key||!secret||!price)return new Response("Not configured",{status:503});
const stripe=new Stripe(key,{httpClient:Stripe.createFetchHttpClient()});
let event;
try{event=await stripe.webhooks.constructEventAsync(await req.text(),req.headers.get("stripe-signature")||"",secret,300,Stripe.createSubtleCryptoProvider());}catch{return new Response("Invalid signature",{status:400});}
try{
if(!["customer.subscription.created","customer.subscription.updated","customer.subscription.deleted","checkout.session.completed"].includes(event.type))return new Response("OK");
const obj=event.data.object as any;
const id=event.type==="checkout.session.completed"?obj.subscription:obj.id;
if(typeof id!=="string")return new Response("OK");
const sub=await stripe.subscriptions.retrieve(id);
const uid=sub.metadata.user_id;
if(!uid||!sub.items.data.some(i=>i.price.id===price))return new Response("OK");
const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const {error}=await db.from("billing_entitlements").upsert({user_id:uid,stripe_customer_id:typeof sub.customer==="string"?sub.customer:sub.customer.id,stripe_subscription_id:sub.id,subscription_status:sub.status,updated_at:new Date().toISOString()},{onConflict:"user_id"});
if(error)throw error;
return new Response("OK");
}catch{return new Response("Retry",{status:500});}
});