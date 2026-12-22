// NAHTIVE_IOS_DUPLEX_AUDIO_V1 — private pilot. No networking or stored audio.
// The existing JavaScript gateway retains authentication and all spending limits.
import AVFoundation
import Capacitor

private final class NahtivePCMFramer {
    private let width: Double
    private var left: Double
    private var sum = 0.0
    private var packet = Data()
    init(rate: Double) {
        width = rate / 24000.0
        left = width
        packet.reserveCapacity(960)
    }
    func consume(_ buffer: AVAudioPCMBuffer, emit: (Data) -> Void) {
        guard let samples = buffer.floatChannelData?[0] else { return }
        for i in 0..<Int(buffer.frameLength) {
            let sample = Double(samples[i])
            let value = sample.isFinite ? max(-1.0, min(1.0, sample)) : 0.0
            var remaining = 1.0
            while remaining > 1e-9 {
                let used = min(left, remaining)
                sum += value * used
                remaining -= used
                left -= used
                if left <= 1e-9 {
                    let s = max(-1.0, min(1.0, sum / width))
                    var pcm = Int16((s < 0 ? s * 32768 : s * 32767).rounded()).littleEndian
                    withUnsafeBytes(of: &pcm) { packet.append(contentsOf: $0) }
                    left = width
                    sum = 0
                    if packet.count == 960 {
                        emit(packet)
                        packet = Data()
                        packet.reserveCapacity(960)
                    }
                }
            }
        }
    }
}

