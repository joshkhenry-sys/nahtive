import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createProbe,checkPcm,plans} from '../scripts/reliability/voice-provider-probe.mjs';
const key='sk-fixture-placeholder-not-a-real-key';
function wav(){
  const b=Buffer.alloc(32044);
  b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);
  b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(16000,24);b.writeUInt32LE(32000,28);
  b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(b.length-44,40);
  for(let i=44;i<b.length;i+=2)b.writeInt16LE(1000,i);return b;
}
const tts=()=>['https://api.openai.com/v1/audio/speech',{method:'POST',body:JSON.stringify({model:'gpt-4o-mini-tts',voice:'marin',response_format:'wav',input:'Hola.'})}];
const text=()=>['https://api.openai.com/v1/responses',{method:'POST',body:JSON.stringify({model:'gpt-5.4-mini',store:false,max_output_tokens:150,input:[]})}];
const stt=()=>{const f=new FormData();f.append('model','gpt-transcribe');f.append('file',new Blob([wav()]),'turn.wav');return ['https://api.openai.com/v1/audio/transcriptions',{method:'POST',body:f}];};
const azure=()=>['https://fixture.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=es-MX&format=simple',{method:'POST',body:wav()}];
const make=(mode='converse',transport=async()=>Response.json({ok:true}),overrides={})=>createProbe({approved:true,mode,transport,openaiKey:key,azureRegion:'eastus',azureKey:'fixture-test-azure',...overrides});
test('probe requires explicit approval, fixed route and separate key input',()=>{
  for(const opts of [{approved:false},{approved:undefined},{mode:'realtime'},{openaiKey:''},{openaiKey:'sk- fake'}])assert.throws(()=>make('converse',async()=>{},opts));
  assert.throws(()=>make('lesson',async()=>{},{azureRegion:'x.example.com'}));
  assert.throws(()=>make('lesson',async()=>{},{azureKey:''}));
});
test('strict fixed microphone WAV format and signal bounds',()=>{
  assert.equal(checkPcm(wav()),true);
  const silent=wav();silent.fill(0,44);assert.equal(checkPcm(silent),false);
  const wrong=wav();wrong.writeUInt32LE(48000,24);assert.equal(checkPcm(wrong),false);
  assert.equal(checkPcm(Buffer.alloc(480046)),false);
});
for(const mode of ['converse','lesson'])test(mode+' exact one-turn sequence and destination contract',async()=>{
  const calls=[],p=make(mode,async(url,opts)=>{calls.push(url);assert.equal(opts.redirect,'error');assert.ok(opts.signal);assert.equal(opts.method,'POST');assert.ok(!Object.values(opts.headers).includes('fixture-openai'));return Response.json({ok:true});});
  for(const n of plans[mode])await p.request(n,...({tts,stt,text,azure}[n])());
  assert.equal(p.status().complete,true);assert.equal(calls.length,mode==='converse'?4:5);
  assert.equal(calls.includes('https://eastus.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=es-MX&format=simple'),mode==='lesson');
  await assert.rejects(p.request('tts',...tts()));assert.equal(p.status().blocked,true);assert.equal(calls.length,plans[mode].length);
});
test('blocks non-approved URL/method/model/oversized body before spending',async()=>{
  for(const [url,opts] of [
    ['https://evil.example/v1/audio/speech',tts()[1]],
    ['https://api.openai.com/v1/live/sessions',tts()[1]],
    [tts()[0],{...tts()[1],method:'GET'}],
    [tts()[0],{...tts()[1],body:JSON.stringify({model:'wrong'})}],
    [tts()[0],{...tts()[1],body:JSON.stringify({model:'gpt-4o-mini-tts',voice:'marin',response_format:'wav',input:'x'.repeat(351)})}]
  ]){
    let called=0;const p=make('converse',async()=>{called++;return Response.json({});});
    await assert.rejects(p.request('tts',url,opts));assert.equal(called,0);
    await assert.rejects(p.request('tts',...tts()));assert.equal(called,0);
  }
});
test('rejected and timed-out requests permanently stop paid transport, including Azure fallback',async()=>{
  for(const failure of [async()=>new Response('',{status:429}),async()=>{throw new Error('secret error');}]){
    let attempts=0;const p=make('converse',async()=>{attempts++;if(attempts===1)return Response.json({});return failure();});
    await p.request('tts',...tts());
    await p.request('stt',...stt()).catch(e=>assert.doesNotMatch(e.message,/secret/));
    await assert.rejects(p.request('azure',...azure()));
    await assert.rejects(p.request('text',...text()));
    assert.equal(attempts,2);assert.equal(p.status().attempts.length,2);assert.equal(p.status().complete,false);
  }
});
test('concurrent requests cannot reserve two attempts',async()=>{
  let release,calls=0;const p=make('converse',async()=>{calls++;return await new Promise(r=>release=r);});
  const a=p.request('tts',...tts());await assert.rejects(p.request('tts',...tts()));
  release(Response.json({}));await a;assert.equal(calls,1);assert.equal(p.status().blocked,true);
});
