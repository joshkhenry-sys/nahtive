#!/usr/bin/env node
'use strict';
// Scoped iOS partner playback repair. Existing microphone, OAuth and other Swift
// methods are left intact. No provider calls, dependency changes, or Android edits.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),cp=require('node:child_process');
const {patch:playbackFirst}=require('./install-ios-converse-playback.cjs');
const swiftMarker='NAHTIVE_IOS_CONVERSE_OUTPUT_V2';
const jsMarker='NAHTIVE_IOS_CONVERSE_OUTPUT_DIAGNOSTICS_V2';
function one(s,a,b,label){if(s.split(a).length!==2)throw Error(label+': source differs from the supported bridge. No changes written.');return s.replace(a,()=>b);}
function patchSwift(s){
  if(s.includes(swiftMarker))return s;
  const start=s.indexOf('@objc(NahtivePronunciationPlugin)');
  if(start<0)throw Error('Native pronunciation plugin not found.');
  const prefix=s.slice(0,start);let p=s.slice(start);
  p=one(p,'    private var conversePlaybackPrevious: (AVAudioSession.Category, AVAudioSession.Mode, AVAudioSession.CategoryOptions)?',
`    private var conversePlaybackPrevious: (AVAudioSession.Category, AVAudioSession.Mode, AVAudioSession.CategoryOptions)?
    // ${swiftMarker}: speaker routing and playback diagnostics.
    private var converseForcedSpeaker = false
    private var converseMeterTimer: Timer?
    private var conversePeakDB: Float = -160
    private var converseMeterSamples = 0
    private var converseDuration: Double = 0
    private var converseLastProgress: Double = 0
    private var converseProgressAt: TimeInterval = 0

    private func sampleConversePeak() {
        guard let player = conversePlayer, player.isPlaying else { return }
        player.updateMeters()
        for channel in 0..<player.numberOfChannels {
            conversePeakDB = max(conversePeakDB, player.peakPower(forChannel: channel))
        }
        converseMeterSamples += 1
    }

    @objc private func sampleConversePeakTimer(_ timer: Timer) {
        guard let player = conversePlayer else { timer.invalidate(); return }
        sampleConversePeak()
        let now = ProcessInfo.processInfo.systemUptime
        if player.currentTime > converseLastProgress + 0.02 {
            converseLastProgress = player.currentTime
            converseProgressAt = now
        }
        // The delegate is the normal completion path. If the route interrupts
        // playback or the delegate never fires, never leave the UI locked.
        if !player.isPlaying && converseLastProgress >= max(0.15, converseDuration - 0.25) {
            finishConversePlayback(true)
        } else if now - converseProgressAt > 2.5 {
            finishConversePlayback(false, error: "iOS partner audio stalled. Resume conversation to try again.")
        }
    }

    private func converseOutputRoute(_ session: AVAudioSession) -> String {
        let ports = session.currentRoute.outputs.map { $0.portType.rawValue }
        return ports.isEmpty ? "none" : ports.joined(separator: ",")
    }

    private func configureConverseOutput(_ session: AVAudioSession) throws {
        // Keep a selected headset, Bluetooth output, or AirPlay route. Only use
        // the duplex category for local phone audio, then correct receiver-only routing.
        let external = session.currentRoute.outputs.contains {
            $0.portType != .builtInSpeaker && $0.portType != .builtInReceiver
        }
        if external {
            try session.setCategory(.playback, mode: .default, options: [])
        } else {
            try session.setCategory(.playAndRecord, mode: .default, options: [.allowBluetooth, .allowBluetoothA2DP])
        }
        try session.setActive(true)
        let outputs = session.currentRoute.outputs
        if session.category == .playAndRecord, !outputs.isEmpty,
           outputs.allSatisfy({ $0.portType == .builtInReceiver }) {
            try session.overrideOutputAudioPort(.speaker)
            converseForcedSpeaker = true
        }
    }`,'native playback fields');
  p=one(p,'    private func finishConversePlayback(_ finished: Bool, error: String? = nil) {\n        conversePlayer?.delegate = nil',
`    private func finishConversePlayback(_ finished: Bool, error: String? = nil) {
        sampleConversePeak()
        converseMeterTimer?.invalidate()
        converseMeterTimer = nil
        let audioSession = AVAudioSession.sharedInstance()
        let route = converseOutputRoute(audioSession)
        let volume = Double(audioSession.outputVolume)
        let samples = converseMeterSamples
        let peak = Double(conversePeakDB)
        let duration = converseDuration
        if conversePlaybackCall != nil {
            NSLog("NAHTIVE_CONVERSE_OUTPUT finish: route=%@ volume=%.2f peak_db=%.1f samples=%ld duration=%.2f finished=%d", route, volume, peak, samples, duration, finished ? 1 : 0)
        }
        conversePlayer?.delegate = nil`,'native playback completion');
  p=one(p,'            try? session.setActive(false)\n            try? session.setCategory(saved.0, mode: saved.1, options: saved.2)\n        }\n        conversePlaybackPrevious = nil',
`            if converseForcedSpeaker && session.category == .playAndRecord {
                try? session.overrideOutputAudioPort(.none)
            }
            try? session.setActive(false)
            try? session.setCategory(saved.0, mode: saved.1, options: saved.2)
        }
        converseForcedSpeaker = false
        conversePlaybackPrevious = nil`,'native playback restoration');
  p=one(p,'            call?.resolve(["finished": finished])',
`            call?.resolve(["finished": finished, "outputRoute": route,
                           "outputVolume": volume, "peakDb": peak,
                           "meterSamples": samples, "duration": duration])`,'native playback result');
  p=one(p,'                try session.setCategory(.playback, mode: .default, options: [])\n                try session.setActive(true)\n                let player = try AVAudioPlayer(data: data)',
`                self.converseForcedSpeaker = false
                self.conversePeakDB = -160
                self.converseMeterSamples = 0
                self.converseDuration = 0
                try self.configureConverseOutput(session)
                let player = try AVAudioPlayer(data: data)
                self.converseDuration = player.duration
                NSLog("NAHTIVE_CONVERSE_OUTPUT start: route=%@ volume=%.2f duration=%.2f bytes=%ld", self.converseOutputRoute(session), Double(session.outputVolume), player.duration, data.count)
                guard session.outputVolume > 0 else {
                    self.finishConversePlayback(false, error: "iPhone media volume is zero. Raise the volume and resume.")
                    return
                }`,'native player setup');
  p=one(p,'                player.volume = 1.0\n                guard player.prepareToPlay(), player.play() else {\n                    self.finishConversePlayback(false, error: "Reply playback could not start")\n                    return\n                }',
`                player.volume = 1.0
                player.isMeteringEnabled = true
                guard player.prepareToPlay(), player.play() else {
                    self.finishConversePlayback(false, error: "Reply playback could not start")
                    return
                }
                self.converseLastProgress = 0
                self.converseProgressAt = ProcessInfo.processInfo.systemUptime
                self.sampleConversePeak()
                self.converseMeterTimer = Timer.scheduledTimer(timeInterval: 0.10, target: self, selector: #selector(self.sampleConversePeakTimer(_:)), userInfo: nil, repeats: true)`,'native player meter');
  return prefix+p;
}
function patchHTML(old,swift){
  let s=playbackFirst(old,swift);
  if(s.includes(jsMarker))return s;
  const a=s.indexOf('    // NAHTIVE_CONVERSE_PHASE9_V1'),b=s.indexOf("    async function startLiveConversation(mode = 'lesson') {",a);
  if(a<0||b<0)throw Error('Conversation controller not found.');
  let p=s.slice(a,b);
  p=one(p,'      if(iosPlayer){',
`      if(iosPlayer){
        // Bound the bridge independently of its completion callback. WAV byte
        // rate supplies the expected duration without another provider request.
        let replySeconds=0;
        try{
          const bytes=converseDecode(encoded),view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
          let byteRate=0,dataSize=0;
          if(bytes.length>=12&&view.getUint32(0,false)===0x52494646&&view.getUint32(8,false)===0x57415645){
            for(let at=12;at+8<=bytes.length;){
              const kind=view.getUint32(at,false),size=view.getUint32(at+4,true);
              if(kind===0x666d7420&&size>=16&&at+24<=bytes.length)byteRate=view.getUint32(at+16,true);
              if(kind===0x64617461)dataSize=Math.min(size,bytes.length-at-8);
              if(size>bytes.length-at-8)break;
              at+=8+size+(size%2);
            }
            if(byteRate>0&&dataSize>0)replySeconds=dataSize/byteRate;
          }
        }catch{}
        clearTimeout(s.playTimer);
        s.playTimer=setTimeout(()=>done('iOS partner audio did not complete. Tap Resume conversation.'),replySeconds>0?Math.max(8000,Math.min(45000,Math.ceil(replySeconds*1000)+5000)):15000);`,'native reply deadline');
  p=one(p,"        const failed=()=>{if(!valid())return;s.nativePlaying=false;done('iOS could not play the partner audio. Tap Resume conversation.');};",
`        // ${jsMarker}: surface the specific native error and report signal/route.
        const failed=(error)=>{if(!valid())return;s.nativePlaying=false;const detail=String(error?.message||'');console.warn('NAHTIVE_CONVERSE_OUTPUT error',detail);done(detail.includes('media volume is zero')?'iPhone media volume is zero. Raise the volume and resume.':detail.includes('partner audio stalled')?'iOS partner audio stalled. Tap Resume conversation.':'iOS could not play the partner audio. Tap Resume conversation.');};`,'native error handling');
  p=one(p,'if(result?.finished===true)done(false);else failed();},failed);}catch{failed();}',
"if(result?.finished===true){console.info('NAHTIVE_CONVERSE_OUTPUT',JSON.stringify(result));done(false);}else failed();},failed);}catch(error){failed(error);}",'native playback completion handling');
  s=s.slice(0,a)+p+s.slice(b);
  for(const tag of s.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi))if(!/\bsrc\s*=/.test(tag[1])&&!/application\/(?:ld\+json|json)/.test(tag[1]))new vm.Script(tag[2]);
  return s;
}
function main(){
  const root=path.resolve(process.argv[2]||'.');
  const swiftPath=path.join(root,'ios/App/App/AppDelegate.swift'),htmlPath=path.join(root,'www/index.html');
  const oldSwift=fs.readFileSync(swiftPath,'utf8'),oldHTML=fs.readFileSync(htmlPath,'utf8');
  const nextSwift=patchSwift(oldSwift),nextHTML=patchHTML(oldHTML,nextSwift);
  const changes=[[swiftPath,oldSwift,nextSwift],[htmlPath,oldHTML,nextHTML]].filter(([,a,b])=>a!==b);
  if(!changes.length){console.log('iOS Converse output update already installed.');return;}
  const stamp=Date.now(),backups=[],written=[];
  if(nextSwift!==oldSwift&&process.platform==='darwin'){
    const tmp=swiftPath+'.converse-output-parse-'+process.pid+'.swift';
    try{fs.writeFileSync(tmp,nextSwift,{flag:'wx'});const check=cp.spawnSync('xcrun',['swiftc','-parse',tmp],{encoding:'utf8'});if(check.status!==0||check.error)throw Error('Swift syntax check failed. No changes written. '+(check.stderr||check.error||'Unknown error'));}
    finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
  }
  try{
    for(const [file] of changes){const backup=file+'.converse-output-'+stamp+'.backup';fs.copyFileSync(file,backup,fs.constants.COPYFILE_EXCL);backups.push(backup);}
    for(const [file,old,next] of changes){const tmp=file+'.converse-output-'+process.pid+'.tmp';try{fs.writeFileSync(tmp,next,{flag:'wx',mode:fs.statSync(file).mode&0o777});fs.renameSync(tmp,file);written.push([file,old]);}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}}
  }catch(error){for(const [file,old] of written)fs.writeFileSync(file,old);throw error;}
  console.log('iOS Converse output routing updated. Device playback verification: search Xcode console for NAHTIVE_CONVERSE_OUTPUT.');
  console.log('Backups: '+backups.join(', '));
}
if(require.main===module){try{main();}catch(e){console.error(e.message);process.exitCode=2;}}
module.exports={patchSwift,patchHTML};
