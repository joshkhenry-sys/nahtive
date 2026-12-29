import {handleEvidence} from "./gateway.ts";

const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Content-Type":"application/json"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:cors});
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method!=='POST')return json({error:'Method not allowed'},405);
 const url=Deno.env.get('SUPABASE_URL'),anon=Deno.env.get('SUPABASE_ANON_KEY'),service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
 if(!url||!anon||!service)return json({error:'Evidence service unavailable.'},503);
 const auth=req.headers.get('authorization')||'';
 let input:unknown;try{const raw=await req.text();if(raw.length>32000)return json({error:'Submission too long.'},413);input=JSON.parse(raw);}catch{return json({error:'Invalid submission.'},400);}
 const result=await handleEvidence(auth,input,{
  authenticate:async authorization=>{
   const r=await fetch(url+'/auth/v1/user',{headers:{Authorization:authorization,apikey:anon},signal:AbortSignal.timeout(8000)});
   if(r.status===401||r.status===403)return null;
   if(!r.ok)throw Error('Auth unavailable');
   const u=await r.json();return typeof u.id==='string'?u.id:null;
  },
  rpc:async(name,body)=>{
   const r=await fetch(url+'/rest/v1/rpc/'+name,{method:'POST',headers:{Authorization:'Bearer '+service,apikey:service,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
   if(!r.ok)throw Error('Evidence RPC unavailable');
   return await r.json();
  },
  assess:async(name,authorization,body)=>{
   // Forward the verified learner bearer, not the service role, so existing
   // writing/conversation limits and user authorization remain in force.
   const r=await fetch(url+'/functions/v1/'+name,{method:'POST',headers:{Authorization:authorization,apikey:anon,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(100000)});
   const payload=await r.json().catch(()=>({error:'Assessment unavailable.'}));
   return {status:r.status,body:payload};
  }
 });
 return json(result.body,result.status);
});