@objc(NahtiveDuplexAudioPlugin)
public final class NahtiveDuplexAudioPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NahtiveDuplexAudioPlugin"
    public let jsName = "NahtiveDuplexAudio"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "startDuplex", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "playDuplex", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopDuplex", returnType: CAPPluginReturnPromise)
    ]
    private var owner: String?
    private var engine: AVAudioEngine?
    private var player: AVAudioPlayerNode?
    private var hasTap = false
    private var pendingSamples = 0
    private var previous: (AVAudioSession.Category, AVAudioSession.Mode, AVAudioSession.CategoryOptions)?
    private var observers: [NSObjectProtocol] = []

    private func stopEngine() {
        owner = nil
        for observer in observers { NotificationCenter.default.removeObserver(observer) }
        observers.removeAll()
        player?.stop()
        engine?.stop()
        if hasTap { engine?.inputNode.removeTap(onBus: 0) }
        hasTap = false
        player = nil
        engine = nil
        pendingSamples = 0
        let session = AVAudioSession.sharedInstance()
        if let saved = previous {
            try? session.overrideOutputAudioPort(.none)
            try? session.setActive(false, options: .notifyOthersOnDeactivation)
            try? session.setCategory(saved.0, mode: saved.1, options: saved.2)
        }
        previous = nil
    }

    private func fault(_ id: String, _ code: String) {
        guard owner == id else { return }
        notifyListeners("duplexFault", data: ["id": id, "code": code])
        stopEngine()
    }

    @objc public func startDuplex(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let id = call.getString("id"), !id.isEmpty, id.count <= 128, self.owner == nil else {
                call.reject("Native duplex audio is already active or the session is invalid."); return
            }
            self.owner = id
            AVAudioSession.sharedInstance().requestRecordPermission { granted in
                DispatchQueue.main.async {
                    guard self.owner == id else { call.reject("Microphone session ended."); return }
                    guard granted else { self.stopEngine(); call.reject("Microphone access was denied."); return }
                    do {
                        let session = AVAudioSession.sharedInstance()
                        self.previous = (session.category, session.mode, session.categoryOptions)
                        try session.setCategory(.playAndRecord, mode: .voiceChat, options: [.defaultToSpeaker, .allowBluetooth])
                        try session.setActive(true)
                        // Respect headsets; only correct a built-in receiver route.
                        if !session.currentRoute.outputs.isEmpty && session.currentRoute.outputs.allSatisfy({ $0.portType == .builtInReceiver }) {
                            try session.overrideOutputAudioPort(.speaker)
                        }
                        let engine = AVAudioEngine()
                        self.engine = engine
                        let input = engine.inputNode
                        try input.setVoiceProcessingEnabled(true)
                        let format = input.outputFormat(forBus: 0)
                        guard format.sampleRate >= 8000, format.sampleRate <= 192000, format.channelCount > 0,
                              format.commonFormat == .pcmFormatFloat32, !format.isInterleaved,
                              let output = AVAudioFormat(standardFormatWithSampleRate: 24000, channels: 1) else {
                            self.stopEngine(); call.reject("Native microphone format is unavailable."); return
                        }
                        let player = AVAudioPlayerNode()
                        self.player = player
                        engine.attach(player)
                        engine.connect(player, to: engine.mainMixerNode, format: output)
                        let framer = NahtivePCMFramer(rate: format.sampleRate)
                        // Bound pending deliveries so a stalled WebView cannot accumulate audio.
                        let slots = DispatchSemaphore(value: 10)
                        input.installTap(onBus: 0, bufferSize: 1024, format: format) { [weak self] buffer, _ in
                            framer.consume(buffer) { data in
                                guard slots.wait(timeout: .now()) == .success else { return }
                                DispatchQueue.main.async { [weak self] in
                                    defer { slots.signal() }
                                    guard let self = self, self.owner == id else { return }
                                    self.notifyListeners("duplexFrame", data: ["id": id, "pcm": data.base64EncodedString()])
                                }
                            }
                        }
                        self.hasTap = true
                        engine.prepare()
                        try engine.start()
                        player.play()
                        let center = NotificationCenter.default
                        self.observers.append(center.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] _ in
                            self?.fault(id, "interrupted")
                        })
                        self.observers.append(center.addObserver(forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main) { [weak self] _ in
                            self?.fault(id, "route_changed")
                        })
                        NSLog("NAHTIVE_IOS_DUPLEX native engine ready")
                        call.resolve(["rate": 24000, "frameBytes": 960])
                    } catch {
                        self.stopEngine()
                        call.reject("Native microphone or audio engine could not start.")
                    }
                }
            }
        }
    }

    @objc public func playDuplex(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let id = call.getString("id"), id == self.owner, let player = self.player,
                  let text = call.getString("pcm"), text.count <= 128000,
                  let bytes = Data(base64Encoded: text), !bytes.isEmpty, bytes.count <= 96000, bytes.count % 2 == 0 else {
                call.reject("Native playback data or session is invalid."); return
            }
            let count = bytes.count / 2
            guard self.pendingSamples + count <= 72000,
                  let format = AVAudioFormat(standardFormatWithSampleRate: 24000, channels: 1),
                  let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(count)),
                  let channel = buffer.floatChannelData?[0] else {
                self.fault(id, "playback_backlog"); call.reject("Native playback backlog."); return
            }
            buffer.frameLength = AVAudioFrameCount(count)
            bytes.withUnsafeBytes { (raw: UnsafeRawBufferPointer) in
                for i in 0..<count {
                    let bits = UInt16(raw[i * 2]) | (UInt16(raw[i * 2 + 1]) << 8)
                    channel[i] = Float(Int16(bitPattern: bits)) / 32768.0
                }
            }
            self.pendingSamples += count
            player.scheduleBuffer(buffer, completionCallbackType: .dataPlayedBack) { [weak self] _ in
                DispatchQueue.main.async {
                    guard let self = self, self.owner == id else { return }
                    self.pendingSamples = max(0, self.pendingSamples - count)
                    if self.pendingSamples == 0 { self.notifyListeners("duplexOutput", data: ["id": id, "playing": false]) }
                }
            }
            if !player.isPlaying { player.play() }
            call.resolve()
        }
    }

    @objc public func stopDuplex(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let id = call.getString("id"), self.owner == id { self.stopEngine() }
            call.resolve()
        }
    }
}
