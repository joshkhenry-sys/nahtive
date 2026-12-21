import {test} from 'node:test';
import assert from 'node:assert/strict';
import {C,L,wav,createVoiceFixture} from './voice-fixture.mjs';
import {createProbe} from '../../scripts/reliability/voice-provider-probe.mjs';

test('manual probe exercises exact candidate payloads with a no-network transport',async()=>{
  const calls=[];
  async function transport(url,opts){
    const path=new URL(url).pathname;calls.push(path);
    assert.equal(opts.redirect,'error');
    if(path.endsWith('/speech'))return new Response(wav());
    if(path.endsWith('/transcriptions'))return Response.json({text:'Hola, me llamo Ana.'});
    if(path.endsWith('/v1')&&url.includes('.stt.speech.microsoft.com'))return Response.json({RecognitionStatus:'Success',DisplayText:'Hola, me llamo Ana.'});
    if(path.endsWith('/responses')){
      const body=JSON.parse(opts.body);
      const text=body.text?JSON.stringify({reply:'Muy bien.',done:true}):'Muy bien.';
      return Response.json({output:[{content:[{type:'output_text',text}]}]});
    }
    throw Error('Unexpected request');
  }
  const make=mode=>createProbe({approved:true,mode,openaiKey:'sk-test-placeholder',azureKey:'test-fixture',azureRegion:'eastus',transport});
  let guard=make('converse');
  const f=await createVoiceFixture({providerTransport:(...args)=>guard.request(...args)});
  try{
    await f.applyReviewGrant();
    for(const [mode,name,n,expected] of [['converse',C,11,4],['lesson',L,12,5]]){
      guard=make(mode);calls.length=0;
      const start=await f.start(name,n);assert.equal(start.status,200);assert.ok(start.body.audio);
      const turn=await f.turn(name,n,start.body.sessionId);assert.equal(turn.status,200);assert.ok(turn.body.audio);assert.equal(turn.body.transcript,'Hola, me llamo Ana.');
      assert.equal(guard.status().complete,true);assert.equal(calls.length,expected);
    }
    const prior=calls.length;
    assert.equal((await f.call('create-live-token',13,f.live)).status,502);
    assert.equal(calls.length,prior,'manual adapter must not access real-time provider');
  }finally{await f.close();}
});
