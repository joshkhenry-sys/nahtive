import { test } from 'node:test';
import assert from 'node:assert/strict';
import { C,L,R,fixtureId,phrase,token,wav,createVoiceFixture } from './voice-fixture.mjs';

test('actual voice handlers with local PostgreSQL and isolated HTTP providers',async t=>{
  const f=await createVoiceFixture();
  const {db,calls,unexpected,providerCalls,reset,setFault,getFault,call,start,turn,live,applyReviewGrant,close}=f;
  try{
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
        reset();setFault(bad);assert.equal((await call(name,1,live)).status,503);assert.deepEqual(calls,['auth']);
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
    await applyReviewGrant();
    await t.test('malformed quota cannot open a session',async()=>{
      for(const name of [C,L,R])for(const quota of [{allowed:'false'},null,{allowed:1}]){
        reset();getFault().quota=quota;
        const r=name===R?await call(R,2,live):await start(name,2);
        assert.equal(r.status,503);assert.deepEqual(providerCalls(),[]);
      }
      for(const name of [C,L]){
        reset();getFault().quota={allowed:true,session_id:'invalid',seconds:240,turn_limit:8};
        assert.equal((await start(name,2)).status,503);assert.deepEqual(providerCalls(),[]);
      }
    });
    await t.test('quota service unavailable cannot spend',async()=>{
      for(const name of [C,L,R]){
        reset();getFault().quotaStatus=503;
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
        reset();getFault().quota={allowed:true,remaining:'7',level:'A1'};
        assert.equal((await turn(name,3,id)).status,503);assert.deepEqual(providerCalls(),[]);
      }
    });
    for(const [name,id,starting] of [[C,()=>c,11],[L,()=>l,7]]){
      for(const [i,kind] of ['timeout','invalid-json','null'].entries()){
        await t.test(name+' retains transcript and actual remaining count after text '+kind,async()=>{
          reset();getFault().text=kind;
          const r=await turn(name,3,id());
          assert.equal(r.status,502);assert.equal(r.body.transcript,phrase);assert.equal(r.body.remaining,starting-i-1);
          assert.equal(providerCalls().filter(x=>x==='provider:text').length,1);
          assert.ok(!providerCalls().includes('provider:tts'));
        });
      }
      await t.test(name+' degrades to text when TTS returns invalid audio',async()=>{
        reset();getFault().tts='invalid-audio';const r=await turn(name,3,id());
        assert.equal(r.status,200);assert.equal(r.body.audio,null);assert.equal(r.body.transcript,phrase);assert.ok(r.body.reply);
      });
    }
    await t.test('Converse STT timeout does not replay audio or call another provider',async()=>{
      reset();getFault().stt='timeout';
      const r=await turn(C,3,c);assert.equal(r.status,502);assert.equal(r.body.remaining,6);
      assert.deepEqual(providerCalls(),['provider:stt']);
    });
    await t.test('explicit STT rejection uses the existing Azure fallback once',async()=>{
      reset();getFault().stt='rejected';
      const r=await turn(C,3,c);assert.equal(r.status,200);assert.equal(r.body.transcript,phrase);
      assert.deepEqual(providerCalls(),['provider:stt','provider:azure','provider:text','provider:tts']);
    });
    await t.test('unrecognized speech cannot trigger text or TTS',async()=>{
      for(const [name,id,stt] of [[C,c,'stt'],[L,l,'azure']]){
        reset();getFault()[stt]='silence';const r=await turn(name,3,id);
        assert.equal(r.status,422);assert.deepEqual(providerCalls(),['provider:'+stt]);
      }
    });
    await t.test('lesson Azure timeout preserves remaining quota',async()=>{
      reset();getFault().azure='timeout';const r=await turn(L,3,l);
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
        reset();getFault().live=kind;const r=await call(R,n,live);
        assert.equal(r.status,502);assert.ok(!JSON.stringify(r.body).includes('fixture-private-provider-detail'));
        assert.deepEqual(providerCalls(),['provider:live']);
      }
    });
    await t.test('legacy provider timeout is retryable without automatic redial',async()=>{
      reset();getFault().live='timeout';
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
  }finally{await close();}
});
