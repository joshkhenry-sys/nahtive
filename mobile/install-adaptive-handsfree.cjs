#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const marker='NAHTIVE_HANDSFREE_ADAPTIVE_V3';
const vad="    function converseVad(){return {floor:null,hotSince:null,hotPeak:null,onset:null,lastVoice:null,first:null,prev:null,earlyLevel:null,voiceLevel:null};}\n    function converseVadSample(v,db,t){\n      if(!Number.isFinite(db)||!Number.isFinite(t))return false;\n      db=Math.max(-100,Math.min(0,db));\n      if(v.first===null){v.first=t;v.prev=t;v.floor=Math.max(-95,Math.min(-15,db));v.earlyLevel=db;return false;}\n      if(t<=v.prev)return false;\n      const prev=v.prev;v.prev=t;\n      if(v.onset===null){\n        // Relative threshold allows quiet voices without interpreting steady room noise as speech.\n        const threshold=Math.max(-73,v.floor+6);\n        if(db>=threshold){\n          if(v.hotSince===null){v.hotSince=t;v.hotPeak=db;}else v.hotPeak=Math.max(v.hotPeak,db);\n          if(t-v.hotSince>=.15){v.onset=v.hotSince;v.lastVoice=t;v.voiceLevel=v.hotPeak;return false;}\n        }else{\n          v.hotSince=null;v.hotPeak=null;\n          // If speech was already in progress when the first meter sample arrived,\n          // a sustained level followed by a substantial drop can recover that onset.\n          if(t-v.first>=.30&&v.earlyLevel>=-64&&db<=v.earlyLevel-10){\n            v.onset=v.first;v.lastVoice=prev;v.voiceLevel=v.earlyLevel;\n            v.floor=Math.max(-95,Math.min(-15,db));return false;\n          }\n          v.floor=Math.max(-95,Math.min(-15,db<v.floor?v.floor*.35+db*.65:v.floor*.98+db*.02));\n        }\n        v.earlyLevel=v.earlyLevel*.82+db*.18;\n        return false;\n      }\n      // Match both the ambient floor and the user's relative speaking volume.\n      // This prevents ordinary room noise from keeping the turn open forever.\n      const threshold=Math.max(-74,v.floor+3.5,v.voiceLevel-12);\n      if(db>=threshold){v.lastVoice=t;v.voiceLevel=Math.max(db,v.voiceLevel*.90+db*.10);}\n      return t-v.lastVoice>=2.6&&v.lastVoice-v.onset>=.15;\n    }\n";
function patch(original){
  if(original.includes(marker))return original;
  if(!original.includes('NAHTIVE_CONVERSE_COMPLETE_TURNS_V1')||!original.includes('NAHTIVE_LESSON_VOICE_V1'))throw Error('Install the complete conversation turns update first. No changes written.');
  let s=original;
  function one(a,b,label){const n=s.split(a).length-1;if(n!==1)throw Error(label+': expected one match, found '+n+'. No changes written.');s=s.replace(a,()=>b);}
  const a=s.indexOf('    function converseVad(){'),b=s.indexOf('    function converseDecode(',a);
  if(a<0||b<0||!s.slice(a,b).includes('return t-v.lastVoice>=2.6')||!s.slice(a,b).includes('Preserve original PCM'))throw Error('Expected complete-turn VAD block. No changes written.');
  s=s.slice(0,a)+'    // '+marker+' — adaptive speech onset and automatic end pause.\n'+vad+'    // VAD never trims the captured PCM.\n'+s.slice(b);
  one("converseStatus('Your turn. Speak naturally.');","converseStatus('Preparing microphone…');",'hands-free arming');
  one("converseStatus('Listening… Take your time. Tap Send or pause when finished.');","converseStatus('Speech detected — pause about 3 seconds to send, or tap Send.');",'speech onset status');
  one("converseStatus(autoCapable?'Your turn. Speak naturally; pause about 3 seconds to send.':'Recording… Tap Send when finished.');","converseStatus(autoCapable?'Listening for your voice… Speak now.':'Recording… Tap Send when finished.');",'recording ready status');
  one("observe(Number(m.db),Number(m.seconds));","const db=Number.parseFloat(String(m.db??''));if(!Number.isFinite(db))throw Error('Microphone meter returned no level');observe(db,performance.now()/1000);",'native metering clock and validation');
  return s;
}
function verify(s){
  const a=s.indexOf('    function converseVad(){'),b=s.indexOf('    function converseDecode(',a);
  const ctx=vm.createContext({});new vm.Script(s.slice(a,b)+'\nglobalThis.make=converseVad;globalThis.sample=converseVadSample;').runInContext(ctx);
  function trace(sections){
    const v=ctx.make(),events=[];let step=0;
    for(const [seconds,db] of sections)for(let i=0;i<Math.round(seconds*10);i++){const t=step++/10;if(ctx.sample(v,typeof db==='function'?db(i):db,t))events.push(t);}
    return {v,events};
  }
  function ends(sections,after,before,label){const {events}=trace(sections);assert.ok(events.length,label+' never sent');assert.ok(events[0]>=after&&events[0]<=before,label+' sent at '+events[0]);}
  for(const db of [-100,-72,-52,-35])assert.equal(trace([[12,db]]).events.length,0,'steady background must not submit');
  ends([[1,-84],[1,-55],[3,-84]],4.45,4.75,'quiet speaker');
  ends([[1,-45],[1,-30],[3,-45]],4.45,4.75,'noisy room');
  ends([[1,-85],[1,-30],[3,-57]],4.45,4.75,'ambient level rose during speech');
  ends([[1,-42],[3,-75]],3.45,3.75,'speech already started before the first sample');
  ends([[.8,-80],[.8,-50],[1.8,-80],[.8,-50],[3,-80]],6.55,6.95,'thinking pause between clauses');
  assert.equal(trace([[1,-75],[.1,-25],[3,-75]]).events.length,0,'single meter spike must not submit');
  assert.ok(s.includes('observe(db,performance.now()/1000)'),'native monotonic clock');
  assert.ok(s.includes('converseNativeWav(raw)')&&s.includes('converseWav(pcm,rate)'),'complete audio unchanged');
}
function main(){
  const file=path.resolve(process.argv[2]||'www/index.html');
  const original=fs.readFileSync(file,'utf8'),next=patch(original);
  if(original===next){console.log('Adaptive hands-free already installed.');return;}
  for(const m of next.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi))if(!/\bsrc\s*=/.test(m[1])&&!/application\/(?:ld\+json|json)/.test(m[1]))new vm.Script(m[2]);
  verify(next);
  const backup=file+'.adaptive-handsfree-backup';if(!fs.existsSync(backup))fs.copyFileSync(file,backup);
  const tmp=file+'.adaptive-handsfree-tmp';try{fs.writeFileSync(tmp,next);fs.renameSync(tmp,file);}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
  console.log('Adaptive hands-free installed. Automatic speech detection, 2.6-second pause, full audio, and native audio preserved.');
}
if(require.main===module)main();
module.exports={patch,verify};
