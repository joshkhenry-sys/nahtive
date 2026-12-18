#!/usr/bin/env node
'use strict';
// iOS-only native audio routing. No backend or existing login/lesson changes.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const MARKER = '/* nahtive-ios-native-live-audio-v1 */';
const SWIFT = String.raw`
// BEGIN NAHTIVE NATIVE LIVE AUDIO
import AVFoundation

@objc(NahtiveLiveAudioPlugin)
public class NahtiveLiveAudioPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NahtiveLiveAudioPlugin"
    public let jsName = "NahtiveLiveAudio"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "begin", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "refresh", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "speakerTest", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "end", returnType: CAPPluginReturnPromise)
    ]
    private var sessionID: String?
    private var previous: (AVAudioSession.Category, AVAudioSession.Mode, AVAudioSession.CategoryOptions)?
    private var tonePlayer: AVAudioPlayer?

    private func details() -> [String: Any] {
        let audio = AVAudioSession.sharedInstance()
        return [
            "outputs": audio.currentRoute.outputs.map { $0.portType.rawValue },
            "inputs": audio.currentRoute.inputs.map { $0.portType.rawValue },
            "volume": Double(audio.outputVolume),
            "category": audio.category.rawValue,
            "mode": audio.mode.rawValue
        ]
    }

    // Do not override a selected headset. Only correct the quiet built-in receiver
    // automatically, and use a temporary override when the user requests speaker.
    private func configure(forceSpeaker: Bool) throws {
        let audio = AVAudioSession.sharedInstance()
        let mode: AVAudioSession.Mode = audio.mode == .voiceChat || audio.mode == .videoChat ? audio.mode : .default
        let externalOutput = audio.currentRoute.outputs.contains { $0.portType != .builtInReceiver && $0.portType != .builtInSpeaker }
        let wantsDefaultSpeaker = forceSpeaker || !externalOutput
        var options: AVAudioSession.CategoryOptions = [.allowBluetooth]
        if wantsDefaultSpeaker { options.insert(.defaultToSpeaker) }
        if audio.category != .playAndRecord || (wantsDefaultSpeaker && !audio.categoryOptions.contains(.defaultToSpeaker)) {
            try audio.setCategory(.playAndRecord, mode: mode, options: options)
        }
        try audio.setActive(true)
        let receiverOnly = !audio.currentRoute.outputs.isEmpty &&
            audio.currentRoute.outputs.allSatisfy { $0.portType == .builtInReceiver }
        if forceSpeaker || receiverOnly {
            try audio.overrideOutputAudioPort(.speaker)
        }
    }

    @objc public func begin(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let id = call.getString("id"), !id.isEmpty else { call.reject("Missing live audio session"); return }
            guard self.sessionID == nil || self.sessionID == id else { call.reject("A live audio session is already active"); return }
            let audio = AVAudioSession.sharedInstance()
            if self.sessionID == nil {
                self.previous = (audio.category, audio.mode, audio.categoryOptions)
                self.sessionID = id
            }
            do {
                try self.configure(forceSpeaker: false)
                call.resolve(self.details())
            } catch {
                call.reject("Native audio route: " + error.localizedDescription)
            }
        }
    }

    @objc public func refresh(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let id = call.getString("id"), id == self.sessionID else { call.reject("Live audio session ended"); return }
            do {
                try self.configure(forceSpeaker: call.getBool("speaker") ?? false)
                call.resolve(self.details())
            } catch {
                call.reject("Native audio route: " + error.localizedDescription)
            }
        }
    }

    // Short, locally generated sound. No network, microphone recording, or AI request.
    @objc public func speakerTest(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let id = call.getString("id"), id == self.sessionID else { call.reject("Live audio session ended"); return }
            do {
                try self.configure(forceSpeaker: false)
                let rate = 24000, count = 9600
                var samples = Data()
                for i in 0..<count {
                    let t = Double(i) / Double(rate)
                    let fade = min(1.0, min(t / 0.015, (0.4 - t) / 0.02))
                    var value = Int16(sin(2 * Double.pi * 660 * t) * max(0, fade) * 7500).littleEndian
                    withUnsafeBytes(of: &value) { samples.append(contentsOf: $0) }
                }
                var wav = Data("RIFF".utf8)
                func word(_ value: UInt16) {
                    var v = value.littleEndian
                    withUnsafeBytes(of: &v) { wav.append(contentsOf: $0) }
                }
                func dword(_ value: UInt32) {
                    var v = value.littleEndian
                    withUnsafeBytes(of: &v) { wav.append(contentsOf: $0) }
                }
                dword(UInt32(36 + samples.count))
                wav.append(Data("WAVEfmt ".utf8)); dword(16); word(1); word(1)
                dword(UInt32(rate)); dword(UInt32(rate * 2)); word(2); word(16)
                wav.append(Data("data".utf8)); dword(UInt32(samples.count)); wav.append(samples)
                self.tonePlayer?.stop()
                self.tonePlayer = try AVAudioPlayer(data: wav)
                self.tonePlayer?.volume = 0.85
                guard self.tonePlayer?.play() == true else { call.reject("Native speaker test did not start"); return }
                call.resolve(self.details())
            } catch {
                call.reject("Native speaker test: " + error.localizedDescription)
            }
        }
    }

    @objc public func end(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let id = call.getString("id"), id == self.sessionID else { call.resolve(); return }
            self.tonePlayer?.stop(); self.tonePlayer = nil
            let audio = AVAudioSession.sharedInstance()
            let saved = self.previous
            self.previous = nil; self.sessionID = nil
            do {
                if audio.category == .playAndRecord { try audio.overrideOutputAudioPort(.none) }
                if let saved = saved {
                    try audio.setCategory(saved.0, mode: saved.1, options: saved.2)
                }
                call.resolve()
            } catch {
                call.reject("Could not restore audio category: " + error.localizedDescription)
            }
        }
    }
}

@objc(NahtiveLiveAudioViewController)
public class NahtiveLiveAudioViewController: CAPBridgeViewController {
    public override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(NahtiveLiveAudioPlugin())
    }
}
// END NAHTIVE NATIVE LIVE AUDIO
`;

