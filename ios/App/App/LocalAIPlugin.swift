import Capacitor
import CoreML
import Darwin
import Metal
import UIKit
#if canImport(FoundationModels)
import FoundationModels
#endif

@objc(LocalAIPlugin)
public class LocalAIPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "LocalAIPlugin"
    public let jsName = "LocalAI"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "initialize", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "generate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise)
    ]

    private var requests: [String: Task<Void, Never>] = [:]
    private var verifiedInference = false

    private func deviceIdentifier() -> String {
        var size = 0
        guard sysctlbyname("hw.machine", nil, &size, nil, 0) == 0, size > 0 else { return "unavailable" }
        var value = [CChar](repeating: 0, count: size)
        guard sysctlbyname("hw.machine", &value, &size, nil, 0) == 0 else { return "unavailable" }
        return String(cString: value)
    }

    private func capabilityPayload() -> [String: Any] {
        let attributes = try? FileManager.default.attributesOfFileSystem(forPath: NSHomeDirectory())
        let freeBytes = (attributes?[.systemFreeSize] as? NSNumber)?.int64Value
        let storageValue: Any
        if let freeBytes { storageValue = NSNumber(value: freeBytes) } else { storageValue = NSNull() }
        let metalValue: Any
        if let device = MTLCreateSystemDefaultDevice() { metalValue = device.name } else { metalValue = NSNull() }
        let base: [String: Any] = [
            "nativeApp": true,
            "deviceIdentifier": deviceIdentifier(),
            "osVersion": UIDevice.current.systemVersion,
            "installedMemoryBytes": ProcessInfo.processInfo.physicalMemory,
            "availableStorageBytes": storageValue,
            "metalDevice": metalValue,
            "coreMLFrameworkAvailable": true,
            "downloadedModels": []
        ]
        #if canImport(FoundationModels)
        if #available(iOS 26.0, *) {
            let model = SystemLanguageModel.default
            let reason: String
            let compatible: Bool
            switch model.availability {
            case .available:
                reason = "Apple Foundation Models is available."
                compatible = true
            case .unavailable(let unavailableReason):
                switch unavailableReason {
                case .deviceNotEligible:
                    reason = "This device is not eligible for Apple Foundation Models."
                    compatible = false
                case .appleIntelligenceNotEnabled:
                    reason = "Turn on Apple Intelligence in iPhone Settings."
                    compatible = true
                case .modelNotReady:
                    reason = "Apple Intelligence is preparing its on-device model. Check again after setup finishes."
                    compatible = true
                @unknown default:
                    reason = "Apple Foundation Models is temporarily unavailable for a system-reported reason."
                    compatible = false
                }
            }
            return base.merging([
                "foundationCompatible": compatible,
                "foundationSystemAvailable": model.isAvailable,
                "foundationReady": verifiedInference && model.isAvailable,
                "foundationModelName": "Apple Foundation Models · system-managed on-device",
                "foundationReason": reason
            ]) { _, new in new }
        }
        #endif
        return base.merging([
            "foundationCompatible": false,
            "foundationSystemAvailable": false,
            "foundationReady": false,
            "foundationModelName": "Apple Foundation Models",
            "foundationReason": "Requires iOS 26 or later and a compatible Apple Intelligence device."
        ]) { _, new in new }
    }

    @objc func status(_ call: CAPPluginCall) {
        let capabilities = capabilityPayload()
        let systemAvailable = capabilities["foundationSystemAvailable"] as? Bool ?? false
        let reason = capabilities["foundationReason"] as? String ?? "The on-device provider could not report its availability."
        call.resolve(["available": verifiedInference && systemAvailable, "model": capabilities["foundationModelName"] ?? "Apple Foundation Models", "detail": verifiedInference && systemAvailable ? "A real on-device inference check succeeded." : reason, "capabilities": capabilities])
    }

    @objc func initialize(_ call: CAPPluginCall) {
        #if canImport(FoundationModels)
        guard #available(iOS 26.0, *) else { call.reject("Apple Foundation Models requires iOS 26 or later.", "UNAVAILABLE", nil, capabilityPayload()); return }
        guard SystemLanguageModel.default.isAvailable else { call.reject("Apple Foundation Models is not ready: \(capabilityPayload()["foundationReason"] ?? "system unavailable")", "UNAVAILABLE", nil, capabilityPayload()); return }
        if verifiedInference {
            let capabilities = capabilityPayload()
            call.resolve(["available": true, "model": capabilities["foundationModelName"] ?? "Apple Foundation Models", "detail": "A real on-device inference check succeeded earlier in this app session.", "capabilities": capabilities])
            return
        }
        Task { @MainActor in
            do {
                let session = LanguageModelSession(instructions: "Reply briefly with a readiness confirmation.")
                let response = try await session.respond(to: "Reply with the word READY.")
                guard !response.content.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { throw NSError(domain: "JarvisLocalAI", code: 1, userInfo: [NSLocalizedDescriptionKey: "The on-device inference check returned an empty response."]) }
                self.verifiedInference = true
                let capabilities = self.capabilityPayload()
                call.resolve(["available": true, "model": capabilities["foundationModelName"] ?? "Apple Foundation Models", "detail": "A real on-device inference check succeeded.", "capabilities": capabilities, "probe": response.content])
            } catch {
                self.verifiedInference = false
                call.reject("On-device model initialization and inference check failed: \(error.localizedDescription)", "INITIALIZATION_FAILED", error, self.capabilityPayload())
            }
        }
        #else
        call.reject("This app was compiled without the Foundation Models framework.", "SDK_UNAVAILABLE", nil, capabilityPayload())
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
        guard SystemLanguageModel.default.isAvailable else {
            call.reject("Apple’s on-device model is unavailable. \(capabilityPayload()["foundationReason"] ?? "Check Apple Intelligence settings and system model readiness.")", "UNAVAILABLE", nil, capabilityPayload())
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
                else { self.verifiedInference = true; call.resolve(["text": latest]) }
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
