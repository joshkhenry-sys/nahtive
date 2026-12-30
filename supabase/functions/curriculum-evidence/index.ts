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
  authorizePilot:async(user,lessonId)=>{
   // Eligibility is bound to an authenticated owner's issued canonical lesson.
   // Historical practice is not retroactively treated as independent evidence.
   const headers={Authorization:'Bearer '+service,apikey:service};
   const read=async(table:string,params:Record<string,string>)=>{
    const r=await fetch(url+'/rest/v1/'+table+'?'+new URLSearchParams(params),{headers,signal:AbortSignal.timeout(8000)});
    if(!r.ok)throw Error('Evidence lookup unavailable');
    const rows=await r.json();if(!Array.isArray(rows))throw Error('Invalid evidence lookup');return rows;
   };
   const issues=await read('curriculum_bank_issues_v8',{select:'objective_id,issued_at',user_id:'eq.'+user,lesson_id:'eq.'+lessonId,limit:'1'});
   if(issues.length!==1||typeof issues[0].objective_id!=='string'||!/^(A1|A2|B1|B2|C1|C2)(?:[-.]|$)/.test(issues[0].objective_id))return false;
   const issued=Date.parse(issues[0].issued_at);
   if(!Number.isFinite(issued))return false;
   if(issued>=Date.parse('2026-12-30T00:05:00Z'))return true;
   // Grandfather only lessons eligible under the original founder release.
   if(issued<Date.parse('2026-12-29T19:28:52.253241Z')||!/^(A1|A2)(?:[-.]|$)/.test(issues[0].objective_id))return false;
   const founders=await read('billing_entitlements',{select:'founder',user_id:'eq.'+user,founder:'eq.true',limit:'1'});
   return founders.length===1&&founders[0].founder===true;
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
