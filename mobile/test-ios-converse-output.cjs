'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {patchSwift,patchHTML}=require('./install-ios-converse-output.cjs');
// Synthetic fixture of the existing bridge, not a device project.
const swift="import AVFoundation\nimport Capacitor\n@objc(NahtivePronunciationPlugin)\npublic class NahtivePronunciationPlugin: CAPPlugin, CAPBridgedPlugin, AVAudioPlayerDelegate {\n    public let identifier = \"NahtivePronunciationPlugin\"\n    public let jsName = \"NahtivePronunciation\"\n    public let pluginMethods: [CAPPluginMethod] = [\n        CAPPluginMethod(name: \"start\", returnType: CAPPluginReturnPromise),\n        CAPPluginMethod(name: \"stop\", returnType: CAPPluginReturnPromise),\n        CAPPluginMethod(name: \"meter\", returnType: CAPPluginReturnPromise),\n        CAPPluginMethod(name: \"playConverse\", returnType: CAPPluginReturnPromise),\n        CAPPluginMethod(name: \"stopConversePlayback\", returnType: CAPPluginReturnPromise)\n    ]\n    // NAHTIVE_CONVERSE_HANDSFREE_V2: isolated metering and reply playback.\n    private var conversePlayer: AVAudioPlayer?\n    private var conversePlaybackCall: CAPPluginCall?\n    private var conversePlaybackPrevious: (AVAudioSession.Category, AVAudioSession.Mode, AVAudioSession.CategoryOptions)?\n\n    @objc public func meter(_ call: CAPPluginCall) {\n        DispatchQueue.main.async {\n            guard let recorder = self.recorder, recorder.isRecording,\n                  recorder.isMeteringEnabled else {\n                call.resolve([\"recording\": false])\n                return\n            }\n            recorder.updateMeters()\n            call.resolve([\n                \"recording\": true,\n                \"db\": Double(recorder.averagePower(forChannel: 0)),\n                \"seconds\": recorder.currentTime\n            ])\n        }\n    }\n\n    private func finishConversePlayback(_ finished: Bool, error: String? = nil) {\n        conversePlayer?.delegate = nil\n        conversePlayer?.stop()\n        conversePlayer = nil\n        let call = conversePlaybackCall\n        conversePlaybackCall = nil\n        if let saved = conversePlaybackPrevious {\n            let session = AVAudioSession.sharedInstance()\n            try? session.setActive(false)\n            try? session.setCategory(saved.0, mode: saved.1, options: saved.2)\n        }\n        conversePlaybackPrevious = nil\n        if let error = error {\n            call?.reject(error)\n        } else {\n            call?.resolve([\"finished\": finished])\n        }\n    }\n\n    @objc public func playConverse(_ call: CAPPluginCall) {\n        DispatchQueue.main.async {\n            guard self.recorder == nil, self.conversePlayer == nil else {\n                call.reject(\"Audio is already active\")\n                return\n            }\n            guard let wav = call.getString(\"wav\"), wav.count <= 4000000,\n                  let data = Data(base64Encoded: wav), !data.isEmpty else {\n                call.reject(\"Invalid reply audio\")\n                return\n            }\n            do {\n                let session = AVAudioSession.sharedInstance()\n                self.conversePlaybackPrevious = (session.category, session.mode, session.categoryOptions)\n                self.conversePlaybackCall = call\n                try session.setCategory(.playback, mode: .default, options: [])\n                try session.setActive(true)\n                let player = try AVAudioPlayer(data: data)\n                self.conversePlayer = player\n                player.delegate = self\n                player.volume = 1.0\n                guard player.prepareToPlay(), player.play() else {\n                    self.finishConversePlayback(false, error: \"Reply playback could not start\")\n                    return\n                }\n            } catch {\n                self.finishConversePlayback(false, error: error.localizedDescription)\n            }\n        }\n    }\n\n    @objc public func stopConversePlayback(_ call: CAPPluginCall) {\n        DispatchQueue.main.async {\n            self.finishConversePlayback(false)\n            call.resolve()\n        }\n    }\n\n    public func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {\n        DispatchQueue.main.async {\n            guard self.conversePlayer === player else { return }\n            self.finishConversePlayback(flag)\n        }\n    }\n\n    public func audioPlayerDecodeErrorDidOccur(_ player: AVAudioPlayer, error: Error?) {\n        DispatchQueue.main.async {\n            guard self.conversePlayer === player else { return }\n            self.finishConversePlayback(false, error: error?.localizedDescription ?? \"Reply audio could not be decoded\")\n        }\n    }\n\n    private var recorder: AVAudioRecorder?\n    @objc public func start(_ call: CAPPluginCall) {\n        DispatchQueue.main.async {\n            do {\n                        recorder.isMeteringEnabled = call.getBool(\"converseMeter\") ?? false\n                        self.recorder = recorder\n                        call.resolve([\"recording\": true, \"metering\": recorder.isMeteringEnabled, \"conversePlayback\": true])\n            }\n        }\n    }\n    @objc public func stop(_ call: CAPPluginCall) {}\n}\n";
const marker='    // NAHTIVE_CONVERSE_PHASE9_V1',end="    async function startLiveConversation(mode = 'lesson') {";
const html='<script>\n'+marker+'\n    // NAHTIVE_LESSON_VOICE_V1\n'+end+'}\n</script>';
const native=patchSwift(swift),page=patchHTML(html,native),block=page.slice(page.indexOf(marker),page.indexOf(end));
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function boot(platform='ios',implementation=()=>Promise.resolve({finished:true,peakDb:-8,outputRoute:'Speaker'})){
 const trace=[],timers=new Map(),s={handsFree:true,remaining:3,mode:'practice',playToken:0};let i=0;
 const plugin={start(){trace.push('record');},stop(){},playConverse:implementation,stopConversePlayback(){trace.push('stop-native');return Promise.resolve();}};
 class Audio{constructor(){trace.push('web-audio');}play(){trace.push('web-play');return Promise.resolve();}pause(){}removeAttribute(){}load(){}}
 const ctx=vm.createContext({window:{Capacitor:{getPlatform:()=>platform,Plugins:{NahtivePronunciation:plugin}},addEventListener(){}},document:{addEventListener(){}},console:{info(){},warn(){}},Audio,Blob,URL,atob,setTimeout(fn,delay){const id=++i;timers.set(id,{fn,delay});return id;},clearTimeout(id){timers.delete(id);}});
 vm.runInContext(block,ctx);
 Object.assign(ctx,{converseActive:x=>x===s,converseMuteWeb(){},converseButton(){},converseStatus(){},converseReleaseWebMic(){},converseReady(x,t){trace.push(['ready',t]);},converseScheduleCapture(){trace.push('rearm');},converseLimit(){trace.push('limit');},createSilentAudioUrl:()=>URL.createObjectURL(new Blob(['silence']))});
 return{ctx,s,trace,timers};
}
function wav(seconds=1){
 const n=48000*seconds,b=Buffer.alloc(44+n);b.write('RIFF',0);b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(24000,24);b.writeUInt32LE(48000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n,40);return b.toString('base64');
}
test('native repair is guarded, idempotent and preserves microphone methods',()=>{
 assert.match(native,/NAHTIVE_IOS_CONVERSE_OUTPUT_V2/);
 assert.match(native,/outputs\.allSatisfy\(\{ \$0\.portType == \.builtInReceiver \}\)/);
 assert.match(native,/if external \{[\s\S]*?setCategory\(\.playback/);
 assert.match(native,/overrideOutputAudioPort\(\.none\)/);
 assert.match(native,/now - converseProgressAt > 2.5/);
 assert.match(native,/converseMeterTimer\?\.invalidate\(\)/);
 assert.equal(native.slice(native.indexOf('    private var recorder:')),swift.slice(swift.indexOf('    private var recorder:')));
 assert.equal(patchSwift(native),native);
 assert.throws(()=>patchSwift(swift.replace('player.volume = 1.0','player.volume = 0.5')),/source differs/);
 assert.equal(patchHTML(page,native),page);
});
test('actual playback completion re-arms without browser fallback',async()=>{
 const {ctx,s,trace}=boot();ctx.conversePrime(s);ctx.conversePlay(s,wav());assert(!trace.includes('rearm'));await flush();assert.equal(trace.filter(x=>x==='rearm').length,1);assert(!trace.includes('web-audio'));
});
test('native promise hang has a bounded deadline, stops player, unlocks state, and ignores late finish',async()=>{
 let resolve;const {ctx,s,trace,timers}=boot('ios',()=>new Promise(r=>{resolve=r;}));ctx.conversePlay(s,wav());
 const timer=timers.get(s.playTimer);assert.equal(timer.delay,8000);timer.fn();assert(trace.includes('stop-native'));assert.equal(s.handsFree,false);assert(trace.some(x=>Array.isArray(x)&&x[0]==='ready'&&x[1].includes('did not complete')));
 resolve({finished:true});await flush();assert(!trace.includes('rearm'));
});
test('longer clips receive their duration plus a bounded grace period',()=>{
 const {ctx,s,timers}=boot('ios',()=>new Promise(()=>{}));ctx.conversePlay(s,wav(10));assert.equal(timers.get(s.playTimer).delay,15000);
});
test('native zero volume and stalls give actionable error instead of speaking forever',async()=>{
 for(const [message,expected] of [['iPhone media volume is zero. Raise the volume and resume.','volume is zero'],['iOS partner audio stalled.','audio stalled']]){
  const {ctx,s,trace}=boot('ios',()=>Promise.reject(Error(message)));ctx.conversePlay(s,wav());await flush();assert.equal(s.handsFree,false);assert(trace.some(x=>Array.isArray(x)&&x[0]==='ready'&&x[1].includes(expected)));assert(!trace.includes('rearm'));
 }
});
test('Android continues using web player and rearms on actual audio completion',async()=>{
 const {ctx,s,trace}=boot('android');ctx.conversePrime(s);ctx.conversePlay(s,wav());assert(trace.includes('web-play'));assert(!trace.includes('rearm'));s.player.onended();await flush();assert.equal(trace.filter(x=>x==='rearm').length,1);
});
