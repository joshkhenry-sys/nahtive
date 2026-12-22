// Phase 7.3 candidate only. Service credentials remain server-side.
import {createClient} from 'npm:@supabase/supabase-js@2.49.4';
import {createMembershipHandler} from './handler.mjs';
const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
Deno.serve(createMembershipHandler({
 authenticate:async(token:string)=>{const {data,error}=await db.auth.getUser(token);return error?null:data.user;},
 readMembership:async(userId:string)=>{const {data,error}=await db.rpc('billing_membership_v1',{p_user:userId});if(error)throw Error('membership_read_failed');return data;}
}));
