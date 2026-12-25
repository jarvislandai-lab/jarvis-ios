import Capacitor
import Foundation
import ImageIO
import Security
import os

private struct GeminiHTTPFailure: Error {
    let stage: String
    let httpStatus: Int
    let googleStatus: String?
    let googleCode: Int?
    let providerMessage: String?
    let retryAfterSeconds: Double?
    let details: [String]
}

private struct GeminiImageFailure: Error {
    let code: String
    let message: String
    let httpStatus: Int?
    let googleStatus: String?
    let googleCode: Int?
    let retryAfterSeconds: Double?
}

@objc(CloudAIPlugin)
public class CloudAIPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "CloudAIPlugin"
    public let jsName = "CloudAI"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "hasKey", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "storeKey", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "deleteKey", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "listModels", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "generate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "generateImage", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise)
    ]

    private let service = "com.jarvisdots.mobile.cloud-provider"
    private let providers: Set<String> = ["openai", "gemini", "claude", "deepseek", "grok"]
    private var requests: [String: Task<Void, Never>] = [:]
    private var requestTokens: [String: UUID] = [:]
    private let requestLock = NSLock()
    private let diagnosticLogger = Logger(subsystem: Bundle.main.bundleIdentifier ?? "com.jarvisdots.mobile", category: "GeminiImageGeneration")
    // Google docs: https://ai.google.dev/gemini-api/docs/image-generation
    // Keep in sync with src/services/image-model.ts; TypeScript passes this explicitly.
    private let supportedGeminiImageModel = "gemini-3.1-flash-image"

    private func prepareRequest(_ conversationId: String, token: UUID) {
        requestLock.lock()
        let previous = requests.removeValue(forKey: conversationId)
        requestTokens[conversationId] = token
        requestLock.unlock()
        previous?.cancel()
    }

    private func storeRequest(_ conversationId: String, token: UUID, task: Task<Void, Never>) {
        requestLock.lock()
        let current = requestTokens[conversationId] == token
        if current { requests[conversationId] = task }
        requestLock.unlock()
        if !current { task.cancel() }
    }

    private func finishRequest(_ conversationId: String, token: UUID) {
        requestLock.lock()
        defer { requestLock.unlock() }
        guard requestTokens[conversationId] == token else { return }
        requests.removeValue(forKey: conversationId)
        requestTokens.removeValue(forKey: conversationId)
    }

    private func cancelRequest(_ conversationId: String) {
        requestLock.lock()
        let task = requests.removeValue(forKey: conversationId)
        requestTokens.removeValue(forKey: conversationId)
        requestLock.unlock()
        task?.cancel()
    }

    private func provider(_ call: CAPPluginCall) -> String? {
        guard let value = call.getString("provider"), providers.contains(value) else {
            call.reject("Choose a supported cloud provider.")
            return nil
        }
        return value
    }

    // Legacy keys were device-wide. Leave them untouched and require the
    // owner to reconnect once, instead of assigning them to the next login.
    private func account(_ call: CAPPluginCall, _ name: String) -> String? {
        guard let raw = call.getString("owner"), let owner = UUID(uuidString: raw) else {
            call.reject("Sign in again before accessing this provider.", "ACCOUNT_REQUIRED")
            return nil
        }
        return owner.uuidString + ":" + name
    }

    private func query(_ provider: String) -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: service,
         kSecAttrAccount as String: provider]
    }

    private func readKey(_ provider: String) -> String? {
        var item: CFTypeRef?
        var attributes = query(provider)
        attributes[kSecReturnData as String] = true
        attributes[kSecMatchLimit as String] = kSecMatchLimitOne
        guard SecItemCopyMatching(attributes as CFDictionary, &item) == errSecSuccess,
              let data = item as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    @objc func hasKey(_ call: CAPPluginCall) {
        guard let name = provider(call), let scoped = account(call, name) else { return }
        call.resolve(["configured": readKey(scoped) != nil])
    }

    @objc func storeKey(_ call: CAPPluginCall) {
        guard let name = provider(call), let scoped = account(call, name) else { return }
        guard let key = call.getString("key")?.trimmingCharacters(in: .whitespacesAndNewlines), !key.isEmpty else {
            call.reject("Enter an API key first.")
            return
        }
        let lookup = query(scoped) as CFDictionary
        let value = key.data(using: .utf8)!
        let update = [kSecValueData as String: value] as CFDictionary
        let updated = SecItemUpdate(lookup, update)
        if updated == errSecItemNotFound {
            var item = query(scoped)
            item[kSecValueData as String] = value
            item[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
            let added = SecItemAdd(item as CFDictionary, nil)
            guard added == errSecSuccess else { call.reject("Could not save this key to iOS Keychain (\(added))."); return }
        } else if updated != errSecSuccess {
            call.reject("Could not update this key in iOS Keychain (\(updated)).")
            return
        }
        call.resolve(["configured": true])
    }

    @objc func deleteKey(_ call: CAPPluginCall) {
        guard let name = provider(call), let scoped = account(call, name) else { return }
        let result = SecItemDelete(query(scoped) as CFDictionary)
        guard result == errSecSuccess || result == errSecItemNotFound else { call.reject("Could not remove the saved API key (\(result))."); return }
        call.resolve(["configured": false])
    }

    private func request(_ url: URL, provider: String, key: String, method: String = "GET", body: [String: Any]? = nil, stage: String = "provider_request") async throws -> [String: Any] {
        var request = URLRequest(url: url, timeoutInterval: 90)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if provider == "gemini" { request.setValue(key, forHTTPHeaderField: "x-goog-api-key") }
        else if provider == "claude" {
            request.setValue(key, forHTTPHeaderField: "x-api-key")
            request.setValue("2023-06-01", forHTTPHeaderField: "anthropic-version")
        }
        else { request.setValue("Bearer \(key)", forHTTPHeaderField: "Authorization") }
        if let body { request.httpBody = try JSONSerialization.data(withJSONObject: body) }
        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw NSError(domain: "JarvisCloudAI", code: 1, userInfo: [NSLocalizedDescriptionKey: "The provider returned no HTTP response."]) }
        guard (200..<300).contains(http.statusCode) else {
            if provider == "gemini" {
                let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
                let error = json?["error"] as? [String: Any]
                let details = (error?["details"] as? [[String: Any]] ?? []).compactMap { item in
                    [item["reason"] as? String, item["domain"] as? String, item["metadata"] as? String].compactMap { $0 }.joined(separator: " ")
                }.filter { !$0.isEmpty }
                let retryAfter = Self.retryAfterSeconds(http.value(forHTTPHeaderField: "Retry-After"))
                throw GeminiHTTPFailure(
                    stage: stage,
                    httpStatus: http.statusCode,
                    googleStatus: error?["status"] as? String,
                    googleCode: error?["code"] as? Int,
                    providerMessage: Self.errorMessage(json ?? [:]).map { Self.sanitizeProviderMessage($0, key: key) },
                    retryAfterSeconds: retryAfter,
                    details: details
                )
            }
            var message: String?
            if let object = try? JSONSerialization.jsonObject(with: data), let json = object as? [String: Any] { message = Self.errorMessage(json) }
            throw NSError(domain: "JarvisCloudAI", code: http.statusCode, userInfo: [NSLocalizedDescriptionKey: message ?? "Provider request failed with HTTP \(http.statusCode)."])
        }
        guard let json = try JSONSerialization.jsonObject(with: data) as? [String: Any] else { throw NSError(domain: "JarvisCloudAI", code: 2, userInfo: [NSLocalizedDescriptionKey: "The provider returned invalid JSON."]) }
        return json
    }

    private static func errorMessage(_ json: [String: Any]) -> String? {
        if let error = json["error"] as? [String: Any], let message = error["message"] as? String { return message }
        if let message = json["message"] as? String { return message }
        return nil
    }

    private static func sanitizeProviderMessage(_ message: String, key: String) -> String {
        var safe = message.replacingOccurrences(of: key, with: "[redacted]")
        safe = safe.unicodeScalars.filter { scalar in
            !CharacterSet.controlCharacters.contains(scalar) || scalar.value == 10 || scalar.value == 9
        }.map(String.init).joined()
        return String(safe.prefix(360)).trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func retryAfterSeconds(_ value: String?) -> Double? {
        guard let value = value?.trimmingCharacters(in: .whitespacesAndNewlines), !value.isEmpty else { return nil }
        if let seconds = Double(value) { return min(max(seconds, 0), 86_400) }
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone(secondsFromGMT: 0)
        formatter.dateFormat = "EEE, dd MMM yyyy HH:mm:ss z"
        guard let date = formatter.date(from: value) else { return nil }
        return min(max(date.timeIntervalSinceNow, 0), 86_400)
    }

    @objc func listModels(_ call: CAPPluginCall) {
        guard let name = provider(call), let scoped = account(call, name) else { return }
        guard let key = readKey(scoped) else { call.reject("Save an API key before loading the provider's models.", "KEY_MISSING"); return }
        Task {
            do {
                let url: URL
                switch name {
                case "openai": url = URL(string: "https://api.openai.com/v1/models")!
                case "claude": url = URL(string: "https://api.anthropic.com/v1/models")!
                case "deepseek": url = URL(string: "https://api.deepseek.com/models")!
                case "grok": url = URL(string: "https://api.x.ai/v1/models")!
                default: url = URL(string: "https://generativelanguage.googleapis.com/v1beta/models")!
                }
                let result = try await request(url, provider: name, key: key)
                let models: [[String: String]]
                if name == "gemini" {
                    models = (result["models"] as? [[String: Any]] ?? []).compactMap { model in
                        guard let methods = model["supportedGenerationMethods"] as? [String], methods.contains("generateContent"), let fullName = model["name"] as? String else { return nil }
                        return ["id": fullName.replacingOccurrences(of: "models/", with: ""), "name": model["displayName"] as? String ?? fullName]
                    }
                } else {
                    models = (result["data"] as? [[String: Any]] ?? []).compactMap { model in
                        guard let id = model["id"] as? String else { return nil }
                        return ["id": id, "name": model["display_name"] as? String ?? id]
                    }
                }
                call.resolve(["models": models])
            } catch { call.reject("Could not load models: \(error.localizedDescription)") }
        }
    }

    @objc func generate(_ call: CAPPluginCall) {
        guard let name = provider(call), let scoped = account(call, name) else { return }
        guard let key = readKey(scoped) else { call.reject("Save an API key for this provider first.", "KEY_MISSING"); return }
        guard let conversationId = call.getString("conversationId"), !conversationId.isEmpty else { call.reject("A conversation ID is required."); return }
        guard let model = call.getString("model"), !model.isEmpty,
              let prompt = call.getString("prompt"), !prompt.isEmpty else { call.reject("A model and prompt are required."); return }
        let system = call.getString("system") ?? "You are JARVIS, a helpful assistant."
        let imageInputs = call.getArray("images", JSObject.self) ?? []
        let images: [[String: String]] = imageInputs.compactMap { item in
            guard let mimeType = item["mimeType"] as? String,
                  ["image/jpeg", "image/png", "image/webp"].contains(mimeType),
                  let data = item["dataBase64"] as? String,
                  !data.isEmpty, data.count <= 14_000_000 else { return nil }
            return ["mimeType": mimeType, "dataBase64": data]
        }
        if imageInputs.count != images.count { call.reject("An image is invalid or exceeds the supported size."); return }
        let requestToken = UUID()
        prepareRequest(conversationId, token: requestToken)
        let task = Task {
            do {
                let result: [String: Any]
                if name == "gemini" {
                    let safeModel = model.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? model
                    let url = URL(string: "https://generativelanguage.googleapis.com/v1beta/models/\(safeModel):generateContent")!
                    var parts: [[String: Any]] = [["text": prompt]]
                    for image in images {
                        guard let mimeType = image["mimeType"], let data = image["dataBase64"] else {
                            call.reject("An image is invalid or missing its data.")
                            return
                        }
                        let inlineData: [String: String] = ["mimeType": mimeType, "data": data]
                        parts.append(["inlineData": inlineData])
                    }
                    let contents: [[String: Any]] = [["role": "user", "parts": parts]]
                    let body: [String: Any] = [
                        "systemInstruction": ["parts": [["text": system]]],
                        "contents": contents
                    ]
                    result = try await request(url, provider: name, key: key, method: "POST", body: body)
                    let candidates = result["candidates"] as? [[String: Any]] ?? []
                    let content = candidates.first?["content"] as? [String: Any]
                    let responseParts = content?["parts"] as? [[String: Any]] ?? []
                    let text = responseParts.compactMap { $0["text"] as? String }.joined()
                    guard !text.isEmpty else { throw NSError(domain: "JarvisCloudAI", code: 3, userInfo: [NSLocalizedDescriptionKey: "Gemini returned no text. Check the model and safety result."]) }
                    self.finishRequest(conversationId, token: requestToken)
                    call.resolve(["text": text])
                    return
                }
                if name == "claude" {
                    var content: [[String: Any]] = [["type": "text", "text": prompt]]
                    for image in images {
                        guard let mimeType = image["mimeType"], let data = image["dataBase64"] else {
                            call.reject("An image is invalid or missing its data.")
                            return
                        }
                        content.append(["type": "image", "source": ["type": "base64", "media_type": mimeType, "data": data]])
                    }
                    let url = URL(string: "https://api.anthropic.com/v1/messages")!
                    let body: [String: Any] = ["model": model, "max_tokens": 4096, "system": system, "messages": [["role": "user", "content": content]]]
                    let result = try await request(url, provider: name, key: key, method: "POST", body: body)
                    let contentBlocks = result["content"] as? [[String: Any]] ?? []
                    let text = contentBlocks.compactMap { $0["type"] as? String == "text" ? $0["text"] as? String : nil }.joined()
                    guard !text.isEmpty else { throw NSError(domain: "JarvisCloudAI", code: 5, userInfo: [NSLocalizedDescriptionKey: "Claude returned no text. Check the selected model and response."]) }
                    self.finishRequest(conversationId, token: requestToken)
                    call.resolve(["text": text])
                    return
                }
                let base: String
                switch name {
                case "openai": base = "https://api.openai.com/v1"
                case "deepseek": base = "https://api.deepseek.com"
                default: base = "https://api.x.ai/v1"
                }
                let url = URL(string: "\(base)/chat/completions")!
                result = try await request(url, provider: name, key: key, method: "POST", body: [
                    "model": model,
                    "messages": [["role": "system", "content": system], ["role": "user", "content": images.isEmpty ? prompt as Any : ([ ["type": "text", "text": prompt] ] + images.map { ["type": "image_url", "image_url": ["url": "data:\($0["mimeType"]!);base64,\($0["dataBase64"]!)"]] }) as Any]]
                ])
                let choices = result["choices"] as? [[String: Any]] ?? []
                let message = choices.first?["message"] as? [String: Any]
                let text = message?["content"] as? String
                guard let text, !text.isEmpty else { throw NSError(domain: "JarvisCloudAI", code: 4, userInfo: [NSLocalizedDescriptionKey: "The provider returned no text content."]) }
                call.resolve(["text": text])
            } catch {
                if Task.isCancelled { call.reject("Cloud generation cancelled.", "CANCELLED") }
                else { call.reject("Cloud inference failed: \(error.localizedDescription)") }
            }
            self.finishRequest(conversationId, token: requestToken)
        }
        storeRequest(conversationId, token: requestToken, task: task)
    }

    @objc func cancel(_ call: CAPPluginCall) {
        guard let id = call.getString("conversationId") else { call.resolve(); return }
        cancelRequest(id)
        call.resolve()
    }

    @objc func generateImage(_ call: CAPPluginCall) {
        guard let name = provider(call), let scoped = account(call, name) else { return }
        guard name == "gemini" else { call.reject("Image generation is currently available only through Google Gemini."); return }
        guard let key = readKey(scoped) else {
            diagnosticLogger.notice("image_request_not_started stage=image_generation reason=key_unavailable")
            call.reject("Save a Google Gemini API key in Settings first.", "INVALID_API_KEY"); return
        }
        guard let conversationId = call.getString("conversationId"), !conversationId.isEmpty,
              let prompt = call.getString("prompt")?.trimmingCharacters(in: .whitespacesAndNewlines), !prompt.isEmpty else {
            call.reject("An image prompt and conversation ID are required."); return
        }
        guard let requestedModel = call.getString("model"), !requestedModel.isEmpty else {
            call.reject("A Gemini image model is required.", "MODEL_REQUIRED"); return
        }
        guard requestedModel == supportedGeminiImageModel else {
            call.reject("The requested Gemini image model is not supported by this JARVIS build.", "MODEL_UNSUPPORTED"); return
        }
        let imageInputs = call.getArray("images", JSObject.self) ?? []
        guard imageInputs.count <= 4 else { call.reject("Use at most four reference images.", "REFERENCE_LIMIT"); return }
        var inputParts: [[String: Any]] = [["type": "text", "text": prompt]]
        var totalImagePayloadBytes = 0
        for image in imageInputs {
            guard let mimeType = image["mimeType"] as? String,
                  ["image/jpeg", "image/png", "image/webp"].contains(mimeType),
                  let data = image["dataBase64"] as? String, !data.isEmpty,
                  data.utf8.count <= 14_000_000,
                  Data(base64Encoded: data) != nil else {
                call.reject("A reference image has an unsupported MIME type, invalid Base64 data, or exceeds the supported size.", "INVALID_REFERENCE_IMAGE"); return
            }
            totalImagePayloadBytes += data.utf8.count
            guard totalImagePayloadBytes <= 18_000_000 else {
                call.reject("The combined reference images exceed Gemini's supported request size.", "REFERENCE_SIZE_LIMIT"); return
            }
            inputParts.append(["type": "image", "mime_type": mimeType, "data": data])
        }
        let requestToken = UUID()
        let diagnosticId = UUID().uuidString
        let requestStartedAt = Date()
        diagnosticLogger.notice("image_request_start id=\(diagnosticId, privacy: .public) model=\(requestedModel, privacy: .public) stage=image_generation")
        prepareRequest(conversationId, token: requestToken)
        let task = Task {
            do {
                try Task.checkCancellation()
                let url = URL(string: "https://generativelanguage.googleapis.com/v1beta/interactions")!
                let body: [String: Any] = [
                    "model": requestedModel,
                    "input": inputParts,
                    "response_format": ["type": "image", "mime_type": "image/png", "aspect_ratio": "1:1", "image_size": "1K"]
                ]
                let result = try await request(url, provider: "gemini", key: key, method: "POST", body: body, stage: "image_generation")
                var generated: [String: Any]?
                if let direct = result["output_image"] as? [String: Any],
                   (direct["data"] as? String)?.isEmpty == false { generated = direct }
                if generated == nil {
                    let steps = result["steps"] as? [[String: Any]] ?? []
                    for step in steps {
                        guard step["type"] as? String == "model_output" else { continue }
                        let content = step["content"] as? [[String: Any]] ?? []
                        if let image = content.first(where: { ($0["type"] as? String) == "image" && ($0["data"] as? String)?.isEmpty == false }) {
                            generated = image
                            break
                        }
                    }
                }
                guard let image = generated,
                      let data = image["data"] as? String, !data.isEmpty,
                      let mimeType = (image["mime_type"] as? String) ?? (image["mimeType"] as? String),
                      ["image/png", "image/jpeg", "image/webp"].contains(mimeType),
                      let decoded = Data(base64Encoded: data), !decoded.isEmpty, decoded.count <= 12 * 1024 * 1024,
                      let source = CGImageSourceCreateWithData(decoded as CFData, nil), CGImageSourceGetCount(source) > 0,
                      CGImageSourceCreateThumbnailAtIndex(source, 0, [
                        kCGImageSourceCreateThumbnailFromImageAlways: true,
                        kCGImageSourceThumbnailMaxPixelSize: 1024
                      ] as CFDictionary) != nil else {
                    throw NSError(domain: "JarvisCloudAI", code: 6, userInfo: [NSLocalizedDescriptionKey: "Gemini returned no valid decodable image data. Check model access and try again."])
                }
                try Task.checkCancellation()
                self.finishRequest(conversationId, token: requestToken)
                let durationMs = Int(Date().timeIntervalSince(requestStartedAt) * 1000)
                diagnosticLogger.notice("image_request_end id=\(diagnosticId, privacy: .public) model=\(requestedModel, privacy: .public) stage=image_generation http_status=200 duration_ms=\(durationMs, privacy: .public) result=success")
                call.resolve(["mimeType": mimeType, "dataBase64": data, "model": requestedModel, "text": result["output_text"] as? String ?? ""])
            } catch {
                if Task.isCancelled || error is CancellationError {
                    let durationMs = Int(Date().timeIntervalSince(requestStartedAt) * 1000)
                    diagnosticLogger.notice("image_request_end id=\(diagnosticId, privacy: .public) model=\(requestedModel, privacy: .public) stage=image_generation http_status=0 type=REQUEST_CANCELLED duration_ms=\(durationMs, privacy: .public) result=cancelled")
                    call.reject("[REQUEST_CANCELLED] Image generation was cancelled. No image was returned.", "REQUEST_CANCELLED")
                }
                else {
                    let failure = Self.geminiImageFailure(error, model: requestedModel)
                    let durationMs = Int(Date().timeIntervalSince(requestStartedAt) * 1000)
                    diagnosticLogger.error("image_request_end id=\(diagnosticId, privacy: .public) model=\(requestedModel, privacy: .public) stage=image_generation http_status=\(failure.httpStatus ?? 0, privacy: .public) google_status=\(failure.googleStatus ?? "none", privacy: .public) google_code=\(failure.googleCode ?? 0, privacy: .public) type=\(failure.code, privacy: .public) retry_after_s=\(failure.retryAfterSeconds ?? 0, privacy: .public) duration_ms=\(durationMs, privacy: .public) result=failure")
                    call.reject(failure.message, failure.code)
                }
            }
            self.finishRequest(conversationId, token: requestToken)
        }
        storeRequest(conversationId, token: requestToken, task: task)
    }

    private static func geminiImageFailure(_ error: Error, model: String) -> GeminiImageFailure {
        let http = error as? GeminiHTTPFailure
        let urlError = error as NSError
        let code: String
        let explanation: String
        if error is CancellationError || urlError.code == NSURLErrorCancelled {
            code = "REQUEST_CANCELLED"; explanation = "Image generation was cancelled. No image was returned."
        } else if urlError.domain == NSURLErrorDomain {
            code = "NETWORK_ERROR"; explanation = "Gemini could not be reached. Check the network and try again."
        } else if let http {
            let providerText = http.providerMessage.map { " Google: \($0)" } ?? ""
            let retryText = http.retryAfterSeconds.map { " Retry-After: \(Int(ceil($0))) s." } ?? ""
            let details = (http.details + [http.googleStatus ?? "", http.providerMessage ?? ""]).joined(separator: " ").lowercased()
            if details.contains("api_key_invalid") || details.contains("invalid api key") || details.contains("api key not valid") {
                code = "INVALID_API_KEY"; explanation = "Google rejected the saved Gemini API key. Update it in JARVIS Settings."
            } else { switch http.httpStatus {
            case 400: code = "GOOGLE_INVALID_REQUEST"; explanation = "Gemini rejected this image request. Check its prompt and reference-image format."
            case 401: code = "INVALID_API_KEY"; explanation = "Google rejected the saved Gemini API key. Update it in JARVIS Settings."
            case 403:
                if details.contains("billing") || details.contains("payment") || details.contains("billing_required") || details.contains("free tier") {
                    code = "GOOGLE_BILLING_REQUIRED"; explanation = "Google requires billing or an eligible image-generation plan for this project."
                } else {
                    code = "GOOGLE_PERMISSION_DENIED"; explanation = "Google denied image-generation access for this project or API key."
                }
            case 404: code = "GOOGLE_MODEL_UNAVAILABLE"; explanation = "Gemini image model \(model) is unavailable to this API key or project. No substitute model was used."
            case 429:
                if details.contains("quota") || details.contains("quota_exceeded") {
                    code = "GOOGLE_PROJECT_QUOTA_EXHAUSTED"; explanation = "The Google project image-generation quota is exhausted. Check the project quota and billing settings."
                } else {
                    code = "GOOGLE_RATE_LIMITED"; explanation = "Google temporarily rate limited image generation. Wait before you try again."
                }
            case 500...599: code = "UNKNOWN_PROVIDER_ERROR"; explanation = "Google’s image service returned a server error. Try again later."
            default: code = "UNKNOWN_PROVIDER_ERROR"; explanation = "Gemini image generation failed. No image was returned."
            } }
            return GeminiImageFailure(code: code, message: "[\(code)] \(explanation) (HTTP \(http.httpStatus); Google status: \(http.googleStatus ?? "unknown"); Google code: \(http.googleCode ?? 0); model: \(model); stage: \(http.stage)).\(providerText)\(retryText)", httpStatus: http.httpStatus, googleStatus: http.googleStatus, googleCode: http.googleCode, retryAfterSeconds: http.retryAfterSeconds)
        } else if urlError.domain == "JarvisCloudAI", urlError.code == 6 {
            code = "IMAGE_RESPONSE_INVALID"; explanation = "Gemini did not return a valid decodable image. No image credit was completed."
        } else {
            code = "UNKNOWN_PROVIDER_ERROR"; explanation = "Gemini image generation failed. No image was returned."
        }
        return GeminiImageFailure(code: code, message: "[\(code)] \(explanation) (model: \(model); stage: image_generation).", httpStatus: nil, googleStatus: nil, googleCode: nil, retryAfterSeconds: nil)
    }
}