const RUNTIME = String.raw`
    /* nahtive-ios-native-live-audio-v1 */
    function createNahtiveNativeLiveAudio(status) {
      if (window.Capacitor?.getPlatform?.() !== 'ios' && location.protocol !== 'capacitor:') return null;
      const plugin = window.Capacitor?.Plugins?.NahtiveLiveAudio;
      const id = String(Date.now()) + '-' + Math.random().toString(36).slice(2);
      let stopped=false, panel, line, timer, currentRoute='Native audio starting', peak=null, energy=null, incoming=null, statsBusy=false, beginPromise;
      const show = () => {
        if (!line) return;
        line.textContent = 'iOS native · ' + currentRoute + ' · incoming ' +
          (incoming == null ? 'pending' : Math.round(incoming/1024) + ' KB') +
          ' · voice signal ' + (peak != null ? Math.round(peak*1000)/10 + '% peak' : energy != null ? energy > 0 ? 'detected' : 'zero' : 'not reported');
      };
      async function call(method, extra={}) {
        if (!plugin || typeof plugin[method] !== 'function') { currentRoute='Native bridge missing — rebuild in Xcode'; show(); return null; }
        try {
          const result = await plugin[method]({id,...extra});
          if (result?.outputs) {currentRoute=(result.outputs.join(', ')||'no output route')+' · volume '+Math.round((result.volume||0)*100)+'%'; show();}
          return result;
        } catch(e) {currentRoute=String(e?.message||e).slice(0,180); show(); console.warn('Ñahtive native live audio:', currentRoute); return null;}
      }
      const begin = () => beginPromise ||= call('begin');
      const refresh = async (speaker=false) => {
        await begin();
        if (!stopped) await call('refresh',{speaker});
      };
      const end = () => {
        if (stopped) return;
        stopped=true; clearInterval(timer); panel?.remove();
        void Promise.resolve(beginPromise).then(()=>call('end'));
      };
      const attach = (pc, stream, audio, session) => {
        if (stopped || !status) return;
        panel=document.createElement('div'); panel.id='nahtive-native-live-audio';
        panel.style.cssText='padding:12px;margin:8px 0;border:1px solid #b5bbc4;border-radius:8px;background:#fff;color:#0f172a;font-size:13px;line-height:1.45;overflow-wrap:anywhere';
        line=document.createElement('div'); show();
        const note=document.createElement('div');note.textContent='Test speaker: listen for a short tone.';
        const buttons=document.createElement('div');buttons.style.cssText='display:flex;gap:8px;flex-wrap:wrap;margin:8px 0';
        const button=(label,action)=>{
          const b=document.createElement('button');b.type='button';b.textContent=label;
          b.style.cssText='background:#f5b800;color:#0f172a;border:0;border-radius:6px;padding:10px;font-weight:700';
          b.addEventListener('click',async()=>{b.disabled=true;try{await action();}finally{b.disabled=false;}});buttons.appendChild(b);
        };
        button('Use speaker',async()=>{
          // Start playback directly from this user gesture before awaiting the bridge.
          document.querySelector('#nahtive-ios-audio-test button')?.click();
          audio.muted=false; audio.volume=1; const playing=audio.srcObject?audio.play().catch(()=>{}):Promise.resolve();
          await refresh(true); await playing; note.textContent='Speaker route requested. Listen to the next partner response.';
        });
        button('Test speaker',async()=>{
          const active=stream.getAudioTracks().filter(t=>t.enabled);active.forEach(t=>{t.enabled=false;});
          try {
            await begin();
            const result=stopped?null:await call('speakerTest'); 
            note.textContent=result?'Did you hear the short tone? If yes, native output works.':'Speaker test unavailable; check the native route above.';
            await new Promise(r=>setTimeout(r,600));
          } finally {if (!stopped && liveVoiceSession===session) active.forEach(t=>{t.enabled=true;});}
        });
        panel.append(line,buttons,note); status.after(panel);
        timer=setInterval(async()=>{
          if (liveVoiceSession!==session) {end();return;}
          if (session.closing) return;
          if (statsBusy)return;statsBusy=true;
          try {
            const stats=await pc.getStats();let bytes=null;
            stats.forEach(r=>{
              if(r.type!=='inbound-rtp'||(r.kind||r.mediaType)!=='audio')return;
              if(Number.isFinite(r.bytesReceived))bytes=(bytes||0)+r.bytesReceived;
              if(Number.isFinite(r.audioLevel))peak=Math.max(peak??0,r.audioLevel);
              if(Number.isFinite(r.totalAudioEnergy))energy=Math.max(energy??0,r.totalAudioEnergy);
            });
            incoming=bytes;show();
          }catch(e){console.warn('Ñahtive inbound stats:',e?.name);}finally{statsBusy=false;}
        },1000);
      };
      return {begin,refresh,end,attach};
    }
`;

