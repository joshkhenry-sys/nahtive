#!/usr/bin/env node
'use strict';
// Mobile Converse only: shorter level-aware endpointing and local stage timing.
// Keeps the verified iOS native playback controller, lessons and all API models.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const marker='NAHTIVE_CONVERSE_LATENCY_V1';
function one(s,a,b,label){if(s.split(a).length!==2)throw Error(label+': unexpected controller version; no changes written.');return s.replace(a,()=>b);}
function patch(s){
  if(s.includes(marker))return s;
  const a=s.indexOf('    // NAHTIVE_CONVERSE_PHASE9_V1'),b=s.indexOf("    async function startLiveConversation(mode = 'lesson') {",a);
  if(a<0||b<0)throw Error('Conversation controller not found; no changes written.');
  let p=s.slice(a,b);
  if(!p.includes('NAHTIVE_IOS_CONVERSE_OUTPUT_DIAGNOSTICS_V2'))throw Error('Install the verified iOS output correction first; no changes written.');
  p=one(p,'    function converseVad(){return {floor:null,hotSince:null,hotPeak:null,onset:null,lastVoice:null,first:null,prev:null,earlyLevel:null,voiceLevel:null};}',
`    // ${marker}: shorter pauses for open conversation, not assessed lesson speech.
    function converseEndSilence(s){
      if(s?.mode!=='practice')return 2.6;
      return /^(?:B1|B2|C1|C2)$/i.test(String(s.level||''))?1.5:1.8;
    }
    function converseVad(s){return {floor:null,hotSince:null,hotPeak:null,onset:null,lastVoice:null,first:null,prev:null,earlyLevel:null,voiceLevel:null,endSilence:converseEndSilence(s)};}`,'voice detection setup');
  p=one(p,'      return t-v.lastVoice>=2.6&&v.lastVoice-v.onset>=.15;',
`      // Do not alter onset or the noise gate. Only the end-of-turn wait changes.
      // Allow extra time after very short phrases so beginners can continue.
      const wait=Number.isFinite(v.endSilence)?v.endSilence:2.6;
      const silence=v.lastVoice-v.onset<.7?Math.max(wait,2.1):wait;
      return t-v.lastVoice>=silence&&v.lastVoice-v.onset>=.15;`,'voice endpoint');
  p=one(p,'      const chunks=[],vad=converseVad();const auto=s.handsFree;let autoCapable=auto;',
'      const chunks=[],vad=converseVad(s);const auto=s.handsFree;let autoCapable=auto;','session endpoint');
  p=one(p,"        if(cancelled||finished||!converseActive(s))return;finished=true;clean();",
"        if(cancelled||finished||!converseActive(s))return;const finishAt=performance.now();finished=true;clean();",'capture timing');
  p=one(p,"          const out=await converseRequest(s,{action:'turn',sessionId:s.sessionId,wav:converseEncode(wav),history});if(!converseActive(s))return;",
`          const encodedWav=converseEncode(wav),sentAt=performance.now();
          const out=await converseRequest(s,{action:'turn',sessionId:s.sessionId,wav:encodedWav,history});if(!converseActive(s))return;
          if(s.mode==='practice'){
            const replyAt=performance.now(),voiceAt=vad.lastVoice===null?null:vad.lastVoice*1000;
            console.info('NAHTIVE_CONVERSE_LATENCY',JSON.stringify({reason,endpoint_ms:voiceAt===null?null:Math.max(0,Math.round(finishAt-voiceAt)),prepare_ms:Math.round(sentAt-finishAt),request_ms:Math.round(replyAt-sentAt),last_voice_to_reply_ms:voiceAt===null?null:Math.max(0,Math.round(replyAt-voiceAt)),ok:out.ok}));
          }`,'request timing');
  const next=s.slice(0,a)+p+s.slice(b);
  for(const tag of next.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi))
    if(!/\bsrc\s*=/.test(tag[1])&&!/application\/(?:ld\+json|json)/.test(tag[1]))new vm.Script(tag[2]);
  return next;
}
function main(){
  const file=path.join(path.resolve(process.argv[2]||'.'),'www/index.html');
  const old=fs.readFileSync(file,'utf8'),next=patch(old);
  if(old===next){console.log('Converse latency update already installed.');return;}
  const backup=file+'.converse-latency-'+Date.now()+'.backup',tmp=file+'.converse-latency-'+process.pid+'.tmp';
  fs.copyFileSync(file,backup,fs.constants.COPYFILE_EXCL);
  try{fs.writeFileSync(tmp,next,{flag:'wx',mode:fs.statSync(file).mode&0o777});fs.renameSync(tmp,file);}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
  console.log('Converse latency update installed. Native audio, lesson endpointing and AI models unchanged. Backup: '+backup);
}
if(require.main===module){try{main();}catch(e){console.error(e.message);process.exitCode=2;}}
module.exports={patch};
