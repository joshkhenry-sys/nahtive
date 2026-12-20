#!/usr/bin/env node
'use strict';
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const assert = require('node:assert/strict');
const marker = 'NAHTIVE_CONVERSE_COMPLETE_TURNS_V1';
function patch(original) {
  if (original.includes(marker)) return original;
  if (!original.includes('NAHTIVE_LESSON_VOICE_V1') || !original.includes('NAHTIVE_CONVERSE_HANDSFREE_V2')) {
    throw Error('Expected hands-free Converse and lesson voice installation. No changes written.');
  }
  let s = original;
  function one(a,b,label) {
    const count = s.split(a).length-1;
    if(count!==1) throw Error(label+': expected one match, found '+count+'. No changes written.');
    s=s.replace(a,()=>b);
  }
  one('// A local energy detector with adaptive noise floor, onset confirmation, and a 1.25 s end pause.',
      '// '+marker+' — preserve the entire recorded response; allow a longer thinking pause.', 'VAD marker');
  one('return t-v.lastVoice>=1.25&&v.lastVoice-v.onset>=.12;',
      'return t-v.lastVoice>=2.6&&v.lastVoice-v.onset>=.12;', 'silence cutoff');
  one('    function converseTrim(pcm,rate,vad){\n      if(!vad||vad.onset===null||vad.lastVoice===null)return pcm;\n      const from=Math.max(0,Math.floor((vad.onset-.45)*rate));\n      const to=Math.min(pcm.length,Math.ceil((vad.lastVoice+.45)*rate));\n      return to-from>=Math.ceil(rate*.35)?pcm.subarray(from,to):pcm;\n    }',
      '    // VAD decides when to send, never which words to keep. Preserve original PCM.', 'remove audio clipping');
  one('function converseNativeWav(result, vad){','function converseNativeWav(result){','native WAV signature');
  one('return converseWav(converseTrim(samples,fmt.rate,vad),fmt.rate);',
      'return converseWav(samples,fmt.rate);','native WAV full capture');
  one('converseNativeWav(raw,autoCapable&&vad.onset!==null?vad:null)',
      'converseNativeWav(raw)','native recording');
  one('converseWav(converseTrim(pcm,rate,autoCapable&&vad.onset!==null?vad:null),rate)',
      'converseWav(pcm,rate)','web recording');
  one("converseStatus('Listening… Pause briefly when finished.');",
      "converseStatus('Listening… Take your time. Tap Send or pause when finished.');",'listening status');
  one("converseStatus(autoCapable?'Your turn. Speak naturally; pause briefly to send.':'Recording… Tap Send when finished.');",
      "converseStatus(autoCapable?'Your turn. Speak naturally; pause about 3 seconds to send.':'Recording… Tap Send when finished.');",'recording status');
  return s;
}
function verify(s) {
  const a=s.indexOf('    function converseVad(){');
  const b=s.indexOf('    function converseStopAudio(',a);
  if(a<0||b<0)throw Error('Unable to verify audio functions. No changes written.');
  const code=s.slice(a,b);
  const c=vm.createContext({atob,btoa});
  new vm.Script(code).runInContext(c);
  new vm.Script('globalThis.makeVad=converseVad;globalThis.observe=converseVadSample;globalThis.makeWav=converseWav;globalThis.nativeWav=converseNativeWav;globalThis.encode=converseEncode;').runInContext(c);
  const v=c.makeVad();
  assert.equal(c.observe(v,-70,0),false);
  assert.equal(c.observe(v,-25,.2),false);
  assert.equal(c.observe(v,-25,.4),false);
  assert.equal(c.observe(v,-70,2.2),false,'1.8 second thinking pause must not send');
  assert.equal(c.observe(v,-25,2.3),false,'second clause continues the same turn');
  assert.equal(c.observe(v,-25,3),false);
  assert.equal(c.observe(v,-70,5.5),false,'2.5 second pause must not send');
  assert.equal(c.observe(v,-70,5.7),true,'speech ends after 2.6 seconds of silence');
  const idle=c.makeVad();
  for(let i=0;i<100;i++)assert.equal(c.observe(idle,-70,i*.1),false,'idle is not speech');
  const pcm=new Float32Array(16000*8);
  // Voice at both ends, with a long gap in between; test full-length round trip.
  for(let i=0;i<pcm.length;i++) if(i<16000||i>pcm.length-16000) pcm[i]=.1*Math.sin(i*.2);
  const wav=c.makeWav(pcm,16000);
  assert.equal(wav.byteLength,44+pcm.length*2);
  const result=c.nativeWav({wav:c.encode(wav)});
  assert.equal(result.byteLength,wav.byteLength,'native WAV preserves beginning, pause and ending');
  const tail=new DataView(result);let tailPeak=0;for(let i=result.byteLength-32000;i<result.byteLength;i+=2)tailPeak=Math.max(tailPeak,Math.abs(tail.getInt16(i,true)));assert.ok(tailPeak>1000,'last spoken segment retained');
}
function main() {
  const file=path.resolve(process.argv[2]||'www/index.html');
  const original=fs.readFileSync(file,'utf8'), next=patch(original);
  if(original===next){console.log('Complete-turn speech patch already installed.');return;}
  for(const m of next.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)){
    if(!/\bsrc\s*=/.test(m[1])&&!/application\/(?:ld\+json|json)/.test(m[1]))new vm.Script(m[2]);
  }
  verify(next);
  const backup=file+'.complete-turn-backup';
  if(!fs.existsSync(backup))fs.copyFileSync(file,backup);
  const tmp=file+'.complete-turn-tmp';try{fs.writeFileSync(tmp,next);fs.renameSync(tmp,file);}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
  console.log('Complete-turn speech patch installed. 2.6-second pause, full audio preserved, existing 15-second recording limit and native audio unchanged.');
}
if(require.main===module)main();
module.exports={patch,verify};
