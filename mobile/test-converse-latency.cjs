'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),vm=require('node:vm');
const {patch}=require('./install-converse-latency.cjs');
const {patchHTML}=require('./install-ios-converse-output.cjs');
const swift='@objc(NahtivePronunciationPlugin)\nCAPPluginMethod(name: "playConverse", returnType: CAPPluginReturnPromise)\nCAPPluginMethod(name: "stopConversePlayback", returnType: CAPPluginReturnPromise)\n@objc public func playConverse(\n@objc public func stopConversePlayback(';
const marker='    // NAHTIVE_CONVERSE_PHASE9_V1',end="    async function startLiveConversation(mode = 'lesson') {";
const source='<script>\n'+marker+'\n    // NAHTIVE_LESSON_VOICE_V1\n'+end+'}\n</script>';
const old=patchHTML(source,swift),updated=patch(old);
const block=updated.slice(updated.indexOf(marker),updated.indexOf(end));
const ctx=vm.createContext({window:{addEventListener(){}},document:{addEventListener(){}}});
vm.runInContext(block,ctx);
function simulate(mode,level,voiceEnd=20){
 const v=ctx.converseVad({mode,level});
 for(let i=0;i<=voiceEnd;i++){const stopped=ctx.converseVadSample(v,i<5?-80:-25,i/10);assert.equal(stopped,false);}
 for(let i=voiceEnd+1;i<100;i++)if(ctx.converseVadSample(v,-80,i/10))return i-voiceEnd;
 throw Error('did not endpoint');
}
test('only open Converse endpoint changes, and native output route code is unchanged',()=>{
 const playback=(s)=>s.slice(s.indexOf('    function conversePlay('),s.indexOf('    function converseDispose('));
 assert.equal(playback(updated),playback(old));assert.equal(patch(updated),updated);
 assert.throws(()=>patch(source),/verified iOS output/);
 assert.match(updated,/NAHTIVE_CONVERSE_LATENCY_V1/);
});
test('beginner practice waits about 1.8 seconds instead of 2.6',()=>{
 const n=simulate('practice','A2');assert(n>=18&&n<=19);
});
test('advanced practice waits about 1.5 seconds',()=>{
 const n=simulate('practice','B1');assert(n>=15&&n<=16);
});
test('assessed lesson and unknown mode retain prior 2.6 seconds',()=>{
 for(const level of ['A1','B2']){const n=simulate('lesson',level);assert(n>=26&&n<=27);}
 assert.equal(ctx.converseEndSilence(),2.6);
});
test('short answers retain a buffer and normal pauses do not split turns',()=>{
 const n=simulate('practice','A2',10);assert(n>=21&&n<=22);
 const v=ctx.converseVad({mode:'practice',level:'A2'});
 for(let i=0;i<=20;i++)assert.equal(ctx.converseVadSample(v,i<5?-80:-25,i/10),false);
 for(let i=21;i<=30;i++)assert.equal(ctx.converseVadSample(v,-80,i/10),false);
 for(let i=31;i<=40;i++)assert.equal(ctx.converseVadSample(v,-27,i/10),false);
});
test('steady room noise alone never ends a turn as speech',()=>{
 const v=ctx.converseVad({mode:'practice',level:'B1'});
 for(let i=0;i<150;i++)assert.equal(ctx.converseVadSample(v,-55,i/10),false);
});