function transform(src) {
 if(src.includes(MARKER))return src;
 const start=src.indexOf("async function startLiveConversation("),end=src.indexOf("async function endLiveConversation()",start);
 if (start<0||end<0)throw Error('Could not find live conversation functions; nothing changed.');
 let before=src.slice(0,start), body=src.slice(start,end), after=src.slice(end);
 function once(old,next){if(body.split(old).length!==2)throw Error('Expected one live audio anchor: '+old.slice(0,90));body=body.replace(old,()=>next);}
 once("let stream = null, pc = null;", "let stream = null, pc = null;\n      const nativeLiveAudio = createNahtiveNativeLiveAudio(status);");
 const gum="stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });";
 once(gum, "if(nativeLiveAudio)void nativeLiveAudio.begin();\n        "+gum+"\n        if(nativeLiveAudio)await nativeLiveAudio.refresh();");
 once("stream.getTracks().forEach(track => pc.addTrack(track, stream));", 
   "if(nativeLiveAudio)pc.addEventListener('track', event => {\n          remoteAudio.srcObject=event.streams[0]||new MediaStream([event.track]);\n          remoteAudio.muted=false;remoteAudio.volume=1;\n          void nativeLiveAudio.refresh().then(()=>{if(liveVoiceSession?.pc===pc)void remoteAudio.play().catch(()=>{});});\n        });\n        stream.getTracks().forEach(track => pc.addTrack(track, stream));");
 once("const activeSession = liveVoiceSession;", "const activeSession = liveVoiceSession;\n        if(nativeLiveAudio){activeSession.nativeLiveAudio=nativeLiveAudio;nativeLiveAudio.attach(pc,stream,remoteAudio,activeSession);}");
 const catchAnchor="document.getElementById('nahtive-live-audio')?.remove();";
 once(catchAnchor,catchAnchor+" nativeLiveAudio?.end();");
 // All known paths: normal end and route away. Do not delete previous diagnostics or layout.
 const cleanup=/session\.remoteAudio\?\.remove\(\);(?:\s*session\.restoreIosRoute\?\.\(\);)?/g;
 function addCleanup(s){return s.replace(cleanup, m=>m+" session.nativeLiveAudio?.end();");}
 const beforeNext=addCleanup(before), afterNext=addCleanup(after);
 if(after===afterNext)throw Error('Could not locate normal conversation cleanup; nothing changed.');
 return beforeNext+RUNTIME+'\n    '+body+afterNext;
}

