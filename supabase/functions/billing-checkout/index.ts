import { createCheckoutAdmission } from "../_shared/account-deletion-checkout-admission.mjs";
import { purchaseFromSession } from "./purchase.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
const cors={"Access-Control-Allow-Origin":"https://www.nahtive.com","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS"};
const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json"}});
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{headers:cors});
 if(req.method!=="POST")return reply({error:"Method not allowed"},405);
 try {
 const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
 const token=req.headers.get("Authorization")?.replace(/^Bearer /i,"")||"";
 const {data:{user},error}=await db.auth.getUser(token);
 if(error||!user)return reply({error:"Sign in required"},401);
 const {data:ent,error:readError}=await db.from("billing_entitlements").select("*").eq("user_id",user.id).maybeSingle();
 if(readError)throw readError;
 if(ent?.founder)return reply({premium:true,founder:true});
 if(Deno.env.get("BILLING_ENABLED")!=="true")return reply({error:"Checkout is not enabled yet"},503);
 const key=Deno.env.get("STRIPE_SECRET_KEY"),price=Deno.env.get("STRIPE_PRICE_ID");
 if(!key||!price||!Deno.env.get("STRIPE_WEBHOOK_SECRET"))return reply({error:"Billing configuration incomplete"},503);
 const stripe=async(path:string,params:URLSearchParams,idempotencyKey:string)=>{const res=await fetch("https://api.stripe.com/v1/"+path,{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/x-www-form-urlencoded","Idempotency-Key":idempotencyKey},body:params});const data=await res.json();if(!res.ok){const code=String(data?.error?.code||"").replace(/[^a-z0-9_]/gi,"").slice(0,80);console.error("Stripe billing failure",res.status,code,res.headers.get("request-id"));if(res.status===401)throw new Error("STRIPE_AUTH");if(res.status===403)throw new Error("STRIPE_PERMISSION");if(code==="resource_missing")throw new Error("STRIPE_RESOURCE");throw new Error("STRIPE_OTHER");}return data;};
 const body=await req.json().catch(()=>({}));
 const admit=createCheckoutAdmission({db});
 if(body.action==="verify_purchase"){
  const id=body.session_id;
  if(typeof id!=="string"||!/^cs_live_[A-Za-z0-9]{10,240}$/.test(id))return reply({purchase:null});
  const endpoint=new URL("https://api.stripe.com/v1/checkout/sessions/"+encodeURIComponent(id));
  endpoint.searchParams.append("expand[]","line_items");
  const stripeResponse=await fetch(endpoint,{headers:{Authorization:"Bearer "+key},signal:AbortSignal.timeout(8000)});
  if(stripeResponse.status===404)return reply({purchase:null});
  if(!stripeResponse.ok){console.error("Stripe purchase verification failed",stripeResponse.status);return reply({error:"Purchase verification temporarily unavailable"},503);}
  const purchase=await purchaseFromSession(await stripeResponse.json(),user.id,price,id);
  return reply({purchase});
 }
 if(body.action==="portal"){if(!ent?.stripe_customer_id)return reply({error:"No billing account"},400);const p=await admit({owner:user.id,kind:"portal",customer:ent.stripe_customer_id,create:({idempotencyKey}:{idempotencyKey:string})=>stripe("billing_portal/sessions",new URLSearchParams({customer:ent.stripe_customer_id,return_url:"https://www.nahtive.com/"}),idempotencyKey)});return reply({url:p.url});}
 if(body.action!=="checkout")return reply({error:"Invalid billing action"},400);
 if(ent?.stripe_subscription_id && !["canceled","incomplete_expired"].includes(ent.subscription_status))return reply({error:"Manage your existing subscription"},409);
 const p=new URLSearchParams({mode:"subscription","line_items[0][price]":price,"line_items[0][quantity]":"1",success_url:"https://www.nahtive.com/?billing=success&session_id={CHECKOUT_SESSION_ID}",cancel_url:"https://www.nahtive.com/?billing=cancel",client_reference_id:user.id,"subscription_data[metadata][user_id]":user.id});
 if(ent?.stripe_customer_id)p.set("customer",ent.stripe_customer_id);else if(user.email)p.set("customer_email",user.email);
 const session=await admit({owner:user.id,kind:"checkout",customer:ent?.stripe_customer_id,create:({operation,idempotencyKey}:{operation:string,idempotencyKey:string})=>{p.set("metadata[nahtive_operation_id]",operation);p.set("subscription_data[metadata][nahtive_operation_id]",operation);return stripe("checkout/sessions",p,idempotencyKey);}});return reply({url:session.url});
 }catch(e){if(e instanceof Error&&e.message==="BILLING_DELETION_PENDING")return reply({error:"Billing is unavailable while account deletion is pending."},409);const messages:Record<string,string>={STRIPE_AUTH:"Stripe authentication failed. Check the live secret key.",STRIPE_PERMISSION:"Stripe restricted key lacks required permissions.",STRIPE_RESOURCE:"Stripe price or customer not found in this account or mode.",STRIPE_OTHER:"Stripe rejected checkout. Check Stripe API logs."};return reply({error:messages[e instanceof Error?e.message:""]||"Billing temporarily unavailable"},500);}
});
