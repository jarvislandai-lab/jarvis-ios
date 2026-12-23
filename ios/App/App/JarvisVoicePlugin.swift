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

    @objc override public func load() { synthesizer.delegate = self }

    @objc func startRecognition(_ call: CAPPluginCall) {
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
                        try audio.setCategory(.record, mode: .measurement, options: [.duckOthers])
                        try audio.setActive(true, options: .notifyOthersOnDeactivation)
                        let request = SFSpeechAudioBufferRecognitionRequest()
                        request.shouldReportPartialResults = true
                        request.requiresOnDeviceRecognition = true
                        self.recognitionRequest = request
                        let input = self.engine.inputNode
                        let format = input.outputFormat(forBus: 0)
                        input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in request.append(buffer) }
                        self.engine.prepare()
                        try self.engine.start()
                        self.recognitionTask = recognizer.recognitionTask(with: request) { [weak self] result, error in
                            guard let self else { return }
                            if let result { self.notifyListeners("transcription", data: ["text": result.bestTranscription.formattedString, "final": result.isFinal]) }
                            if let error { self.notifyListeners("voiceError", data: ["message": error.localizedDescription]); self.stopAudio() }
                        }
                        call.resolve(["state": "listening", "language": language, "onDevice": true])
                    } catch { self.stopAudio(); call.reject("Could not start microphone capture: \(error.localizedDescription)") }
                }
            }
        }
    }

    @objc func stopRecognition(_ call: CAPPluginCall) { stopAudio(); call.resolve(["state": "stopped"]) }

    @objc func speak(_ call: CAPPluginCall) {
        guard let text = call.getString("text"), !text.isEmpty else { call.reject("Text is required."); return }
        let language = call.getString("language") ?? "en-US"
        DispatchQueue.main.async {
            self.synthesizer.stopSpeaking(at: .immediate)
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

    @objc func stopSpeaking(_ call: CAPPluginCall) { synthesizer.stopSpeaking(at: .immediate); notifyListeners("speechState", data: ["state": "idle"]); call.resolve() }

    public func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) { notifyListeners("speechState", data: ["state": "idle"] ) }
    public func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) { notifyListeners("speechState", data: ["state": "idle"] ) }

    private func stopAudio() {
        if engine.isRunning { engine.stop() }
        if engine.inputNode.numberOfInputs > 0 { engine.inputNode.removeTap(onBus: 0) }
        recognitionRequest?.endAudio()
        recognitionTask?.cancel()
        recognitionRequest = nil
        recognitionTask = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
}
