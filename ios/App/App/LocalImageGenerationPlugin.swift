import Capacitor
import CoreML
import CryptoKit
import Darwin
import Foundation
import StableDiffusion
import UIKit

private struct HubItem: Decodable {
    struct LFS: Decodable { let oid: String }
    let path: String
    let type: String
    let size: Int64
    let oid: String
    let lfs: LFS?
}

private struct ModelFile: Sendable {
    let source: String
    let destination: String
    let size: Int64
    let sha256: String
}

private final class ImageCancellation: @unchecked Sendable {
    private let lock = NSLock()
    private var value = false
    private var activeDownload: URLSessionDownloadTask?
    func cancel() {
        lock.lock(); value = true; let task = activeDownload; lock.unlock()
        task?.cancel()
    }
    func bind(_ task: URLSessionDownloadTask) {
        lock.lock(); activeDownload = task; let shouldCancel = value; lock.unlock()
        if shouldCancel { task.cancel() }
    }
    func unbind(_ task: URLSessionDownloadTask) {
        lock.lock(); if activeDownload === task { activeDownload = nil }; lock.unlock()
    }
    var isCancelled: Bool { lock.lock(); defer { lock.unlock() }; return value }
}

private actor OperationStartGate {
    private var isOpen = false
    private var waiter: CheckedContinuation<Void, Never>?

    func suspendUntilRegistered() async {
        guard !isOpen else { return }
        await withCheckedContinuation { continuation in
            if isOpen { continuation.resume() }
            else { waiter = continuation }
        }
    }

    func open() {
        isOpen = true
        let continuation = waiter
        waiter = nil
        continuation?.resume()
    }
}

private final class ModelDownloadProgress: NSObject, URLSessionDownloadDelegate, @unchecked Sendable {
    private let onBytes: (Int64, Int64) -> Void
    private let lock = NSLock()
    private var continuation: CheckedContinuation<(URL, URLResponse), Error>?
    private var completedFile: URL?
    private var session: URLSession?
    private var task: URLSessionDownloadTask?
    private var cancellation: ImageCancellation?
    init(onBytes: @escaping (Int64, Int64) -> Void) { self.onBytes = onBytes }
    func start(_ url: URL, continuation: CheckedContinuation<(URL, URLResponse), Error>, cancellation: ImageCancellation) {
        lock.lock(); self.continuation = continuation; lock.unlock()
        let session = URLSession(configuration: .default, delegate: self, delegateQueue: nil)
        let task = session.downloadTask(with: url)
        lock.lock(); self.session = session; self.task = task; self.cancellation = cancellation; lock.unlock()
        cancellation.bind(task)
        task.resume()
    }
    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didWriteData bytesWritten: Int64, totalBytesWritten: Int64, totalBytesExpectedToWrite: Int64) {
        onBytes(totalBytesWritten, totalBytesExpectedToWrite)
    }
    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didFinishDownloadingTo location: URL) {
        let destination = FileManager.default.temporaryDirectory.appendingPathComponent("jarvis-model-\(UUID().uuidString).download")
        do {
            try FileManager.default.moveItem(at: location, to: destination)
            lock.lock(); completedFile = destination; lock.unlock()
        } catch { finish(.failure(error), downloadTask: downloadTask) }
    }
    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        if let error { finish(.failure(error), downloadTask: task as? URLSessionDownloadTask); return }
        lock.lock(); let file = completedFile; let response = task.response; lock.unlock()
        guard let file, let response else {
            finish(.failure(NSError(domain: "JarvisLocalImage", code: 13, userInfo: [NSLocalizedDescriptionKey: "The model download ended without a file response."])), downloadTask: task as? URLSessionDownloadTask)
            return
        }
        finish(.success((file, response)), downloadTask: task as? URLSessionDownloadTask)
    }
    private func finish(_ result: Result<(URL, URLResponse), Error>, downloadTask: URLSessionDownloadTask?) {
        lock.lock()
        guard let continuation = self.continuation else {
            let cancellation = self.cancellation
            lock.unlock()
            if let downloadTask { cancellation?.unbind(downloadTask) }
            return
        }
        self.continuation = nil
        let session = self.session; self.session = nil
        let associatedTask = self.task; self.task = nil
        let cancellation = self.cancellation; self.cancellation = nil
        let temporaryFile = self.completedFile; self.completedFile = nil
        lock.unlock()

        if let downloadTask { cancellation?.unbind(downloadTask) }
        else if let associatedTask { cancellation?.unbind(associatedTask) }
        if case .failure = result, let temporaryFile { try? FileManager.default.removeItem(at: temporaryFile) }
        session?.finishTasksAndInvalidate()
        continuation.resume(with: result)
    }
}

