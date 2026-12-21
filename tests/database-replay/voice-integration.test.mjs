import { test } from 'node:test';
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
const C='converse-turn', L='lesson-voice-turn', R='create-live-token';
const fixtureId=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const phrase='Hola, me llamo Ana.';
const env={SUPABASE_URL:'https://fixture.invalid',SUPABASE_ANON_KEY:'fixture-anon',SUPABASE_SERVICE_ROLE_KEY:'fixture-service',OPENAI_API_KEY:'fixture-openai',AZURE_SPEECH_KEY:'fixture-azure',AZURE_SPEECH_REGION:'fixture'};
const secret='offline-test-only';
const base64=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const sign=x=>createHmac('sha256',secret).update(x).digest('base64url');
function token(n,expired=false){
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
function wav(quiet=false){
  const b=Buffer.alloc(32044);
  b.write('RIFF',0);b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);
  b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);
  b.writeUInt32LE(16000,24);b.writeUInt32LE(32000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);
  b.write('data',36);b.writeUInt32LE(b.length-44,40);
  if(!quiet)for(let i=44;i<b.length;i+=2)b.writeInt16LE(Math.round(4000*Math.sin(i/12)),i);
  return b;
}

test('actual voice handlers with local PostgreSQL and isolated HTTP providers',async t=>{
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
  // No fallback to real fetch, no real provider credentials, no Supabase URL.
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
        return mode('stt',()=>Response.json({text:phrase}));
      }
      if(url.pathname==='/v1/responses'){
        calls.push('provider:text');const body=JSON.parse(opts.body);
        assert.equal(body.store,false);
        const text=body.text?.format?.name==='lesson_partner_turn'?JSON.stringify({reply:'Muy bien. ¿Y tú?',done:true}):'Muy bien. ¿Y tú?';
        return mode('text',()=>Response.json({output:[{content:[{type:'output_text',text}]}]}));
      }
      if(url.pathname==='/v1/audio/speech'){
        calls.push('provider:tts');assert.equal(JSON.parse(opts.body).response_format,'wav');
        return mode('tts',()=>new Response(wav()));
      }
      if(url.pathname==='/v1/live/sessions'){
        calls.push('provider:live');assert.equal(JSON.parse(opts.body).session.model,'gpt-live-1.1');
        return mode('live',()=>Response.json({transport:{sdp:'v=0\r\n'},session:{id:'fixture-session'}}));
      }
    }
    if(url.origin==='https://fixture.stt.speech.microsoft.com'){
      calls.push('provider:azure');assert.equal(headers.get('Ocp-Apim-Subscription-Key'),env.AZURE_SPEECH_KEY);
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
    await t.test('method and preflight never call auth or providers',async()=>{
      reset();
      for(const n of [C,L,R]){
        assert.equal((await call(n,1,{}, {method:'GET'})).status,405);
        assert.ok([200,204].includes((await call(n,1,{}, {method:'OPTIONS'})).status));
      }
      assert.deepEqual(calls,[]);
    });
    await t.test('missing, expired and forged credentials fail before quota/provider',async()=>{
      for(const name of [C,L,R])for(const auth of ['', 'Basic invalid','Bearer '+token(1,true),'Bearer '+token(1).split('.').slice(0,2).join('.')+'.forged']){
        reset();assert.equal((await call(name,1,live,{auth})).status,401);
        assert.ok(calls.every(x=>x==='auth'));
      }
    });
    await t.test('auth service faults are retryable, not expired sign-in',async()=>{
      for(const name of [C,L,R])for(const bad of [{authStatus:503},{authStatus:429},{authMalformed:true},{authTimeout:true}]){
        reset();fault=bad;assert.equal((await call(name,1,live)).status,503);assert.deepEqual(calls,['auth']);
      }
    });
    await t.test('bad and oversized bodies never reserve quota',async()=>{
      for(const name of [C,L,R])for(const raw of ['{','x'.repeat(701000)]){
        reset();assert.equal((await call(name,1,{}, {raw})).status,raw==='{'?400:413);
        assert.deepEqual(calls,['auth']);
      }
    });
    await t.test('previous missing lesson read privilege fails closed',async()=>{
      reset();assert.equal((await start(L,1)).status,503);assert.deepEqual(providerCalls(),[]);
    });
    await db.exec(await readFile(new URL('docs/reliability/phase-4-3-voice-read.sql.review',root),'utf8'));
    await t.test('malformed quota cannot open a session',async()=>{
      for(const name of [C,L,R])for(const quota of [{allowed:'false'},null,{allowed:1}]){
        reset();fault.quota=quota;
        const r=name===R?await call(R,2,live):await start(name,2);
        assert.equal(r.status,503);assert.deepEqual(providerCalls(),[]);
      }
      for(const name of [C,L]){
        reset();fault.quota={allowed:true,session_id:'invalid',seconds:240,turn_limit:8};
        assert.equal((await start(name,2)).status,503);assert.deepEqual(providerCalls(),[]);
      }
    });
    await t.test('quota service unavailable cannot spend',async()=>{
      for(const name of [C,L,R]){
        reset();fault.quotaStatus=503;
        assert.equal((name===R?await call(R,2,live):await start(name,2)).status,503);
        assert.deepEqual(providerCalls(),[]);
      }
    });
    let c,l;
    await t.test('Converse and lesson start independently, with real enforced quotas',async()=>{
      reset();const a=await start(C,3);assert.equal(a.status,200);c=a.body.sessionId;
      assert.equal(a.body.quota.bucket,'extra');assert.equal(a.body.turnLimit,12);
      assert.deepEqual(providerCalls(),['provider:tts']);
      reset();const b=await start(L,3);assert.equal(b.status,200);l=b.body.sessionId;
      assert.equal(b.body.quota.bucket,'lesson');assert.equal(b.body.turnLimit,8);assert.equal(b.body.done,false);
      assert.deepEqual(providerCalls(),['provider:text','provider:tts']);
    });
    await t.test('cross-account and invalid recordings fail before providers',async()=>{
      for(const [name,id] of [[C,c],[L,l]]){
        reset();assert.equal((await turn(name,4,id)).status,429);assert.deepEqual(providerCalls(),[]);
        reset();assert.equal((await turn(name,3,id,wav(true))).status,422);assert.deepEqual(calls,['auth']);
      }
    });
    await t.test('actual turn reservations drive STT, text and TTS',async()=>{
      for(const [name,id,remaining,stt] of [[C,c,11,'stt'],[L,l,7,'azure']]){
        reset();const r=await turn(name,3,id);
        assert.equal(r.status,200);assert.equal(r.body.transcript,phrase);assert.equal(r.body.remaining,remaining);
        assert.equal(r.body.audio,wav().toString('base64'));
        assert.deepEqual(providerCalls(),['provider:'+stt,'provider:text','provider:tts']);
        if(name===L)assert.equal(r.body.done,true);
      }
    });
    await t.test('malformed turn allowance cannot spend',async()=>{
      for(const [name,id] of [[C,c],[L,l]]){
        reset();fault.quota={allowed:true,remaining:'7',level:'A1'};
        assert.equal((await turn(name,3,id)).status,503);assert.deepEqual(providerCalls(),[]);
      }
    });
    for(const [name,id,starting] of [[C,()=>c,11],[L,()=>l,7]]){
      for(const [i,kind] of ['timeout','invalid-json','null'].entries()){
        await t.test(name+' retains transcript and actual remaining count after text '+kind,async()=>{
          reset();fault.text=kind;
          const r=await turn(name,3,id());
          assert.equal(r.status,502);assert.equal(r.body.transcript,phrase);assert.equal(r.body.remaining,starting-i-1);
          assert.equal(providerCalls().filter(x=>x==='provider:text').length,1);
          assert.ok(!providerCalls().includes('provider:tts'));
        });
      }
      await t.test(name+' degrades to text when TTS returns invalid audio',async()=>{
        reset();fault.tts='invalid-audio';const r=await turn(name,3,id());
        assert.equal(r.status,200);assert.equal(r.body.audio,null);assert.equal(r.body.transcript,phrase);assert.ok(r.body.reply);
      });
    }
    await t.test('Converse STT timeout does not replay audio or call another provider',async()=>{
      reset();fault.stt='timeout';
      const r=await turn(C,3,c);assert.equal(r.status,502);assert.equal(r.body.remaining,6);
      assert.deepEqual(providerCalls(),['provider:stt']);
    });
    await t.test('explicit STT rejection uses the existing Azure fallback once',async()=>{
      reset();fault.stt='rejected';
      const r=await turn(C,3,c);assert.equal(r.status,200);assert.equal(r.body.transcript,phrase);
      assert.deepEqual(providerCalls(),['provider:stt','provider:azure','provider:text','provider:tts']);
    });
    await t.test('unrecognized speech cannot trigger text or TTS',async()=>{
      for(const [name,id,stt] of [[C,c,'stt'],[L,l,'azure']]){
        reset();fault[stt]='silence';const r=await turn(name,3,id);
        assert.equal(r.status,422);assert.deepEqual(providerCalls(),['provider:'+stt]);
      }
    });
    await t.test('lesson Azure timeout preserves remaining quota',async()=>{
      reset();fault.azure='timeout';const r=await turn(L,3,l);
      assert.equal(r.status,502);assert.equal(r.body.remaining,1);assert.deepEqual(providerCalls(),['provider:azure']);
    });
    await t.test('lesson and Converse hard stops prevent additional provider calls',async()=>{
      for(const [name,id,count] of [[C,c,4],[L,l,1]]){
        for(let i=0;i<count;i++){reset();assert.equal((await turn(name,3,id)).status,200);}
        reset();assert.equal((await turn(name,3,id)).status,429);assert.deepEqual(providerCalls(),[]);
      }
      reset();assert.equal((await start(C,3)).status,429);assert.deepEqual(providerCalls(),[]);
    });
    await t.test('legacy open practice is blocked without quota or provider',async()=>{
      reset();assert.equal((await call(R,5,{...live,mode:'practice'})).status,409);assert.deepEqual(calls,['auth']);
    });
    await t.test('legacy assessment has authenticated allowance and bounded response',async()=>{
      reset();const r=await call(R,5,live);
      assert.equal(r.status,200);assert.equal(r.body.model,'gpt-live-1.1');assert.equal(r.body.sessionMaxSeconds,240);
      assert.deepEqual(providerCalls(),['provider:live']);
    });
    await t.test('legacy provider rejection is sanitized; malformed offer response rejected',async()=>{
      for(const [n,kind] of [[6,'rejected'],[7,'invalid-json'],[8,'null']]){
        reset();fault.live=kind;const r=await call(R,n,live);
        assert.equal(r.status,502);assert.ok(!JSON.stringify(r.body).includes('fixture-private-provider-detail'));
        assert.deepEqual(providerCalls(),['provider:live']);
      }
    });
    await t.test('legacy provider timeout is retryable without automatic redial',async()=>{
      reset();fault.live='timeout';
      const r=await call(R,9,live);assert.equal(r.status,502);assert.deepEqual(providerCalls(),['provider:live']);
    });
    await t.test('premium and expired sessions retain database-driven limits',async()=>{
      await db.query("INSERT INTO public.billing_entitlements(user_id,subscription_status) VALUES ($1,'active')",[fixtureId(10)]);
      for(const [name,limit,table] of [[C,30,'converse_sessions_v1'],[L,12,'lesson_voice_sessions_v1']]){
        reset();const r=await start(name,10);assert.equal(r.status,200);
        assert.equal(r.body.turnLimit,limit);assert.equal(r.body.sessionMaxSeconds,600);
        const spoken=await turn(name,10,r.body.sessionId);assert.equal(spoken.status,200);assert.equal(spoken.body.remaining,limit-1);
        await db.query("UPDATE public."+table+" SET expires_at=now()-interval '1 second' WHERE id=$1",[r.body.sessionId]);
        reset();assert.equal((await turn(name,10,r.body.sessionId)).status,429);assert.deepEqual(providerCalls(),[]);
      }
    });
    assert.deepEqual(unexpected,[]);
  }finally{globalThis.fetch=originalFetch;globalThis.Deno=originalDeno;await db.close();}
});
