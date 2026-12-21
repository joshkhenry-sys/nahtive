import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';

const root = new URL('../../', import.meta.url);
const migrations = [
  '20261209153829_add_generated_lesson_tracking.sql',
  '20261216180000_server_lesson_quota.sql',
  '20261216183000_paid_ai_service_allowances.sql',
  '20261218025058_protect_free_lesson_speaking_allowances.sql',
  '20261220014851_converse_phase9_session_turn_budgets.sql',
  '20261220021554_lesson_voice_stage5_turn_budgets.sql',
];
export const C='converse-turn', L='lesson-voice-turn', R='create-live-token';
export const fixtureId=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
export const phrase='Hola, me llamo Ana.';
const env={SUPABASE_URL:'https://fixture.invalid',SUPABASE_ANON_KEY:'fixture-anon',SUPABASE_SERVICE_ROLE_KEY:'fixture-service',OPENAI_API_KEY:'fixture-openai',AZURE_SPEECH_KEY:'fixture-azure',AZURE_SPEECH_REGION:'fixture'};
const secret='offline-test-only';
const base64=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const sign=x=>createHmac('sha256',secret).update(x).digest('base64url');
export function token(n,expired=false){
  const input=base64({alg:'HS256',typ:'JWT'})+'.'+base64({sub:fixtureId(n),exp:Math.floor(Date.now()/1000)+(expired?-60:3600)});
  return input+'.'+sign(input);
}
function syntheticUser(auth){
  try{
    const [header,payload,sig]=auth.replace(/^Bearer /i,'').split('.');
    const expected=sign(header+'.'+payload);
    if(sig.length!==expected.length||!timingSafeEqual(Buffer.from(sig),Buffer.from(expected)))return null;
    const data=JSON.parse(Buffer.from(payload,'base64url'));
    return data.exp>Date.now()/1000?data.sub:null;
  }catch{return null;}
}
export function wav(quiet=false){
  const b=Buffer.alloc(32044);
  b.write('RIFF',0);b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);
  b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);
  b.writeUInt32LE(16000,24);b.writeUInt32LE(32000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);
  b.write('data',36);b.writeUInt32LE(b.length-44,40);
  if(!quiet)for(let i=44;i<b.length;i+=2)b.writeInt16LE(Math.round(4000*Math.sin(i/12)),i);
  return b;
}

