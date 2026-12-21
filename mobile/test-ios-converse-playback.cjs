'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const vm=require('node:vm');
const {patch}=require('./install-ios-converse-playback.cjs');
const swift='@objc(NahtivePronunciationPlugin)\nCAPPluginMethod(name: "playConverse", returnType: CAPPluginReturnPromise)\nCAPPluginMethod(name: "stopConversePlayback", returnType: CAPPluginReturnPromise)\n@objc public func playConverse(\n@objc public func stopConversePlayback(';
const marker='    // NAHTIVE_CONVERSE_PHASE9_V1';
const end="    async function startLiveConversation(mode = 'lesson') {";
const source='<script>\n'+marker+'\n    // NAHTIVE_LESSON_VOICE_V1\n'+end+'}\n</script>\n<button id="converse-handsfree">Hands-free: on</button>';
const patched=patch(source,swift);
const block=patched.slice(patched.indexOf(marker),patched.indexOf(end));
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function boot(platform='ios',outcome={finished:true}){
  const trace=[],session={handsFree:true,remaining:3,mode:'practice',playToken:0};
  const plugin={start(){trace.push('record');},stop(){},playConverse({wav}){trace.push(['native',wav]);return outcome instanceof Error?Promise.reject(outcome):Promise.resolve(outcome);},stopConversePlayback(){trace.push('stop-native');return Promise.resolve();}};
  class Audio{
    constructor(){trace.push('web-audio');}
    play(){trace.push('web-play');return Promise.resolve();}
    pause(){}
    removeAttribute(){}
    load(){}
  }
  const ctx=vm.createContext({window:{Capacitor:{getPlatform:()=>platform,Plugins:{NahtivePronunciation:plugin}},addEventListener(){}},document:{addEventListener(){}},Audio,Blob,URL,atob,setTimeout:()=>1,clearTimeout(){}});
  vm.runInContext(block,ctx);
  Object.assign(ctx,{converseActive:s=>s===session,converseMuteWeb(){},converseButton(){},converseStatus(t){trace.push(['status',t]);},converseReleaseWebMic(){trace.push('release-mic');},converseReady(s,t){trace.push(['ready',t]);},converseScheduleCapture(){trace.push('rearm');},converseLimit(){trace.push('limit');},createSilentAudioUrl:()=>URL.createObjectURL(new Blob(['silence']))});
  return {ctx,session,trace};
}
test('installer removes obsolete controls and is idempotent; fails closed without native bridge',()=>{
  assert.match(patched,/NAHTIVE_IOS_CONVERSE_PLAYBACK_FIRST_V1/);
  assert.doesNotMatch(patched,/Hands-free: (?:on|off)|Replay partner/);
  assert.equal(patch(patched,swift),patched);
  assert.throws(()=>patch(source,'not installed'),/bridge is missing/);
  assert.throws(()=>patch('<script></script>',swift),/Expected the installed/);
});
test('opening iOS partner reply uses native playback before first recording; re-arms once only after completion',async()=>{
  const {ctx,session,trace}=boot();
  ctx.conversePrime(session);
  ctx.conversePlay(session,'UklGRg==');
  assert.deepEqual(trace.filter(x=>Array.isArray(x)&&x[0]==='native'),[['native','UklGRg==']]);
  assert(!trace.includes('record'));
  assert(!trace.includes('web-audio'));
  assert(!trace.includes('rearm'));
  await tick();
  assert.equal(trace.filter(x=>x==='rearm').length,1);
});
test('iOS native rejection pauses instead of silently falling back or opening mic',async()=>{
  const {ctx,session,trace}=boot('ios',Error('route failed'));
  ctx.conversePlay(session,'UklGRg==');
  await tick();
  assert.equal(session.handsFree,false);
  assert(!trace.includes('web-audio'));
  assert(!trace.includes('rearm'));
  assert(trace.some(x=>Array.isArray(x)&&x[0]==='ready'&&x[1].includes('iOS could not play')));
});
test('missing audio reports the actual missing payload and pauses on either platform',()=>{
  for(const platform of ['ios','android']){
    const {ctx,session,trace}=boot(platform);
    ctx.conversePlay(session,null);
    assert.equal(session.handsFree,false);
    assert(!trace.includes('rearm'));
    assert(trace.some(x=>Array.isArray(x)&&x[0]==='ready'&&x[1].includes('Partner text arrived without audio')));
  }
});
test('Android keeps the ordinary web audio path and waits for playback to finish',async()=>{
  const {ctx,session,trace}=boot('android');
  ctx.conversePrime(session);
  ctx.conversePlay(session,'UklGRg==');
  await tick();
  assert(trace.includes('web-play'));
  assert(!trace.some(x=>Array.isArray(x)&&x[0]==='native'));
  assert(!trace.includes('rearm'));
  const onended=session.player.onended;
  onended();onended();
  assert.equal(trace.filter(x=>x==='rearm').length,1);
});
