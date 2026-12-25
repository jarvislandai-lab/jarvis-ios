import Capacitor
import Foundation
import Darwin

@objc(OllamaAIPlugin)
public class OllamaAIPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "OllamaAIPlugin"
    public let jsName = "OllamaAI"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "configure", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "listModels", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "generate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise)
    ]
    private let preferenceKey = "jarvis.ollama.endpoint"
    private var requests: [String: Task<Void, Never>] = [:]

    private var endpoint: URL? {
        guard let value = UserDefaults.standard.string(forKey: preferenceKey), let url = URL(string: value) else { return nil }
        return url
    }

    @objc func configure(_ call: CAPPluginCall) {
        guard let raw = call.getString("endpoint")?.trimmingCharacters(in: .whitespacesAndNewlines),
              let parts = URLComponents(string: raw),
              let scheme = parts.scheme?.lowercased(), ["http", "https"].contains(scheme),
              let host = parts.host, !host.isEmpty, parts.user == nil, parts.password == nil,
              parts.query == nil, parts.fragment == nil else {
            call.reject("Enter a valid Ollama server URL, such as http://192.168.1.20:11434.")
            return
        }
        if scheme == "http" && !Self.isPrivateHost(host) {
            call.reject("For plain HTTP, Ollama must be on a private LAN address or a .local host. Use HTTPS for public hosts.")
            return
        }
        var normalized = parts
        normalized.path = ""
        UserDefaults.standard.set(normalized.string, forKey: preferenceKey)
        call.resolve(["endpoint": normalized.string ?? raw])
    }

    private static func isPrivateHost(_ host: String) -> Bool {
        let value = host.lowercased()
        if value == "localhost" || value.hasSuffix(".local") { return true }
        var ipv6 = in6_addr()
        let address = value.trimmingCharacters(in: CharacterSet(charactersIn: "[]"))
        if inet_pton(AF_INET6, address, &ipv6) == 1 {
            return address == "::1" || address.hasPrefix("fc") || address.hasPrefix("fd") || address.hasPrefix("fe80:")
        }
        let parts = value.split(separator: ".", omittingEmptySubsequences: false)
        let octets = parts.compactMap { UInt8($0) }
        guard parts.count == 4, octets.count == 4,
              octets.map({ String($0) }).joined(separator: ".") == value else { return false }
        return octets[0] == 10 || octets[0] == 127 || (octets[0] == 192 && octets[1] == 168) || (octets[0] == 172 && (16...31).contains(octets[1])) || (octets[0] == 169 && octets[1] == 254)
    }

    private func makeURL(_ path: String) throws -> URL {
        guard let endpoint else { throw NSError(domain: "JarvisOllama", code: 1, userInfo: [NSLocalizedDescriptionKey: "Configure an Ollama server in Settings first."]) }
        return endpoint.appendingPathComponent(path)
    }

    private func perform(_ path: String, body: [String: Any]? = nil) async throws -> [String: Any] {
        let url = try makeURL(path)
        var request = URLRequest(url: url, timeoutInterval: 120)
        request.httpMethod = body == nil ? "GET" : "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if let body { request.httpBody = try JSONSerialization.data(withJSONObject: body) }
        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw NSError(domain: "JarvisOllama", code: 2, userInfo: [NSLocalizedDescriptionKey: "Ollama returned no HTTP response."]) }
        guard (200..<300).contains(http.statusCode) else { throw NSError(domain: "JarvisOllama", code: http.statusCode, userInfo: [NSLocalizedDescriptionKey: "Ollama request failed with HTTP \(http.statusCode). Check server availability and access settings."]) }
        guard let json = try JSONSerialization.jsonObject(with: data) as? [String: Any] else { throw NSError(domain: "JarvisOllama", code: 3, userInfo: [NSLocalizedDescriptionKey: "Ollama returned invalid JSON."]) }
        return json
    }

    @objc func listModels(_ call: CAPPluginCall) {
        Task {
            do {
                let json = try await perform("api/tags")
                let models = (json["models"] as? [[String: Any]] ?? []).compactMap { item -> [String: Any]? in
                    guard let name = item["name"] as? String else { return nil }
                    return ["id": name, "name": name, "sizeBytes": item["size"] as? Int64 ?? 0]
                }
                call.resolve(["models": models])
            } catch { call.reject("Ollama connection failed: \(error.localizedDescription)") }
        }
    }

    @objc func generate(_ call: CAPPluginCall) {
        guard let id = call.getString("conversationId"), !id.isEmpty,
              let model = call.getString("model"), !model.isEmpty,
              let prompt = call.getString("prompt"), !prompt.isEmpty else { call.reject("An Ollama model and prompt are required."); return }
        requests[id]?.cancel()
        let task = Task {
            do {
                let result = try await perform("api/chat", body: [
                    "model": model,
                    "stream": false,
                    "messages": [["role": "system", "content": call.getString("system") ?? "You are JARVIS, a helpful assistant."], ["role": "user", "content": prompt]]
                ])
                guard let message = result["message"] as? [String: Any], let text = message["content"] as? String, !text.isEmpty else { throw NSError(domain: "JarvisOllama", code: 4, userInfo: [NSLocalizedDescriptionKey: "Ollama returned no message text."]) }
                call.resolve(["text": text])
            } catch {
                if Task.isCancelled { call.reject("Ollama generation cancelled.", "CANCELLED") }
                else { call.reject("Ollama inference failed: \(error.localizedDescription)") }
            }
            requests.removeValue(forKey: id)
        }
        requests[id] = task
    }

    @objc func cancel(_ call: CAPPluginCall) {
        if let id = call.getString("conversationId") { requests[id]?.cancel(); requests.removeValue(forKey: id) }
        call.resolve()
    }
}
