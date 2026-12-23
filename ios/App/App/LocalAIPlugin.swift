import Capacitor
#if canImport(FoundationModels)
import FoundationModels
#endif

@objc(LocalAIPlugin)
public class LocalAIPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "LocalAIPlugin"
    public let jsName = "LocalAI"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "generate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise)
    ]

    private var requests: [String: Task<Void, Never>] = [:]

    @objc func status(_ call: CAPPluginCall) {
        #if canImport(FoundationModels)
        if #available(iOS 26.0, *) {
            switch SystemLanguageModel.default.availability {
            case .available:
                call.resolve(["available": true, "model": "Apple Foundation Models · on device", "detail": "Apple’s on-device model is ready. JARVIS will run inference locally."])
            case .unavailable(let reason):
                let detail: String
                switch reason {
                case .deviceNotEligible: detail = "This device does not support Apple Intelligence. Select a compatible local model runtime."
                case .appleIntelligenceNotEnabled: detail = "Enable Apple Intelligence in iPhone Settings to use this on-device model."
                case .modelNotReady: detail = "iOS is preparing its model. Wait for Apple Intelligence setup to finish, then check again."
                @unknown default: detail = "Apple’s on-device model is temporarily unavailable."
                }
                call.resolve(["available": false, "model": "Apple Foundation Models", "detail": detail])
            }
        } else {
            call.resolve(["available": false, "model": "Apple Foundation Models", "detail": "Requires iOS 26 or later. This app’s minimum supported iOS version remains 16."])
        }
        #else
        call.resolve(["available": false, "model": "Apple Foundation Models", "detail": "This build was compiled with an SDK that does not include Foundation Models."])
        #endif
    }

    @objc func generate(_ call: CAPPluginCall) {
        guard let id = call.getString("conversationId"), !id.isEmpty,
              let prompt = call.getString("prompt"), !prompt.isEmpty else {
            call.reject("A conversation ID and prompt are required.")
            return
        }
        let instructions = call.getString("system") ?? "You are JARVIS, a helpful private assistant."
        requests[id]?.cancel()
        #if canImport(FoundationModels)
        guard #available(iOS 26.0, *) else {
            call.reject("Apple Foundation Models requires iOS 26 or later.")
            return
        }
        guard case .available = SystemLanguageModel.default.availability else {
            call.reject("Apple’s on-device model is unavailable. Check Apple Intelligence and model readiness in iPhone Settings.")
            return
        }
        let task = Task { @MainActor in
            do {
                let session = LanguageModelSession(instructions: instructions)
                let stream = session.streamResponse(to: prompt)
                var latest = ""
                for try await snapshot in stream {
                    guard !Task.isCancelled else { break }
                    latest = snapshot.content
                    self.notifyListeners("generation", data: ["conversationId": id, "text": latest])
                }
                if Task.isCancelled { call.reject("Generation cancelled.", "CANCELLED") }
                else if latest.isEmpty { call.reject("The on-device model returned an empty response.") }
                else { call.resolve(["text": latest]) }
            } catch {
                call.reject("On-device inference failed: \(error.localizedDescription)")
            }
            self.requests.removeValue(forKey: id)
        }
        requests[id] = task
        #else
        call.reject("Foundation Models is not present in this iOS SDK.")
        #endif
    }

    @objc func cancel(_ call: CAPPluginCall) {
        guard let id = call.getString("conversationId") else { call.resolve(); return }
        requests[id]?.cancel()
        requests.removeValue(forKey: id)
        call.resolve()
    }
}
