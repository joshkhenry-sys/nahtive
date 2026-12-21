import { mkdir,writeFile,readFile,realpath } from 'node:fs/promises';
import { resolve,dirname,relative,isAbsolute,basename,sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash,randomUUID } from 'node:crypto';

const repo=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const here=dirname(fileURLToPath(import.meta.url));
const migrations=[
 '20261209153829_add_generated_lesson_tracking.sql',
 '20261216180000_server_lesson_quota.sql',
 '20261216183000_paid_ai_service_allowances.sql',
 '20261218025058_protect_free_lesson_speaking_allowances.sql',
 '20261220014851_converse_phase9_session_turn_budgets.sql',
 '20261220021554_lesson_voice_stage5_turn_budgets.sql'
];
const handlers=['converse-turn','lesson-voice-turn'];
export async function prepare(output){
  if(!output)throw Error('Supply an unused local output directory outside the checkout');
  const dest=resolve(output);
  const parent=await realpath(dirname(dest)),root=await realpath(repo);
  const target=resolve(parent, basename(dest));
  const rel=relative(root,target);
  if(!rel||(!(rel==='..'||rel.startsWith('..'+sep))&&!isAbsolute(rel)))throw Error('Output must be outside the source checkout');
  // Existing directories, including symlink targets, are never overwritten.
  await mkdir(target,{mode:0o700});
  for(const sub of ['supabase','supabase/migrations','supabase/functions','supabase/functions/_shared',...handlers.map(n=>'supabase/functions/'+n)])await mkdir(resolve(target,sub),{mode:0o700});
  const put=(path,body)=>writeFile(resolve(target,path),body,{mode:0o600,flag:'wx'});
  const copy=async(from,to)=>put(to,await readFile(resolve(repo,from)));
  const config={
    project_id:'nahtive-voice-staging',
    api:{enabled:true,port:56321,schemas:['public'],extra_search_path:['public','extensions'],auto_expose_new_tables:false},
    db:{port:56322,shadow_port:56320,major_version:17,pooler:{enabled:false},seed:{enabled:true,sql_paths:['./seed.sql']}},
    studio:{enabled:false,port:56323},local_smtp:{enabled:false,port:56324},
    storage:{enabled:false},realtime:{enabled:false},analytics:{enabled:false,port:56327},
    auth:{enabled:true,site_url:'http://127.0.0.1:56321',additional_redirect_urls:[],jwt_expiry:3600,enable_signup:true,enable_anonymous_sign_ins:false,email:{enabled:true,enable_confirmations:false}},
    edge_runtime:{enabled:true,inspector_port:56383,policy:'per_worker'},
    functions:Object.fromEntries(handlers.map(n=>[n,{verify_jwt:true,entrypoint:'./functions/'+n+'/index.ts'}]))
  };
  const fixtureId=randomUUID();
  await put('supabase/config.jsonc',JSON.stringify(config,null,2)+'\n');
  await put('supabase/migrations/20261201000000_LOCAL_SYNTHETIC_billing.sql',await readFile(resolve(here,'staging/billing-fixture.sql')));
  for(const m of migrations)await copy('supabase/migrations/'+m,'supabase/migrations/'+m);
  // Seed is deliberately outside the production migration path; only used in the isolated stack.
  const grant=await readFile(resolve(repo,'docs/reliability/phase-4-3-voice-read.sql.review'),'utf8');
  await put('supabase/seed.sql',`-- Local fixture only: strip local default grants before applying the candidate.
REVOKE ALL ON public.generated_lessons,public.learner_generated_attempts FROM service_role;
${grant}
CREATE FUNCTION public.nahtive_local_voice_fixture_id() RETURNS text
LANGUAGE sql STABLE SET search_path='' AS $$ SELECT '${fixtureId}'::text $$;
REVOKE ALL ON FUNCTION public.nahtive_local_voice_fixture_id() FROM public,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.nahtive_local_voice_fixture_id() TO anon;
`);
  await copy('supabase/functions/_shared/voice-integration.ts','supabase/functions/_shared/voice-integration.ts');
  await put('supabase/functions/_shared/provider-guard.ts',await readFile(resolve(here,'staging/provider-guard.ts')));
  const hashes={};
  for(const n of handlers){
    const path='supabase/functions/'+n;
    const body=await readFile(resolve(repo,path,'index.ts'));
    hashes[n]=createHash('sha256').update(body).digest('hex');
    await put(path+'/handler.ts',body);
    await put(path+'/index.ts','import "../_shared/provider-guard.ts";\nimport "./handler.ts";\n');
  }
  await put('supabase/functions/.env','NAHTIVE_STAGING_ONLY=local-voice-fixture-v1\nOPENAI_API_KEY=fixture-only\nAZURE_SPEECH_KEY=fixture-only\nAZURE_SPEECH_REGION=fixture\n');
  await put('LOCAL-STAGING.json',JSON.stringify({type:'local-voice-fixture-v1',api:'http://127.0.0.1:56321',fixtureId,handlers,hashes},null,2));
  await put('.gitignore','*\n');
  console.log('Prepared local-only voice staging: '+target);
  return target;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await prepare(process.argv[2]);
