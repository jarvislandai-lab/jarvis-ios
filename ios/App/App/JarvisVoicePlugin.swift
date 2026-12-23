import AVFoundation
import Capacitor
import Contacts
import Photos
import Speech
import UIKit
import Vision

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
        CAPPluginMethod(name: "stopSpeaking", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openURL", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "findContact", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readImages", returnType: CAPPluginReturnPromise)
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
                        request.taskHint = .dictation
                        request.contextualStrings = ["JARVIS"]
                        if #available(iOS 16.0, *) { request.addsPunctuation = true }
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
            utterance.voice = self.bestVoice(language)
            let rate = call.getFloat("rate") ?? AVSpeechUtteranceDefaultSpeechRate
            utterance.rate = min(max(rate, 0.4), 0.6)
            utterance.postUtteranceDelay = 0.12
            self.synthesizer.speak(utterance)
            self.notifyListeners("speechState", data: ["state": "speaking"])
            call.resolve(["state": "speaking", "language": language])
        }
    }

    /// Premium or enhanced voice if the user has downloaded one; otherwise the system default.
    private func bestVoice(_ language: String) -> AVSpeechSynthesisVoice? {
        let better = AVSpeechSynthesisVoice.speechVoices()
            .filter { $0.language == language && $0.quality.rawValue > AVSpeechSynthesisVoiceQuality.default.rawValue }
            .max { $0.quality.rawValue < $1.quality.rawValue }
        return better ?? AVSpeechSynthesisVoice(language: language)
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

// Phone actions: open links, look up contacts and read text in images, all on this iPhone.
extension JarvisVoicePlugin {
    @objc func openURL(_ call: CAPPluginCall) {
        guard let value = call.getString("url"), let url = URL(string: value) else {
            call.reject("Invalid link.")
            return
        }
        DispatchQueue.main.async {
            UIApplication.shared.open(url, options: [:]) { opened in call.resolve(["opened": opened]) }
        }
    }

    @objc func findContact(_ call: CAPPluginCall) {
        let name = call.getString("name") ?? ""
        let store = CNContactStore()
        store.requestAccess(for: .contacts) { granted, _ in
            guard granted else {
                call.reject("Contacts access is off. Turn it on in iPhone Settings > JARVIS.")
                return
            }
            let keys: [CNKeyDescriptor] = [
                CNContactFormatter.descriptorForRequiredKeys(for: .fullName),
                CNContactEmailAddressesKey as CNKeyDescriptor,
                CNContactPhoneNumbersKey as CNKeyDescriptor
            ]
            do {
                let found = try store.unifiedContacts(matching: CNContact.predicateForContacts(matchingName: name), keysToFetch: keys)
                let contacts: [[String: Any]] = found.prefix(5).map { contact in
                    [
                        "name": CNContactFormatter.string(from: contact, style: .fullName) ?? name,
                        "emails": contact.emailAddresses.map { $0.value as String },
                        "phones": contact.phoneNumbers.map { $0.value.stringValue }
                    ]
                }
                call.resolve(["contacts": contacts])
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }

    @objc func readImages(_ call: CAPPluginCall) {
        let screenshotsOnly = call.getBool("screenshotsOnly") ?? false
        let since = call.getDouble("since") ?? 0
        let limit = call.getInt("limit") ?? 1
        PHPhotoLibrary.requestAuthorization(for: .readWrite) { status in
            guard status == .authorized || status == .limited else {
                call.reject("Photo access is off. Turn it on in iPhone Settings > JARVIS.")
                return
            }
            DispatchQueue.global(qos: .userInitiated).async {
                let options = PHFetchOptions()
                options.sortDescriptors = [NSSortDescriptor(key: "creationDate", ascending: false)]
                options.fetchLimit = limit
                var filters = [NSPredicate(format: "creationDate > %@", Date(timeIntervalSince1970: since) as NSDate)]
                if screenshotsOnly {
                    filters.append(NSPredicate(format: "(mediaSubtypes & %d) != 0", PHAssetMediaSubtype.photoScreenshot.rawValue))
                }
                options.predicate = NSCompoundPredicate(andPredicateWithSubpredicates: filters)
                let assets = PHAsset.fetchAssets(with: .image, options: options)
                let request = PHImageRequestOptions()
                request.isSynchronous = true
                request.isNetworkAccessAllowed = true
                var images: [[String: Any]] = []
                assets.enumerateObjects { asset, _, _ in
                    var text = ""
                    PHImageManager.default().requestImageDataAndOrientation(for: asset, options: request) { data, _, orientation, _ in
                        guard let data = data else { return }
                        let recognize = VNRecognizeTextRequest()
                        recognize.recognitionLevel = .accurate
                        recognize.automaticallyDetectsLanguage = true
                        try? VNImageRequestHandler(data: data, orientation: orientation, options: [:]).perform([recognize])
                        text = (recognize.results ?? []).compactMap { $0.topCandidates(1).first?.string }.joined(separator: "\n")
                    }
                    images.append(["created": asset.creationDate?.timeIntervalSince1970 ?? 0, "text": text])
                }
                call.resolve(["images": images])
            }
        }
    }
}
