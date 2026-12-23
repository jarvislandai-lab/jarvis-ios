import AVFoundation
import Capacitor
import Speech

@objc(JarvisVoicePlugin)
public class JarvisVoicePlugin: CAPPlugin, CAPBridgedPlugin, AVSpeechSynthesizerDelegate {
    public let identifier = "JarvisVoicePlugin"
    public let jsName = "JarvisVoice"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "startRecognition", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopRecognition", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "speak", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pauseSpeaking", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "resumeSpeaking", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopSpeaking", returnType: CAPPluginReturnPromise)
    ]

    private let engine = AVAudioEngine()
    private var recognitionRequest: SFSpeechAudioBufferRecognitionRequest?
    private var recognitionTask: SFSpeechRecognitionTask?
    private let synthesizer = AVSpeechSynthesizer()

    private var live = false

    @objc override public func load() {
        synthesizer.delegate = self
        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(audioChanged), name: AVAudioSession.interruptionNotification, object: nil)
        center.addObserver(self, selector: #selector(audioChanged), name: AVAudioSession.routeChangeNotification, object: nil)
    }

    @objc private func audioChanged(_ note: Notification) {
        var type = "route"
        if let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt {
            type = raw == AVAudioSession.InterruptionType.began.rawValue ? "began" : "ended"
        } else if let raw = note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt,
                  let reason = AVAudioSession.RouteChangeReason(rawValue: raw),
                  reason != .oldDeviceUnavailable && reason != .newDeviceAvailable {
            return
        }
        DispatchQueue.main.async { if self.live { self.notifyListeners("audioChange", data: ["type": type]) } }
    }

    @objc func startRecognition(_ call: CAPPluginCall) {
        live = call.getBool("conversation") ?? false
        stopAudio()
        let language = call.getString("language") ?? "en-US"
        guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: language)), recognizer.isAvailable else {
            call.reject("Speech recognition is unavailable for \(language) on this iPhone.")
            return
        }
        guard recognizer.supportsOnDeviceRecognition else {
            call.reject("Offline speech recognition is unavailable for \(language). Choose an installed on-device speech language in iPhone Settings.")
            return
        }
        SFSpeechRecognizer.requestAuthorization { [weak self] authorization in
            guard let self else { call.reject("Voice service was released."); return }
            guard authorization == .authorized else { call.reject("Speech recognition permission was not granted."); return }
            AVAudioSession.sharedInstance().requestRecordPermission { allowed in
                guard allowed else { call.reject("Microphone permission was not granted."); return }
                DispatchQueue.main.async {
                    do {
                        let audio = AVAudioSession.sharedInstance()
                        if self.live {
                            try audio.setCategory(.playAndRecord, mode: .voiceChat, options: [.defaultToSpeaker, .allowBluetooth, .allowBluetoothA2DP])
                        } else {
                            try audio.setCategory(.record, mode: .measurement, options: [.duckOthers])
                        }
                        try audio.setActive(true, options: .notifyOthersOnDeactivation)
                        let request = SFSpeechAudioBufferRecognitionRequest()
                        request.shouldReportPartialResults = true
                        request.requiresOnDeviceRecognition = true
                        self.recognitionRequest = request
                        let input = self.engine.inputNode
                        try input.setVoiceProcessingEnabled(self.live)
                        let format = input.outputFormat(forBus: 0)
                        input.installTap(onBus: 0, bufferSize: 1024, format: format) { [weak self] buffer, _ in
                            request.append(buffer)
                            guard let samples = buffer.floatChannelData?[0], buffer.frameLength > 0 else { return }
                            var sum: Float = 0
                            for i in 0..<Int(buffer.frameLength) { sum += samples[i] * samples[i] }
                            self?.notifyListeners("level", data: ["value": min(1, sqrt(sum / Float(buffer.frameLength)) * 8)])
                        }
                        self.engine.prepare()
                        try self.engine.start()
                        self.recognitionTask = recognizer.recognitionTask(with: request) { [weak self] result, error in
                            guard let self, self.recognitionRequest === request else { return }
                            if let result { self.notifyListeners("transcription", data: ["text": result.bestTranscription.formattedString, "final": result.isFinal]) }
                            if let error { self.notifyListeners("voiceError", data: ["message": error.localizedDescription]); self.stopAudio() }
                        }
                        call.resolve(["state": "listening", "language": language, "onDevice": true])
                    } catch { self.stopAudio(); call.reject("Could not start microphone capture: \(error.localizedDescription)") }
                }
            }
        }
    }

    @objc func stopRecognition(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if call.getBool("end") ?? false { self.live = false }
            self.stopAudio()
            call.resolve(["state": "stopped"])
        }
    }

    @objc func speak(_ call: CAPPluginCall) {
        guard let text = call.getString("text"), !text.isEmpty else { call.reject("Text is required."); return }
        let language = call.getString("language") ?? "en-US"
        DispatchQueue.main.async {
            if !(call.getBool("queue") ?? false) { self.synthesizer.stopSpeaking(at: .immediate) }
            let utterance = AVSpeechUtterance(string: text)
            utterance.voice = AVSpeechSynthesisVoice(language: language)
            self.synthesizer.speak(utterance)
            self.notifyListeners("speechState", data: ["state": "speaking"])
            call.resolve(["state": "speaking", "language": language])
        }
    }

    @objc func pauseSpeaking(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let paused = self.synthesizer.pauseSpeaking(at: .immediate)
            guard paused else { call.reject("Speech is not currently playing."); return }
            self.notifyListeners("speechState", data: ["state": "paused"])
            call.resolve(["state": "paused"])
        }
    }

    @objc func resumeSpeaking(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let resumed = self.synthesizer.continueSpeaking()
            guard resumed else { call.reject("There is no paused speech to resume."); return }
            self.notifyListeners("speechState", data: ["state": "speaking"])
            call.resolve(["state": "speaking"])
        }
    }

    @objc func stopSpeaking(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.synthesizer.stopSpeaking(at: .immediate)
            self.notifyListeners("speechState", data: ["state": "idle"])
            call.resolve()
        }
    }

    public func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        notifyListeners("utteranceDone", data: [:])
        if !synthesizer.isSpeaking { notifyListeners("speechState", data: ["state": "idle"]) }
    }
    public func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) { notifyListeners("speechState", data: ["state": "idle"] ) }

    public func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, willSpeakRangeOfSpeechString characterRange: NSRange, utterance: AVSpeechUtterance) { notifyListeners("word", data: [:]) }

    private func stopAudio() {
        if engine.isRunning { engine.stop() }
        engine.inputNode.removeTap(onBus: 0)
        recognitionRequest?.endAudio()
        recognitionTask?.cancel()
        recognitionRequest = nil
        recognitionTask = nil
        if !live { try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation) }
    }
}