// Only used by local integration tests. No production credentials or transport.
export async function createVoiceFixture({providerTransport=null}={}){
  if(providerTransport!==null&&typeof providerTransport!=='function')throw Error('Invalid manual validation transport');
  const db=new PGlite();await db.waitReady;
  const originalFetch=globalThis.fetch, originalDeno=globalThis.Deno;
  const handlers={},calls=[],unexpected=[];
  let captured, fault={};
  const providerCalls=()=>calls.filter(x=>x.startsWith('provider:'));
  const reset=()=>{calls.length=0;fault={};};
  const fail=(name)=>{unexpected.push(name);throw Error('unexpected fixture request: '+name);};
  const rpcArgs={
    converse_start_v1:['p_user','p_level'],
    converse_reserve_turn_v1:['p_user','p_session'],
    lesson_voice_start_v1:['p_user','p_level','p_lesson_id','p_situation','p_objective','p_target'],
    lesson_voice_reserve_turn_v1:['p_user','p_session'],
    consume_live_conversation_usage:['p_user','p_mode','p_lesson_id','p_situation'],
  };
  function mode(name,normal){
    const f=fault[name];
    if(f==='timeout')throw new DOMException('fixture timeout','TimeoutError');
    if(f==='invalid-json')return new Response('{not json');
    if(f==='null')return Response.json(null);
    if(f==='rejected')return Response.json({error:'fixture-private-provider-detail'},{status:429});
    if(f==='invalid-audio')return new Response('not WAV');
    if(f==='silence')return Response.json(name==='azure'?{RecognitionStatus:'NoMatch'}:{text:''});
    return normal();
  }
  // By default all requests are synthetic. An explicit function from the manual
  // validation command can handle only the known provider branches below. Auth
  // and database requests always stay inside this fixture.
  globalThis.fetch=async (input,opts={})=>{
    const url=new URL(input), headers=new Headers(opts.headers);
    if(url.origin===env.SUPABASE_URL&&url.pathname==='/auth/v1/user'){
      calls.push('auth');assert.equal(headers.get('apikey'),env.SUPABASE_ANON_KEY);
      if(fault.authTimeout)throw new DOMException('fixture timeout','TimeoutError');
      if(fault.authStatus)return Response.json({error:'fixture'},{status:fault.authStatus});
      if(fault.authMalformed)return Response.json({id:'not-uuid'});
      const id=syntheticUser(headers.get('authorization')||'');
      return id?Response.json({id}):Response.json({error:'invalid'},{status:401});
    }
    if(url.origin===env.SUPABASE_URL&&url.pathname.startsWith('/rest/v1/rpc/')){
      const name=url.pathname.split('/').at(-1);calls.push('rpc:'+name);
      if(!Object.hasOwn(rpcArgs,name))return fail(name);
      assert.equal(headers.get('authorization'),'Bearer '+env.SUPABASE_SERVICE_ROLE_KEY);
      const body=JSON.parse(opts.body);assert.deepEqual(Object.keys(body).sort(),[...rpcArgs[name]].sort());
      if(fault.quotaStatus)return Response.json({error:'fixture'},{status:fault.quotaStatus});
      if(Object.hasOwn(fault,'quota'))return Response.json(fault.quota);
      await db.exec('SET ROLE service_role');
      try{
        const params=rpcArgs[name].map(key=>body[key]);
        const q=await db.query('SELECT public.'+name+'('+params.map((_,i)=>'$'+(i+1)).join(',')+') result',params);
        return Response.json(q.rows[0].result);
      }catch(e){return Response.json({error:e.code},{status:500});}
      finally{await db.exec('RESET ROLE');}
    }
    if(url.origin==='https://api.openai.com'){
      assert.equal(headers.get('authorization'),'Bearer '+env.OPENAI_API_KEY);
      if(url.pathname==='/v1/audio/transcriptions'){
        calls.push('provider:stt');assert.ok(opts.body.get('file').size>10000);
        if(providerTransport)return providerTransport('stt',input,opts);
        return mode('stt',()=>Response.json({text:phrase}));
      }
      if(url.pathname==='/v1/responses'){
        calls.push('provider:text');const body=JSON.parse(opts.body);
        assert.equal(body.store,false);
        const text=body.text?.format?.name==='lesson_partner_turn'?JSON.stringify({reply:'Muy bien. ¿Y tú?',done:true}):'Muy bien. ¿Y tú?';
        if(providerTransport)return providerTransport('text',input,opts);
        return mode('text',()=>Response.json({output:[{content:[{type:'output_text',text}]}]}));
      }
      if(url.pathname==='/v1/audio/speech'){
        calls.push('provider:tts');assert.equal(JSON.parse(opts.body).response_format,'wav');
        if(providerTransport)return providerTransport('tts',input,opts);
        return mode('tts',()=>new Response(wav()));
      }
      if(url.pathname==='/v1/live/sessions'){
        if(providerTransport)return fail('live provider is not supported by the bounded turn validation');
        calls.push('provider:live');assert.equal(JSON.parse(opts.body).session.model,'gpt-live-1.1');
        return mode('live',()=>Response.json({transport:{sdp:'v=0\r\n'},session:{id:'fixture-session'}}));
      }
    }
    if(url.origin==='https://fixture.stt.speech.microsoft.com'){
      calls.push('provider:azure');assert.equal(headers.get('Ocp-Apim-Subscription-Key'),env.AZURE_SPEECH_KEY);
      if(providerTransport)return providerTransport('azure',input,opts);
        return mode('azure',()=>Response.json({RecognitionStatus:'Success',DisplayText:phrase}));
    }
    return fail(url.origin+url.pathname);
  };
  globalThis.Deno={env:{get:key=>env[key]},serve:fn=>{captured=fn;}};
  async function call(name,n,body,options={}){
    const r=await handlers[name](new Request('https://edge.fixture.invalid/'+name,{
      method:options.method||'POST',
      headers:{authorization:options.auth??'Bearer '+token(n),'content-type':'application/json'},
      ...(!['OPTIONS','GET'].includes(options.method)?{body:options.raw??JSON.stringify(body)}:{})
    }));
    return {status:r.status,body:r.status===204||options.method==='OPTIONS'?null:await r.json()};
  }
  const start=(name,n)=>call(name,n,name===L?{action:'start',level:'A1',lessonId:'lesson-'+n,situation:'Find a bus stop.',objective:'Ask where it is.',target:'¿Dónde está?'}:{action:'start',level:'A1'});
  const turn=(name,n,id,recording=wav())=>call(name,n,{action:'turn',sessionId:id,wav:recording.toString('base64')});
  const live={mode:'assessment',level:'A1',situation:'Find a bus stop.',sdp:'v=0\r\n'};
  async function close(){globalThis.fetch=originalFetch;globalThis.Deno=originalDeno;await db.close();}
  try{
    for(const name of [C,L,R]){
      captured=null;
      await import(new URL('supabase/functions/'+name+'/index.ts',root));
      assert.equal(typeof captured,'function');handlers[name]=captured;
    }
    await db.exec(`
      CREATE ROLE anon NOLOGIN NOBYPASSRLS;
      CREATE ROLE authenticated NOLOGIN NOBYPASSRLS;
      CREATE ROLE service_role NOLOGIN BYPASSRLS;
      GRANT USAGE ON SCHEMA public TO anon,authenticated,service_role;
      CREATE SCHEMA auth;
      CREATE TABLE auth.users (id uuid PRIMARY KEY);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
        $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      GRANT USAGE ON SCHEMA auth TO anon,authenticated,service_role;
      CREATE TABLE public.billing_entitlements (user_id uuid PRIMARY KEY, founder boolean NOT NULL DEFAULT false, subscription_status text NOT NULL DEFAULT 'none');
      CREATE TABLE public.billing_daily_usage (user_id uuid NOT NULL, day date NOT NULL, used integer NOT NULL, PRIMARY KEY (user_id,day));
      GRANT SELECT ON public.billing_entitlements TO service_role;
      GRANT ALL ON public.billing_daily_usage TO service_role;
    `);
    for (const file of migrations) {
      await db.exec(await readFile(new URL('supabase/migrations/'+file,root),'utf8'));
    }
    for(let n=1;n<=24;n++){
      await db.query('INSERT INTO auth.users(id) VALUES ($1)',[fixtureId(n)]);
      await db.query("INSERT INTO public.generated_lessons(id,user_id,level_code,title,lesson_data) VALUES ($1,$2,'A1','Synthetic','{}')",['lesson-'+n,fixtureId(n)]);
    }

    return {
      db, calls, unexpected, providerCalls, reset,
      setFault:value=>{fault=value;}, getFault:()=>fault,
      call, start, turn, live,
      applyReviewGrant:async()=>db.exec(await readFile(new URL('docs/reliability/phase-4-3-voice-read.sql.review',root),'utf8')),
      close,
    };
  }catch(e){await close();throw e;}
}