/// Native, on-device Stable Diffusion 1.5 inference. Model weights are fetched
/// only after an explicit install request and are never included in the IPA.
@objc(LocalImageGenerationPlugin)
public final class LocalImageGenerationPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "LocalImageGenerationPlugin"
    public let jsName = "LocalImageGeneration"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "installModel", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "deleteModel", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "generate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise)
    ]

    private let repo = "apple/coreml-stable-diffusion-v1-5"
    private let revision = "c63580e549bc0ca6c27381d0640c1eb1b68b00b1"
    private let modelID = "sd15-coreml-split-einsum"
    private let components = ["TextEncoder.mlmodelc", "UnetChunk1.mlmodelc", "UnetChunk2.mlmodelc", "VAEDecoder.mlmodelc", "VAEEncoder.mlmodelc"]
    private let sha256ForRegularFiles: [String: String] = [
        "split_einsum/compiled/TextEncoder.mlmodelc/metadata.json": "02bf81097decbb29a0074994805e80f6d9dbaf08a1ce5af0c15fdafaebd6cbd2",
        "split_einsum/compiled/UnetChunk1.mlmodelc/metadata.json": "41d530a1b18159379af6cea33efba995d8425dd8670f967741359f54e90d398c",
        "split_einsum/compiled/UnetChunk2.mlmodelc/metadata.json": "e495166c203e1d826023b6843728e7dca749cbb6b889fd67c8b12bd1b1b43035",
        "split_einsum/compiled/VAEDecoder.mlmodelc/metadata.json": "ad3a7aefd4f5bb7c44314bac788c4821c690826a03a9f01070ff6224cd13cc11",
        "split_einsum/compiled/VAEEncoder.mlmodelc/metadata.json": "4dc95d9acbc31594c22408c9c56d9a443c3f27c705fb207581c844162904ec4b",
        "split_einsum/compiled/merges.txt": "f526393189112391ce6f9795d4695f704121ce452c3aad1f5335cc41337eba85",
        "split_einsum/compiled/vocab.json": "5047b556ce86ccaf6aa22b3ffccfc52d391ea4accdab9c2f2407da5b742d4363"
    ]
    private let lock = NSLock()
    private var operations: [String: Task<Void, Never>] = [:]
    private var cancellation: [String: ImageCancellation] = [:]
    private var operationTokens: [String: UUID] = [:]

    private var modelDirectory: URL {
        supportDirectory.appendingPathComponent("Models/\(modelID)", isDirectory: true)
    }
    private var supportDirectory: URL {
        (try? FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)) ?? FileManager.default.temporaryDirectory
    }

    @objc public func status(_ call: CAPPluginCall) {
        let installed = modelIsInstalled()
        let fs = try? FileManager.default.attributesOfFileSystem(forPath: NSHomeDirectory())
        let free = (fs?[.systemFreeSize] as? NSNumber)?.int64Value ?? 0
        call.resolve(["modelId": modelID, "installed": installed, "availableStorageBytes": free,
                      "downloadBytes": 2_136_308_629, "minimumIOS": "16.2",
                      "license": "CreativeML Open RAIL-M", "licenseURL": "https://huggingface.co/spaces/CompVis/stable-diffusion-license",
                      "offlineInference": installed, "imageToImage": false])
    }

    @objc public func installModel(_ call: CAPPluginCall) {
        guard call.getBool("acceptModelLicense") == true else {
            call.reject("Review and accept the Stable Diffusion model license before downloading.", "MODEL_LICENSE_REQUIRED")
            return
        }
        let token = "model-install"
        let operationToken = UUID()
        let cancelFlag = ImageCancellation()
        let startGate = OperationStartGate()
        prepareOperation(token, token: operationToken, cancellation: cancelFlag)
        let task = Task.detached(priority: .utility) { [weak self] in
            await startGate.suspendUntilRegistered()
            guard let self else { return }
            do {
                let size = try await self.installModelFiles(cancellation: cancelFlag)
                await MainActor.run { call.resolve(["installed": true, "modelId": self.modelID, "downloadedBytes": size]) }
            } catch is CancellationError {
                await MainActor.run { call.reject("Model download was cancelled. The installed model was preserved.", "CANCELLED") }
            } catch {
                await MainActor.run { call.reject("Could not install the local image model: \(error.localizedDescription)", "MODEL_INSTALL_FAILED") }
            }
            self.finish(token, token: operationToken)
        }
        registerOperation(token, token: operationToken, task: task, cancellation: cancelFlag)
        Task { await startGate.open() }
    }

    @objc public func deleteModel(_ call: CAPPluginCall) {
        do {
            if FileManager.default.fileExists(atPath: modelDirectory.path) {
                try FileManager.default.removeItem(at: modelDirectory)
            }
            call.resolve(["installed": false])
        } catch { call.reject("Could not remove the locally installed model.", "MODEL_DELETE_FAILED") }
    }

    @objc public func generate(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *),
              let conversationId = call.getString("conversationId"), !conversationId.isEmpty,
              let prompt = call.getString("prompt")?.trimmingCharacters(in: .whitespacesAndNewlines), !prompt.isEmpty else {
            call.reject("A prompt and conversation ID are required. The Core ML engine requires iOS 16.2 or later.", "INVALID_REQUEST")
            return
        }
        let mode = call.getString("mode") ?? "fast"
        guard mode == "fast" || mode == "quality" else {
            call.reject("Choose Fast or Quality generation mode.", "INVALID_GENERATION_MODE")
            return
        }
        guard modelIsInstalled() else { call.reject("Install the Stable Diffusion 1.5 model before generating images.", "MODEL_NOT_INSTALLED"); return }
        let availableMemory = os_proc_available_memory()
        guard availableMemory > 2_750_000_000 else {
            call.reject("Image generation needs more available memory. Close other apps and try again.", "INSUFFICIENT_MEMORY")
            return
        }
        let fileSystem = try? FileManager.default.attributesOfFileSystem(forPath: NSHomeDirectory())
        let freeStorage = (fileSystem?[.systemFreeSize] as? NSNumber)?.int64Value ?? 0
        guard freeStorage > 100_000_000 else { call.reject("There is not enough free storage to save the generated image.", "INSUFFICIENT_STORAGE"); return }
        let operationToken = UUID()
        let cancelFlag = ImageCancellation()
        let startGate = OperationStartGate()
        prepareOperation(conversationId, token: operationToken, cancellation: cancelFlag)
        let task = Task.detached(priority: .userInitiated) { [weak self] in
            await startGate.suspendUntilRegistered()
            guard let self else { return }
            do {
                let result = try await self.runInference(prompt: prompt, conversationId: conversationId, mode: mode, cancellation: cancelFlag)
                await MainActor.run { call.resolve(result) }
            } catch is CancellationError {
                await MainActor.run { call.reject("Image generation was cancelled. No image was saved.", "CANCELLED") }
            } catch {
                await MainActor.run { call.reject("Local image generation failed: \(error.localizedDescription)", "INFERENCE_FAILED") }
            }
            self.finish(conversationId, token: operationToken)
        }
        registerOperation(conversationId, token: operationToken, task: task, cancellation: cancelFlag)
        Task { await startGate.open() }
    }

    @objc public func cancel(_ call: CAPPluginCall) {
        let id = call.getString("conversationId") ?? "model-install"
        call.resolve(["cancelled": cancelOperation(id)])
    }

    @available(iOS 16.2, *)
    private func runInference(prompt: String, conversationId: String, mode: String, cancellation: ImageCancellation) async throws -> [String: Any] {
        guard !cancellation.isCancelled else { throw CancellationError() }
        let availableMemory = os_proc_available_memory()
        guard availableMemory > 2_750_000_000 else { throw NSError(domain: "JarvisLocalImage", code: 1, userInfo: [NSLocalizedDescriptionKey: "Available memory is below the safe Core ML threshold."]) }
        let config = MLModelConfiguration()
        config.computeUnits = .cpuAndNeuralEngine
        // SafetyChecker is a separate ~608 MB optional asset and is not part of this
        // pinned 27-file install set. Do not imply that a safety check ran.
        let pipeline = try StableDiffusionPipeline(resourcesAt: modelDirectory, controlNet: [], configuration: config, disableSafety: true, reduceMemory: true)
        defer { pipeline.unloadResources() }
        try pipeline.loadResources()
        var settings = StableDiffusionPipeline.Configuration(prompt: prompt)
        settings.imageCount = 1
        let stepCount = mode == "quality" ? 28 : 12
        settings.stepCount = stepCount
        settings.guidanceScale = 7.5
        settings.disableSafety = true
        let images = try pipeline.generateImages(configuration: settings) { progress in
            if cancellation.isCancelled { return false }
            let step = progress.step + 1
            let stepCount = progress.stepCount
            let value = min(99, Int((Double(step) / Double(max(1, stepCount))) * 100))
            DispatchQueue.main.async {
                self.notifyListeners("localImageProgress", data: ["conversationId": conversationId, "percent": value, "step": step, "steps": stepCount, "stage": "inference"])
            }
            return !cancellation.isCancelled
        }
        guard !cancellation.isCancelled else { throw CancellationError() }
        guard let image = images.first ?? nil else { throw NSError(domain: "JarvisLocalImage", code: 2, userInfo: [NSLocalizedDescriptionKey: "The model did not produce an image."]) }
        let maximumOutputDimension: CGFloat = mode == "quality" ? 512 : 384
        let outputScale = min(1, maximumOutputDimension / CGFloat(max(image.width, image.height)))
        let outputSize = CGSize(width: max(1, CGFloat(image.width) * outputScale), height: max(1, CGFloat(image.height) * outputScale))
        let outputFormat = UIGraphicsImageRendererFormat.default()
        outputFormat.scale = 1
        outputFormat.opaque = true
        let renderer = UIGraphicsImageRenderer(size: outputSize, format: outputFormat)
        let outputImage = renderer.image { _ in UIImage(cgImage: image).draw(in: CGRect(origin: .zero, size: outputSize)) }
        guard let data = outputImage.pngData(), let outputCGImage = outputImage.cgImage else { throw NSError(domain: "JarvisLocalImage", code: 3, userInfo: [NSLocalizedDescriptionKey: "Could not encode the generated image."]) }
        let id = UUID().uuidString.lowercased()
        let directory = supportDirectory.appendingPathComponent("GeneratedImages", isDirectory: true)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let destination = directory.appendingPathComponent("\(id).png")
        try data.write(to: destination, options: .atomic)
        let saved = try Data(contentsOf: destination, options: .mappedIfSafe)
        guard saved.count == data.count, saved.starts(with: Data([0x89, 0x50, 0x4e, 0x47])) else {
            try? FileManager.default.removeItem(at: destination)
            throw NSError(domain: "JarvisLocalImage", code: 4, userInfo: [NSLocalizedDescriptionKey: "The saved image failed output verification."])
        }
        await MainActor.run { self.notifyListeners("localImageProgress", data: ["conversationId": conversationId, "percent": 100, "step": stepCount, "steps": stepCount, "stage": "saved"]) }
        return ["imageId": id, "mimeType": "image/png", "dataBase64": data.base64EncodedString(), "model": modelID, "filePath": destination.path, "createdAt": ISO8601DateFormatter().string(from: Date()), "width": outputCGImage.width, "height": outputCGImage.height]
    }

    private func modelIsInstalled() -> Bool {
        let marker = modelDirectory.appendingPathComponent(".jarvis-verified")
        guard let markerData = try? Data(contentsOf: marker), String(data: markerData, encoding: .utf8) == revision else { return false }
        return components.allSatisfy { FileManager.default.fileExists(atPath: modelDirectory.appendingPathComponent($0).path) }
            && FileManager.default.fileExists(atPath: modelDirectory.appendingPathComponent("vocab.json").path)
            && FileManager.default.fileExists(atPath: modelDirectory.appendingPathComponent("merges.txt").path)
    }

    private func installModelFiles(cancellation: ImageCancellation) async throws -> Int64 {
        let componentItems = try await fetchManifest()
        let total = componentItems.reduce(Int64(0)) { $0 + $1.size }
        let fs = try FileManager.default.attributesOfFileSystem(forPath: NSHomeDirectory())
        let free = (fs[.systemFreeSize] as? NSNumber)?.int64Value ?? 0
        guard free > total + 500_000_000 else { throw NSError(domain: "JarvisLocalImage", code: 5, userInfo: [NSLocalizedDescriptionKey: "Not enough free storage. The model requires about \(ByteCountFormatter.string(fromByteCount: total, countStyle: .file)) plus temporary download space."]) }
        let staging = supportDirectory.appendingPathComponent("Models/.\(modelID)-installing-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: staging, withIntermediateDirectories: true)
        var completed: Int64 = 0
        do {
            for item in componentItems {
                try checkInstallCancellation(cancellation)
                let target = staging.appendingPathComponent(item.destination).standardizedFileURL
                guard target.path.hasPrefix(staging.standardizedFileURL.path + "/") else { throw NSError(domain: "JarvisLocalImage", code: 6, userInfo: [NSLocalizedDescriptionKey: "The model manifest contained an invalid path."]) }
                try FileManager.default.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
                var parts = URLComponents(string: "https://huggingface.co/\(repo)/resolve/\(revision)/\(item.source)")!
                parts.queryItems = [URLQueryItem(name: "download", value: "true")]
                let completedBeforeFile = completed
                let progressDelegate = ModelDownloadProgress { written, _ in
                    let current = completedBeforeFile + written
                    DispatchQueue.main.async { self.notifyListeners("localImageProgress", data: ["percent": Int(Double(current) / Double(max(1, total)) * 100), "completedBytes": current, "totalBytes": total, "stage": "download"]) }
                }
                let (download, response) = try await withTaskCancellationHandler {
                    try await withCheckedThrowingContinuation { continuation in
                        progressDelegate.start(parts.url!, continuation: continuation, cancellation: cancellation)
                    }
                } onCancel: {
                    cancellation.cancel()
                }
                defer { try? FileManager.default.removeItem(at: download) }
                try checkInstallCancellation(cancellation)
                guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw NSError(domain: "JarvisLocalImage", code: 7, userInfo: [NSLocalizedDescriptionKey: "The model repository returned an unsuccessful file response."]) }
                try verify(download, item: item)
                try FileManager.default.moveItem(at: download, to: target)
                let completedAfterFile = completed + item.size
                completed = completedAfterFile
                DispatchQueue.main.async { self.notifyListeners("localImageProgress", data: ["percent": Int(Double(completedAfterFile) / Double(max(1, total)) * 100), "completedBytes": completedAfterFile, "totalBytes": total, "stage": "download"]) }
            }
            try checkInstallCancellation(cancellation)
            try validateAndLoadModel(at: staging)
            try checkInstallCancellation(cancellation)
            let marker = staging.appendingPathComponent(".jarvis-verified")
            try Data(revision.utf8).write(to: marker, options: .atomic)
            try FileManager.default.createDirectory(at: modelDirectory.deletingLastPathComponent(), withIntermediateDirectories: true)
            let previous = supportDirectory.appendingPathComponent("Models/.\(modelID)-previous-\(UUID().uuidString)")
            if FileManager.default.fileExists(atPath: modelDirectory.path) { try FileManager.default.moveItem(at: modelDirectory, to: previous) }
            do { try FileManager.default.moveItem(at: staging, to: modelDirectory); try? FileManager.default.removeItem(at: previous) }
            catch { if FileManager.default.fileExists(atPath: previous.path) { try? FileManager.default.moveItem(at: previous, to: modelDirectory) }; throw error }
            return completed
        } catch {
            try? FileManager.default.removeItem(at: staging)
            if cancellation.isCancelled || error is CancellationError { throw CancellationError() }
            throw error
        }
    }

    private func checkInstallCancellation(_ cancellation: ImageCancellation) throws {
        try Task.checkCancellation()
        if cancellation.isCancelled { throw CancellationError() }
    }

    @available(iOS 16.2, *)
    private func validateAndLoadModel(at directory: URL) throws {
        guard os_proc_available_memory() > 2_750_000_000 else {
            throw NSError(domain: "JarvisLocalImage", code: 12, userInfo: [NSLocalizedDescriptionKey: "The model was downloaded and verified, but the iPhone needs more free memory to initialize it. Close other apps and retry model setup."])
        }
        let configuration = MLModelConfiguration()
        configuration.computeUnits = .cpuAndNeuralEngine
        let pipeline = try StableDiffusionPipeline(resourcesAt: directory, controlNet: [], configuration: configuration, disableSafety: true, reduceMemory: true)
        defer { pipeline.unloadResources() }
        try pipeline.loadResources()
    }

    private func fetchManifest() async throws -> [ModelFile] {
        var all: [HubItem] = []
        let prefixes = components.map { "split_einsum/compiled/\($0)" } + ["split_einsum/compiled"]
        for prefix in prefixes {
            var c = URLComponents(string: "https://huggingface.co/api/models/\(repo)/tree/\(revision)/\(prefix)")!
            c.queryItems = [URLQueryItem(name: "recursive", value: "true"), URLQueryItem(name: "expand", value: "true"), URLQueryItem(name: "limit", value: "100")]
            let (data, response) = try await URLSession.shared.data(from: c.url!)
            guard (response as? HTTPURLResponse)?.statusCode == 200 else { continue }
            all += (try? JSONDecoder().decode([HubItem].self, from: data)) ?? []
        }
        let unique = Dictionary(all.filter { item in
            item.type == "file" && (components.contains(where: { item.path.hasPrefix("split_einsum/compiled/\($0)/") }) || item.path == "split_einsum/compiled/vocab.json" || item.path == "split_einsum/compiled/merges.txt")
        }.map { ($0.path, $0) }, uniquingKeysWith: { first, _ in first })
        let expectedComponentsPresent = components.allSatisfy { component in
            unique.values.filter { $0.path.hasPrefix("split_einsum/compiled/\(component)/") }.count == 5
        }
        guard unique.count == 27, expectedComponentsPresent,
              unique["split_einsum/compiled/vocab.json"] != nil,
              unique["split_einsum/compiled/merges.txt"] != nil else {
            throw NSError(domain: "JarvisLocalImage", code: 8, userInfo: [NSLocalizedDescriptionKey: "The pinned model manifest is incomplete or has unexpected files (expected five files for each of five model components plus vocab.json and merges.txt; received \(unique.count))."])
        }
        let files = unique.values.sorted { $0.path < $1.path }.map { item in
            let relative = item.path.replacingOccurrences(of: "split_einsum/compiled/", with: "")
            let digest = (item.lfs?.oid ?? self.sha256ForRegularFiles[item.path] ?? "").lowercased()
            return ModelFile(source: item.path, destination: relative, size: item.size, sha256: digest)
        }
        guard files.allSatisfy({ $0.size > 0 && $0.sha256.range(of: "^[0-9a-f]{64}$", options: .regularExpression) != nil }) else {
            throw NSError(domain: "JarvisLocalImage", code: 10, userInfo: [NSLocalizedDescriptionKey: "The pinned model manifest contains a missing or invalid SHA-256 or file size. Installation stopped before any model file was accepted."])
        }
        return files
    }

    private func verify(_ url: URL, item: ModelFile) throws {
        let attributes = try FileManager.default.attributesOfItem(atPath: url.path)
        guard (attributes[.size] as? NSNumber)?.int64Value == item.size else { throw NSError(domain: "JarvisLocalImage", code: 9, userInfo: [NSLocalizedDescriptionKey: "A downloaded model file had an unexpected size."]) }
        guard item.sha256.count == 64 else { throw NSError(domain: "JarvisLocalImage", code: 10, userInfo: [NSLocalizedDescriptionKey: "The pinned model manifest has no SHA-256 for a required file."]) }
        let handle = try FileHandle(forReadingFrom: url)
        defer { try? handle.close() }
        var hasher = SHA256()
        while true {
            let chunk = try handle.read(upToCount: 1_048_576) ?? Data()
            if chunk.isEmpty { break }
            hasher.update(data: chunk)
        }
        let actual = hasher.finalize().map { String(format: "%02x", $0) }.joined()
        guard actual == item.sha256 else { throw NSError(domain: "JarvisLocalImage", code: 11, userInfo: [NSLocalizedDescriptionKey: "A model file failed SHA-256 verification."]) }
    }

    private func prepareOperation(_ id: String, token: UUID, cancellation cancelFlag: ImageCancellation) {
        lock.lock()
        let previousTask = operations[id]
        let previousCancellation = cancellation[id]
        operations[id] = nil
        cancellation[id] = cancelFlag
        operationTokens[id] = token
        lock.unlock()
        previousCancellation?.cancel()
        previousTask?.cancel()
    }

    private func registerOperation(_ id: String, token: UUID, task: Task<Void, Never>, cancellation cancelFlag: ImageCancellation) {
        lock.lock()
        let isCurrent = operationTokens[id] == token
        if isCurrent { operations[id] = task }
        lock.unlock()
        if !isCurrent { cancelFlag.cancel(); task.cancel() }
    }

    private func cancelOperation(_ id: String) -> Bool {
        lock.lock(); let task = operations[id]; let cancelFlag = cancellation[id]; lock.unlock()
        cancelFlag?.cancel()
        task?.cancel()
        return task != nil || cancelFlag != nil
    }

    private func finish(_ id: String, token: UUID) {
        lock.lock()
        guard operationTokens[id] == token else { lock.unlock(); return }
        operations[id] = nil
        cancellation[id] = nil
        operationTokens[id] = nil
        lock.unlock()
    }
}