function transformSwift(src){
 if(src.includes('// BEGIN NAHTIVE NATIVE LIVE AUDIO'))return src;
 if(!/import\s+Capacitor\b/.test(src)||!src.includes('class AppDelegate'))throw Error('Unexpected AppDelegate.swift; no files changed.');
 return src.trimEnd()+'\n'+SWIFT+'\n';
}
function transformStoryboard(src){
 if(src.includes('customClass="NahtiveLiveAudioViewController"'))return src;
 const tags=[...src.matchAll(/<viewController\b[^>]*customClass="CAPBridgeViewController"[^>]*>/g)];
 if(tags.length!==1)throw Error('Expected a standard Capacitor Main.storyboard. No files changed; share the existing custom view controller if present.');
 const tag=tags[0][0];
 let next=tag.replace('customClass="CAPBridgeViewController"','customClass="NahtiveLiveAudioViewController"');
 next=next.replace(/\s+customModule="[^"]*"/g,'').replace(/\s+customModuleProvider="[^"]*"/g,'');
 next=next.slice(0,-1)+' customModule="App" customModuleProvider="target">';
 return src.replace(tag,next);
}
// Capacitor 9 hosts its bridge in SwiftUI rather than Main.storyboard.
function transformCapacitorView(src){
 if(!/\bstruct\s+CapacitorView\s*:\s*UIViewControllerRepresentable\b/.test(src)||!/import\s+Capacitor\b/.test(src))throw Error('Unexpected CapacitorView.swift; no files changed. Share its contents to adapt the native bridge.');
 if(/\bNahtiveLiveAudioViewController\s*\(/.test(src))return src;
 const instances=[...src.matchAll(/\bCAPBridgeViewController\s*\(\s*\)/g)];
 if(instances.length!==1)throw Error('Expected one standard CAPBridgeViewController() constructor in CapacitorView.swift; no files changed.');
 return src.replace(instances[0][0],'NahtiveLiveAudioViewController()');
}
function bridgeEntry(root){
 const view='ios/App/App/CapacitorView.swift';
 if(fs.existsSync(path.join(root,view)))return {rel:view,transform:transformCapacitorView};
 const storyboard='ios/App/App/Base.lproj/Main.storyboard';
 if(fs.existsSync(path.join(root,storyboard)))return {rel:storyboard,transform:transformStoryboard};
 const direct='ios/App/App/Main.storyboard';
 if(fs.existsSync(path.join(root,direct)))return {rel:direct,transform:transformStoryboard};
 throw Error('No standard CapacitorView.swift or Main.storyboard found; no files changed. Run: find ios/App/App -maxdepth 4 -name "*.swift"');
}
function validateScripts(src){
 for (const m of src.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
   if(/\bsrc\s*=|\btype\s*=\s*["'](?:application\/ld\+json|module|application\/json)["']/i.test(m[1]))continue;
   if(m[2].trim())new vm.Script(m[2]);
 }
}
function install(root) {
 const entry=bridgeEntry(root);
 const rel=['www/index.html','ios/App/App/AppDelegate.swift',entry.rel];
 const files=rel.map(n=>path.join(root,n)), old=files.map(f=>fs.readFileSync(f,'utf8'));
 const next=[transform(old[0]),transformSwift(old[1]),entry.transform(old[2])];
 validateScripts(next[0]);
 const backup=path.join(root,'.nahtive-native-audio-backup'); const changed=[];
 try {
  for(let i=0;i<files.length;i++){
   if(old[i]===next[i])continue;
   const b=path.join(backup,rel[i]);fs.mkdirSync(path.dirname(b),{recursive:true});
   if(!fs.existsSync(b))fs.writeFileSync(b,old[i],{flag:'wx'});
   fs.writeFileSync(files[i]+'.native-audio-tmp',next[i]);fs.renameSync(files[i]+'.native-audio-tmp',files[i]);changed.push(i);
  }
 }catch(e){for(const i of changed.reverse())fs.writeFileSync(files[i],old[i]);throw e;}
 console.log('Native iOS live audio routing installed ('+changed.length+' files changed). Bridge: '+entry.rel+'. Rebuild in Xcode.');
 console.log('Start Converse, tap Test speaker, then Use speaker if needed. Backups: '+backup);
}
module.exports={transform,transformSwift,transformStoryboard,transformCapacitorView,bridgeEntry,validateScripts,install};
if(require.main===module)install(process.cwd());
