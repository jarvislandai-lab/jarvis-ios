import AVFoundation
import Capacitor
import Contacts
import NaturalLanguage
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
        CAPPluginMethod(name: "voiceCapabilities", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openURL", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "findContact", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readImages", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "recognizeText", returnType: CAPPluginReturnPromise)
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
        let requestedLanguage = call.getString("language") ?? "auto"
        let language = requestedLanguage == "auto" ? preferredSpeechLocale() : requestedLanguage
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

    /// Reports the locales and voices that this installed iOS runtime actually exposes.
    @objc func voiceCapabilities(_ call: CAPPluginCall) {
        let locales = SFSpeechRecognizer.supportedLocales().map { $0.identifier }.sorted()
        let recognition = ["en-US", "ru-RU", "hy-AM"].map { identifier -> [String: Any] in
            guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: identifier)) else {
                return ["language": identifier, "supported": false, "available": false, "onDevice": false]
            }
            return ["language": identifier, "supported": locales.contains(identifier), "available": recognizer.isAvailable, "onDevice": recognizer.supportsOnDeviceRecognition]
        }
        let voices = AVSpeechSynthesisVoice.speechVoices().map { voice -> [String: Any] in
            ["identifier": voice.identifier, "name": voice.name, "language": voice.language,
             "quality": voice.quality == .premium ? "premium" : voice.quality == .enhanced ? "enhanced" : "default"]
        }.sorted { ($0["language"] as? String ?? "") < ($1["language"] as? String ?? "") }
        call.resolve(["recognition": recognition, "voices": voices, "preferredLanguages": Locale.preferredLanguages])
    }

    private func preferredSpeechLocale() -> String {
        let supported = SFSpeechRecognizer.supportedLocales().map { $0.identifier }.filter { identifier in
            SFSpeechRecognizer(locale: Locale(identifier: identifier))?.supportsOnDeviceRecognition == true
        }
        for preferred in Locale.preferredLanguages {
            if let match = supported.first(where: { $0 == preferred }) { return match }
            if let match = supported.first(where: { $0.hasPrefix(String(preferred.prefix(2)) + "-") }) { return match }
        }
        return "en-US"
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
        let requestedLanguage = call.getString("language") ?? "auto"
        let language = requestedLanguage == "auto" ? detectedSpeechLanguage(text) : requestedLanguage
        let requestedVoice = call.getString("voiceIdentifier")
        DispatchQueue.main.async {
            if !(call.getBool("queue") ?? false) { self.synthesizer.stopSpeaking(at: .immediate) }
            let utterance = AVSpeechUtterance(string: text)
            utterance.voice = self.bestVoice(language, requestedIdentifier: requestedVoice)
            let rate = call.getFloat("rate") ?? AVSpeechUtteranceDefaultSpeechRate
            utterance.rate = min(max(rate, 0.38), 0.58)
            utterance.pitchMultiplier = min(max(call.getFloat("pitch") ?? 1.0, 0.8), 1.2)
            utterance.postUtteranceDelay = 0.12
            self.synthesizer.speak(utterance)
            self.notifyListeners("speechState", data: ["state": "speaking"])
            call.resolve(["state": "speaking", "language": language, "voice": utterance.voice?.identifier ?? "system-default"])
        }
    }

    /// Premium or enhanced voice if the user has downloaded one; otherwise the system default.
    private func detectedSpeechLanguage(_ text: String) -> String {
        let recognizer = NLLanguageRecognizer()
        recognizer.processString(text)
        switch recognizer.dominantLanguage {
        case .some(.armenian): return "hy-AM"
        case .some(.russian): return "ru-RU"
        case .some(.english): return "en-US"
        default: return Locale.preferredLanguages.first ?? "en-US"
        }
    }

    private func bestVoice(_ language: String, requestedIdentifier: String?) -> AVSpeechSynthesisVoice? {
        let all = AVSpeechSynthesisVoice.speechVoices()
        if let identifier = requestedIdentifier,
           let selected = all.first(where: { $0.identifier == identifier && $0.language == language }) { return selected }
        let matching = all.filter { $0.language == language }
        return matching.max { $0.quality.rawValue < $1.quality.rawValue } ?? AVSpeechSynthesisVoice(language: language)
    }

    /// Keep OCR output conservative: uncertain glyphs are marked instead of guessed.
    private func makeTextRecognitionRequest() -> VNRecognizeTextRequest {
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.usesLanguageCorrection = true
        request.automaticallyDetectsLanguage = true
        let supported = (try? VNRecognizeTextRequest.supportedRecognitionLanguages(for: .accurate, revision: request.revision)) ?? []
        let preferred = ["hy-AM", "ru-RU", "en-US"].filter { supported.contains($0) }
        if !preferred.isEmpty { request.recognitionLanguages = preferred }
        return request
    }

    private func recognizedLines(_ request: VNRecognizeTextRequest) -> String {
        let lines = (request.results ?? []).sorted { $0.boundingBox.midY > $1.boundingBox.midY }.map { observation -> String in
            guard let candidate = observation.topCandidates(1).first, candidate.confidence >= 0.42 else { return "[unclear]" }
            return candidate.string
        }
        return lines.joined(separator: "\n")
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
                        let recognize = self.makeTextRecognitionRequest()
                        try? VNImageRequestHandler(data: data, orientation: orientation, options: [:]).perform([recognize])
                        text = self.recognizedLines(recognize)
                    }
                    images.append(["created": asset.creationDate?.timeIntervalSince1970 ?? 0, "text": text])
                }
                call.resolve(["images": images])
            }
        }
    }

    @objc func recognizeText(_ call: CAPPluginCall) {
        guard let encoded = call.getString("imageBase64"),
              let data = Data(base64Encoded: encoded),
              !data.isEmpty,
              data.count <= 20 * 1024 * 1024 else {
            call.reject("The image could not be read or is larger than the 20 MB OCR limit.", "OCR_INVALID_IMAGE")
            return
        }
        DispatchQueue.global(qos: .userInitiated).async {
            let request = self.makeTextRecognitionRequest()
            do {
                try VNImageRequestHandler(data: data, options: [:]).perform([request])
                let text = self.recognizedLines(request)
                DispatchQueue.main.async { call.resolve(["text": text]) }
            } catch {
                DispatchQueue.main.async { call.reject("On-device text recognition failed.", "OCR_FAILED") }
            }
        }
    }
}
