// Candidate scheduler transport: only a server-held token can invoke a
// bounded worker pass. No account/job identifier or payload is accepted.
export function createAccountDeletionScheduler({enabled=false,token,runOne}={}){
 const headers={'Cache-Control':'no-store','Content-Type':'application/json'};
 const response=(status,body)=>new Response(JSON.stringify(body),{status,headers});
 if(enabled&&(typeof token!=='string'||token.length<32||typeof runOne!=='function'))throw Error('deletion_scheduler_not_configured');
 const digest=s=>crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));
 return async request=>{
  if(!enabled)return response(503,{status:'disabled'});
  if(request.method!=='POST')return response(405,{status:'method_not_allowed'});
  const provided=request.headers.get('Authorization')||'';
  if(!provided.startsWith('Bearer ')||provided.length>512)return response(401,{status:'unauthorized'});
  const [a,b]=await Promise.all([digest(provided.slice(7)),digest(token)]);
  const aa=new Uint8Array(a),bb=new Uint8Array(b);let mismatch=0;for(let i=0;i<aa.length;i++)mismatch|=aa[i]^bb[i];
  if(mismatch)return response(401,{status:'unauthorized'});
  if(request.body!==null)return response(400,{status:'unexpected_body'});
  try{
   const r=await runOne();
   const allowed=new Set(['disabled','idle','advanced','complete','queue_unavailable','invalid_claim','lease_lost','needs_review','retry']);
   const status=allowed.has(r?.status)?r.status:'retry';
   return response(200,{status});
  }catch{return response(503,{status:'retry'});}
 };
}
