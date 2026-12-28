import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { createAccountDeletionRequest } from "../_shared/account-deletion-request.mjs";
const url=Deno.env.get("SUPABASE_URL")!;
const publicKey=Deno.env.get("SUPABASE_ANON_KEY")!;
const serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const authOptions={persistSession:false,autoRefreshToken:false,detectSessionInUrl:false};
const admin=createClient(url,serviceKey,{auth:authOptions});
Deno.serve(createAccountDeletionRequest({
 identify:async(token:string)=>{
  const {data,error}=await admin.auth.getUser(token);
  return error?null:data.user;
 },
 submit:async(token:string)=>{
  const db=createClient(url,publicKey,{auth:authOptions,global:{headers:{Authorization:"Bearer "+token}}});
  const {data,error}=await db.rpc("submit_account_deletion_request_v2",{p_confirmation:"DELETE",p_billing_consent:"delete-web-cancel-now-v1"});
  if(error)throw Error("intake_unavailable");
  return data;
 },
 revoke:async(token:string)=>{
  const {error}=await admin.auth.admin.signOut(token,"global");
  return !error;
 },
}));
