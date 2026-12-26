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

private struct ModelFile: Sendable, Codable, Equatable {
    let source: String
    let destination: String
    let size: Int64
    let sha256: String
}

private struct PersistedModelInstall: Codable {
    let revision: String
    let files: [ModelFile]
    let stagingPath: String
    var completedFiles: Set<String>
    var activeFile: String?
    var currentBytes: Int64
    var retryCounts: [String: Int]
    var status: String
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

final class BackgroundModelDownloads: NSObject, URLSessionDownloadDelegate, @unchecked Sendable {
    static let sessionIdentifier = "com.jarvisdots.mobile.local-image-model-download"
    static let shared = BackgroundModelDownloads()

    private let lock = NSLock()
    private var session: URLSession?
    private var state: PersistedModelInstall?
    private var waiters: [String: CheckedContinuation<URL, Error>] = [:]
    private var progressHandlers: [String: (Int64, Int64, String) -> Void] = [:]
    private var cancellations: [String: ImageCancellation] = [:]
    private var startingFiles: Set<String> = []
    private var backgroundCompletionHandler: (() -> Void)?

    private var stateURL: URL {
        let support = (try? FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)) ?? FileManager.default.temporaryDirectory
        return support.appendingPathComponent("Models/.sd15-install-state.json")
    }

    func restore(completionHandler: (() -> Void)? = nil) {
        lock.lock()
        if let completionHandler { backgroundCompletionHandler = completionHandler }
        let session = ensureSessionLocked()
        lock.unlock()
        session.getAllTasks { tasks in self.reconcile(tasks) }
    }

    fileprivate func prepare(revision: String, files: [ModelFile]) throws -> URL {
        try withLock {
            loadStateLocked()
            if let existing = state, existing.revision == revision, existing.files == files,
               FileManager.default.fileExists(atPath: existing.stagingPath) {
                return URL(fileURLWithPath: existing.stagingPath, isDirectory: true)
            }
            if let old = state { try? FileManager.default.removeItem(atPath: old.stagingPath) }
            let support = stateURL.deletingLastPathComponent()
            try FileManager.default.createDirectory(at: support, withIntermediateDirectories: true)
            let staging = support.appendingPathComponent(".sd15-installing-\(UUID().uuidString)", isDirectory: true)
            try FileManager.default.createDirectory(at: staging, withIntermediateDirectories: true)
            state = PersistedModelInstall(revision: revision, files: files, stagingPath: staging.path, completedFiles: [], activeFile: nil, currentBytes: 0, retryCounts: [:], status: "downloading")
            try persistStateLocked()
            return staging
        }
    }

    fileprivate func completedFile(for item: ModelFile) -> URL? {
        withLock {
            loadStateLocked()
            guard let state, state.completedFiles.contains(item.source) else { return nil }
            let target = URL(fileURLWithPath: state.stagingPath, isDirectory: true).appendingPathComponent(item.destination).standardizedFileURL
            return FileManager.default.fileExists(atPath: target.path) ? target : nil
        }
    }

    fileprivate func invalidateCompletedFile(_ item: ModelFile) {
        let target = withLock { () -> URL? in
            guard var state else { return nil }
            state.completedFiles.remove(item.source)
            state.status = "interrupted"
            self.state = state
            try? persistStateLocked()
            return URL(fileURLWithPath: state.stagingPath, isDirectory: true).appendingPathComponent(item.destination)
        }
        if let target { try? FileManager.default.removeItem(at: target) }
    }

    fileprivate func remainingBytes() -> Int64 {
        withLock {
            loadStateLocked()
            guard let state else { return 0 }
            return state.files.filter { !state.completedFiles.contains($0.source) }.reduce(Int64(0)) { $0 + $1.size }
        }
    }

    fileprivate func snapshot() -> (status: String, downloaded: Int64, total: Int64, backgroundCapable: Bool) {
        withLock {
            loadStateLocked()
            guard let state else { return ("idle", 0, 0, true) }
            let total = state.files.reduce(Int64(0)) { $0 + $1.size }
            let complete = state.files.filter { state.completedFiles.contains($0.source) }.reduce(Int64(0)) { $0 + $1.size }
            return (state.status, min(total, complete + state.currentBytes), total, true)
        }
    }

    fileprivate func download(_ item: ModelFile, revision: String, cancellation: ImageCancellation, onProgress: @escaping (Int64, Int64, String) -> Void) async throws -> URL {
        try await withCheckedThrowingContinuation { continuation in
            let decision = withLock { () -> (cached: URL?, shouldStart: Bool, duplicate: Bool) in
                loadStateLocked()
                guard var state, state.revision == revision, state.files.contains(item) else { return (nil, false, false) }
                if state.completedFiles.contains(item.source) {
                    let target = URL(fileURLWithPath: state.stagingPath, isDirectory: true).appendingPathComponent(item.destination).standardizedFileURL
                    if FileManager.default.fileExists(atPath: target.path) { return (target, false, false) }
                    state.completedFiles.remove(item.source)
                }
                if waiters[item.source] != nil { return (nil, false, true) }
                waiters[item.source] = continuation
                progressHandlers[item.source] = onProgress
                cancellations[item.source] = cancellation
                state.activeFile = item.source
                state.status = "downloading"
                self.state = state
                try? persistStateLocked()
                return (nil, true, false)
            }
            if let cached = decision.cached { continuation.resume(returning: cached); return }
            if decision.duplicate || !decision.shouldStart {
                continuation.resume(throwing: NSError(domain: "JarvisLocalImage", code: 14, userInfo: [NSLocalizedDescriptionKey: decision.duplicate ? "This model file is already being downloaded." : "The saved model manifest is unavailable."]))
                return
            }
            startOrJoinTask(for: item, revision: revision, cancellation: cancellation)
        }
    }

    fileprivate func clearInstalledState() {
        withLock {
            state = nil
            try? FileManager.default.removeItem(at: stateURL)
        }
    }

    fileprivate func discardCancelledInstall() -> Bool {
        let discarded = withLock { () -> (URLSession, String?, Bool) in
            loadStateLocked()
            let staging = state?.stagingPath
            let hadState = state != nil
            state = nil
            try? FileManager.default.removeItem(at: stateURL)
            return (ensureSessionLocked(), staging, hadState)
        }
        if let staging = discarded.1 { try? FileManager.default.removeItem(atPath: staging) }
        discarded.0.getAllTasks { tasks in
            tasks.filter { $0.taskDescription?.hasPrefix("jarvis-model|") == true }.forEach { $0.cancel() }
        }
        return discarded.2
    }

    private func ensureSessionLocked() -> URLSession {
        if let session { return session }
        let configuration = URLSessionConfiguration.background(withIdentifier: Self.sessionIdentifier)
        configuration.sessionSendsLaunchEvents = true
        configuration.isDiscretionary = false
        configuration.waitsForConnectivity = true
        let delegateQueue = OperationQueue()
        delegateQueue.name = "com.jarvisdots.mobile.local-image-model-delegate"
        delegateQueue.maxConcurrentOperationCount = 1
        let created = URLSession(configuration: configuration, delegate: self, delegateQueue: delegateQueue)
        session = created
        return created
    }

    private func startOrJoinTask(for item: ModelFile, revision: String, cancellation: ImageCancellation) {
        let session = withLock { () -> URLSession? in
            guard !startingFiles.contains(item.source) else { return nil }
            startingFiles.insert(item.source)
            return ensureSessionLocked()
        }
        guard let session else { return }
        session.getAllTasks { tasks in
            let key = self.taskKey(item, revision: revision)
            if let task = tasks.first(where: { $0.taskDescription == key }) as? URLSessionDownloadTask {
                self.withLock { self.startingFiles.remove(item.source); self.cancellations[item.source] = cancellation }
                cancellation.bind(task)
                if task.state == .suspended { task.resume() }
            } else {
                self.createAndStartTask(for: item, revision: revision, cancellation: cancellation)
            }
        }
    }

    private func createAndStartTask(for item: ModelFile, revision: String, cancellation: ImageCancellation?) {
        guard let url = downloadURL(for: item, revision: revision) else {
            withLock { startingFiles.remove(item.source) }
            complete(item.source, with: .failure(NSError(domain: "JarvisLocalImage", code: 15, userInfo: [NSLocalizedDescriptionKey: "Could not create a fresh model download URL."])))
            return
        }
        let session = withLock { ensureSessionLocked() }
        let task = session.downloadTask(with: url)
        task.taskDescription = taskKey(item, revision: revision)
        withLock {
            startingFiles.remove(item.source)
            cancellations[item.source] = cancellation
            if var state { state.activeFile = item.source; state.status = "downloading"; state.currentBytes = 0; self.state = state; try? persistStateLocked() }
        }
        cancellation?.bind(task)
        task.resume()
    }

    private func downloadURL(for item: ModelFile, revision: String) -> URL? {
        // Keep URLs for a pre-upgrade SD 1.5 background session valid while
        // the persisted old task state is being reconciled.
        let repository = revision == "c63580e549bc0ca6c27381d0640c1eb1b68b00b1"
            ? "apple/coreml-stable-diffusion-v1-5"
            : "LocalMuseAI/coreml-dreamshaper-xl-lightning-6bit-v2"
        var parts = URLComponents(string: "https://huggingface.co/\(repository)/resolve/\(revision)/\(item.source)")
        parts?.queryItems = [URLQueryItem(name: "download", value: "true")]
        return parts?.url
    }

    private func taskKey(_ item: ModelFile, revision: String) -> String { "jarvis-model|\(revision)|\(item.source)" }

    private func item(for key: String, state: PersistedModelInstall) -> ModelFile? {
        guard key.hasPrefix("jarvis-model|\(state.revision)|") else { return nil }
        let source = String(key.dropFirst("jarvis-model|\(state.revision)|".count))
        return state.files.first { $0.source == source }
    }

    private func reconcile(_ tasks: [URLSessionTask]) {
        let resumeRevision = withLock { () -> String? in
            loadStateLocked()
            guard var state else { return nil }
            let taskExists = tasks.contains { $0.taskDescription == "jarvis-model|\(state.revision)|\(state.activeFile ?? "")" }
            if state.activeFile != nil && !taskExists {
                state.activeFile = nil
                state.currentBytes = 0
                state.status = "interrupted"
                self.state = state
                try? persistStateLocked()
            }
            return state.activeFile == nil && state.completedFiles.count < state.files.count ? state.revision : nil
        }
        if let resumeRevision { scheduleNextPendingDownload(revision: resumeRevision) }
    }

    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didWriteData bytesWritten: Int64, totalBytesWritten: Int64, totalBytesExpectedToWrite: Int64) {
        guard let key = downloadTask.taskDescription else { return }
        let update = withLock { () -> (Int64, Int64, ((Int64, Int64, String) -> Void)?)? in
            loadStateLocked()
            guard var state, let item = item(for: key, state: state) else { return nil }
            state.currentBytes = max(0, totalBytesWritten)
            state.status = "downloading"
            self.state = state
            try? persistStateLocked()
            let completed = state.files.filter { state.completedFiles.contains($0.source) }.reduce(Int64(0)) { $0 + $1.size }
            return (min(state.files.reduce(Int64(0)) { $0 + $1.size }, completed + state.currentBytes), state.files.reduce(Int64(0)) { $0 + $1.size }, progressHandlers[item.source])
        }
        if let update { update.2?(update.0, update.1, "download") }
    }

    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didFinishDownloadingTo location: URL) {
        guard let key = downloadTask.taskDescription else { try? FileManager.default.removeItem(at: location); return }
        let context = withLock { () -> (PersistedModelInstall, ModelFile)? in
            loadStateLocked()
            guard let state, let item = item(for: key, state: state) else { return nil }
            return (state, item)
        }
        guard let (state, item) = context else { try? FileManager.default.removeItem(at: location); return }
        let statusCode = (downloadTask.response as? HTTPURLResponse)?.statusCode ?? 0
        if [403, 404, 410].contains(statusCode), retryExpired(item, state: state) { try? FileManager.default.removeItem(at: location); return }
        guard statusCode == 200 else {
            try? FileManager.default.removeItem(at: location)
            markInterrupted(item.source)
            complete(item.source, with: .failure(NSError(domain: "JarvisLocalImage", code: 7, userInfo: [NSLocalizedDescriptionKey: "The model repository returned HTTP \(statusCode)."])))
            return
        }
        do {
            try verifyDownloadedFile(location, item: item)
            let staging = URL(fileURLWithPath: state.stagingPath, isDirectory: true).standardizedFileURL
            let destination = staging.appendingPathComponent(item.destination).standardizedFileURL
            guard destination.path.hasPrefix(staging.path + "/") else { throw NSError(domain: "JarvisLocalImage", code: 6, userInfo: [NSLocalizedDescriptionKey: "The model manifest contained an invalid path."]) }
            try FileManager.default.createDirectory(at: destination.deletingLastPathComponent(), withIntermediateDirectories: true)
            try? FileManager.default.removeItem(at: destination)
            try FileManager.default.moveItem(at: location, to: destination)
            let totals = withLock { () -> (Int64, Int64) in
                guard var next = self.state else { return (0, 0) }
                next.completedFiles.insert(item.source)
                next.activeFile = nil
                next.currentBytes = 0
                next.status = "downloading"
                self.state = next
                try? persistStateLocked()
                return (next.files.filter { next.completedFiles.contains($0.source) }.reduce(Int64(0)) { $0 + $1.size }, next.files.reduce(Int64(0)) { $0 + $1.size })
            }
            let cancellation = withLock { cancellations[item.source] }
            cancellation?.unbind(downloadTask)
            scheduleNextPendingDownload(revision: state.revision)
            complete(item.source, with: .success(destination))
        } catch {
            try? FileManager.default.removeItem(at: location)
            markInterrupted(item.source)
            complete(item.source, with: .failure(error))
        }
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        guard let error, let key = task.taskDescription else { return }
        let source = withLock { () -> String? in
            loadStateLocked()
            guard let state, let item = item(for: key, state: state), !state.completedFiles.contains(item.source) else { return nil }
            return item.source
        }
        guard let source else { return }
        markInterrupted(source)
        if let downloadTask = task as? URLSessionDownloadTask {
            let cancellation = withLock { cancellations[source] }
            cancellation?.unbind(downloadTask)
        }
        complete(source, with: .failure(error))
    }

    func urlSessionDidFinishEvents(forBackgroundURLSession session: URLSession) {
        let handler = withLock { () -> (() -> Void)? in
            let handler = backgroundCompletionHandler
            backgroundCompletionHandler = nil
            return handler
        }
        if let handler { DispatchQueue.main.async { handler() } }
    }

    private func retryExpired(_ item: ModelFile, state oldState: PersistedModelInstall) -> Bool {
        let retry = withLock { () -> (Bool, ImageCancellation?) in
            guard var state, state.revision == oldState.revision else { return (false, nil) }
            let count = state.retryCounts[item.source, default: 0]
            guard count < 2 else { return (false, nil) }
            state.retryCounts[item.source] = count + 1
            state.currentBytes = 0
            state.activeFile = item.source
            self.state = state
            try? persistStateLocked()
            return (true, cancellations[item.source])
        }
        if retry.0 { createAndStartTask(for: item, revision: oldState.revision, cancellation: retry.1) }
        return retry.0
    }

    private func scheduleNextPendingDownload(revision: String) {
        let next = withLock { () -> ModelFile? in
            guard var state, state.revision == revision, state.activeFile == nil else { return nil }
            guard let item = state.files.first(where: { !state.completedFiles.contains($0.source) }) else {
                if state.status != "ready_to_install" {
                    JarvisNotificationsPlugin.notifyModelDownload()
                }
                state.status = "ready_to_install"
                self.state = state
                try? persistStateLocked()
                return nil
            }
            state.activeFile = item.source
            state.currentBytes = 0
            state.status = "downloading"
            self.state = state
            try? persistStateLocked()
            return item
        }
        if let next { createAndStartTask(for: next, revision: revision, cancellation: nil) }
    }

    private func verifyDownloadedFile(_ url: URL, item: ModelFile) throws {
        let attributes = try FileManager.default.attributesOfItem(atPath: url.path)
        guard (attributes[.size] as? NSNumber)?.int64Value == item.size, item.sha256.count == 64,
              item.sha256.range(of: "^[0-9a-f]{64}$", options: .regularExpression) != nil else {
            throw NSError(domain: "JarvisLocalImage", code: 9, userInfo: [NSLocalizedDescriptionKey: "A downloaded model file had an invalid expected size or SHA-256."])
        }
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

    private func markInterrupted(_ source: String) {
        withLock {
            guard var state else { return }
            state.activeFile = nil
            state.currentBytes = 0
            state.status = "interrupted"
            self.state = state
            try? persistStateLocked()
        }
    }

    private func complete(_ source: String, with result: Result<URL, Error>) {
        let values = withLock { () -> (CheckedContinuation<URL, Error>?, ((Int64, Int64, String) -> Void)?, Int64, Int64) in
            let continuation = waiters.removeValue(forKey: source)
            let callback = progressHandlers.removeValue(forKey: source)
            cancellations[source] = nil
            loadStateLocked()
            let total = state?.files.reduce(Int64(0)) { $0 + $1.size } ?? 0
            let downloaded = state?.files.filter { state?.completedFiles.contains($0.source) == true }.reduce(Int64(0)) { $0 + $1.size } ?? 0
            return (continuation, callback, downloaded, total)
        }
        if case .success = result { values.1?(values.2, values.3, "download") }
        values.0?.resume(with: result)
    }

    private func loadStateLocked() {
        guard state == nil, let data = try? Data(contentsOf: stateURL), let decoded = try? JSONDecoder().decode(PersistedModelInstall.self, from: data) else { return }
        state = decoded
    }

    private func persistStateLocked() throws {
        guard let state else { try? FileManager.default.removeItem(at: stateURL); return }
        try FileManager.default.createDirectory(at: stateURL.deletingLastPathComponent(), withIntermediateDirectories: true)
        try JSONEncoder().encode(state).write(to: stateURL, options: .atomic)
    }

    private func withLock<T>(_ body: () throws -> T) rethrows -> T {
        lock.lock(); defer { lock.unlock() }
        return try body()
    }
}

/// Native, on-device SDXL-Lightning inference. Model weights are fetched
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

    private let repo = "LocalMuseAI/coreml-dreamshaper-xl-lightning-6bit-v2"
    private let revision = "f455dd090821ee8419a502343c5644f822f104d0"
    private let modelID = "dreamshaper-xl-lightning-6bit"
    private let legacyModelID = "sd15-coreml-split-einsum"
    private let legacyRevision = "c63580e549bc0ca6c27381d0640c1eb1b68b00b1"
    private let components = ["TextEncoder.mlmodelc", "TextEncoder2.mlmodelc", "UnetChunk1.mlmodelc", "UnetChunk2.mlmodelc", "VAEDecoder.mlmodelc", "VAEEncoder.mlmodelc"]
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
        let download = BackgroundModelDownloads.shared.snapshot()
        call.resolve(["modelId": modelID, "installed": installed, "availableStorageBytes": free,
                      "downloadBytes": 3_280_000_000, "minimumIOS": "17.0",
                      "license": "CreativeML Open RAIL++-M", "licenseURL": "https://huggingface.co/LocalMuseAI/coreml-dreamshaper-xl-lightning-6bit-v2/blob/f455dd090821ee8419a502343c5644f822f104d0/LICENSE.md",
                      "offlineInference": installed, "imageToImage": false,
                      "downloadStatus": download.status, "downloadedBytes": download.downloaded, "totalBytes": download.total,
                      "downloadPercent": download.total > 0 ? Int(Double(download.downloaded) / Double(download.total) * 100) : 0,
                      "backgroundSessionEnabled": download.backgroundCapable])
    }

    @objc public func installModel(_ call: CAPPluginCall) {
        guard #available(iOS 17.0, *) else {
            call.reject("DreamShaper XL Lightning requires iOS 17 or later.", "UNSUPPORTED_IOS_VERSION")
            return
        }
        guard call.getBool("acceptModelLicense") == true else {
            call.reject("Review and accept the Stable Diffusion model license before downloading.", "MODEL_LICENSE_REQUIRED")
            return
        }
        guard ProcessInfo.processInfo.physicalMemory >= 8_000_000_000 else {
            call.reject("SDXL-Lightning requires an iPhone with at least 8 GB of memory. This device is not supported by the local model.", "UNSUPPORTED_DEVICE_MEMORY")
            return
        }
        let token = "model-install"
        guard !operationIsActive(token) else {
            call.reject("A Stable Diffusion download is already running.", "MODEL_INSTALL_IN_PROGRESS")
            return
        }
        let operationToken = UUID()
        guard !modelBusy() else {
            call.reject("Wait for the current Core ML operation to finish before trying again.", "MODEL_BUSY")
            return
        }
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
                _ = BackgroundModelDownloads.shared.discardCancelledInstall()
                await MainActor.run { call.reject("Model download was cancelled. The installed model was preserved.", "CANCELLED") }
            } catch {
                await MainActor.run { call.reject("Could not install the local image model: \(error.localizedDescription)", "MODEL_INSTALL_FAILED") }
            }
            self.finish(token, token: operationToken)
        }
        registerOperation(token, token: operationToken, task: task, cancellation: cancelFlag)
        Task { await startGate.open() }
    }

    // Capacitor dispatches the plugin entry points serially. Keep the guard
    // active through cancellation until the detached task unloads Core ML.
    private func modelBusy() -> Bool {
        lock.lock(); defer { lock.unlock() }
        return !operationTokens.isEmpty
    }

    @objc public func deleteModel(_ call: CAPPluginCall) {
        guard !modelBusy() else {
            call.reject("Wait for the current Core ML operation to finish before trying again.", "MODEL_BUSY")
            return
        }
        do {
            if FileManager.default.fileExists(atPath: modelDirectory.path) {
                try FileManager.default.removeItem(at: modelDirectory)
            }
            call.resolve(["installed": false])
        } catch { call.reject("Could not remove the locally installed model.", "MODEL_DELETE_FAILED") }
    }

    @objc public func generate(_ call: CAPPluginCall) {
        guard #available(iOS 17.0, *) else {
            call.reject("DreamShaper XL Lightning requires iOS 17 or later.", "UNSUPPORTED_IOS_VERSION")
            return
        }
        guard !modelBusy() else {
            call.reject("Wait for the current Core ML operation to finish before trying again.", "MODEL_BUSY")
            return
        }
        guard let conversationId = call.getString("conversationId"), !conversationId.isEmpty,
              let prompt = call.getString("prompt")?.trimmingCharacters(in: .whitespacesAndNewlines), !prompt.isEmpty else {
            call.reject("A prompt and conversation ID are required.", "INVALID_REQUEST")
            return
        }
        let mode = call.getString("mode") ?? "balanced"
        guard ["fast", "balanced", "quality"].contains(mode) else {
            call.reject("Choose Fast, Balanced or High Quality.", "INVALID_GENERATION_MODE")
            return
        }
        let seed: UInt32
        if let requested = call.getDouble("seed") {
            guard let valid = UInt32(exactly: requested) else {
                call.reject("Seed must be an unsigned 32-bit integer.", "INVALID_SEED")
                return
            }
            seed = valid
        } else {
            seed = UInt32.random(in: .min ... .max)
        }
        let temporary = call.getBool("temporary") ?? false
        let negative = call.getString("negativePrompt") ?? ""
        guard modelIsInstalled() else { call.reject("Install the SDXL-Lightning model in JARVIS Settings before generating images.", "MODEL_NOT_INSTALLED"); return }
        guard ProcessInfo.processInfo.physicalMemory >= 8_000_000_000 else {
            call.reject("SDXL-Lightning requires an iPhone with at least 8 GB of memory. This device is not supported by the installed local model.", "UNSUPPORTED_DEVICE_MEMORY")
            return
        }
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
                let result = try await self.runInference(prompt: prompt, conversationId: conversationId, mode: mode, seed: seed, negative: negative, temporary: temporary, cancellation: cancelFlag)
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
        var cancelled = cancelOperation(id)
        if id == "model-install", !cancelled { cancelled = BackgroundModelDownloads.shared.discardCancelledInstall() }
        call.resolve(["cancelled": cancelled])
    }

    @available(iOS 17.0, *)
    private func runInference(prompt: String, conversationId: String, mode: String, seed: UInt32, negative: String, temporary: Bool, cancellation: ImageCancellation) async throws -> [String: Any] {
        guard !cancellation.isCancelled else { throw CancellationError() }
        let availableMemory = os_proc_available_memory()
        guard availableMemory > 2_750_000_000 else { throw NSError(domain: "JarvisLocalImage", code: 1, userInfo: [NSLocalizedDescriptionKey: "Available memory is below the safe Core ML threshold."]) }
        let startedAt = ProcessInfo.processInfo.systemUptime
        let config = MLModelConfiguration()
        config.computeUnits = .cpuAndNeuralEngine
        let pipeline = try StableDiffusionXLPipeline(resourcesAt: modelDirectory, configuration: config)
        defer { pipeline.unloadResources() }
        try pipeline.loadResources()
        var settings = StableDiffusionPipeline.Configuration(prompt: prompt)
        settings.imageCount = 1
        guard !cancellation.isCancelled else { throw CancellationError() }
        settings.schedulerType = .dpmSolverMultistepScheduler
        settings.seed = seed
        settings.negativePrompt = negative
        // This Lightning checkpoint was distilled for four steps and CFG 2.0.
        // Running it with the old SD 1.5 step counts/guidance reduces quality.
        let stepCount = 4
        settings.stepCount = stepCount
        settings.guidanceScale = 2.0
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
        // The installed decoder fixes the output shape. Preserve its pixels.
        guard let data = UIImage(cgImage: image).pngData() else { throw NSError(domain: "JarvisLocalImage", code: 3, userInfo: [NSLocalizedDescriptionKey: "Could not encode the generated image."]) }
        guard !cancellation.isCancelled else { throw CancellationError() }
        let id = UUID().uuidString.lowercased()
        // IndexedDB owns persistent images. Never leave a second, unowned
        // copy in Application Support after verification or cancellation.
        if !temporary {
            let directory = FileManager.default.temporaryDirectory.appendingPathComponent("GeneratedImages", isDirectory: true)
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            let destination = directory.appendingPathComponent("\(id).png")
            defer { try? FileManager.default.removeItem(at: destination) }
            try data.write(to: destination, options: .atomic)
            let saved = try Data(contentsOf: destination, options: .mappedIfSafe)
            guard saved.count == data.count, saved.starts(with: Data([0x89, 0x50, 0x4e, 0x47])) else {
                try? FileManager.default.removeItem(at: destination)
                throw NSError(domain: "JarvisLocalImage", code: 4, userInfo: [NSLocalizedDescriptionKey: "The saved image failed output verification."])
            }
        }
        guard !cancellation.isCancelled else { throw CancellationError() }
        await MainActor.run { self.notifyListeners("localImageProgress", data: ["conversationId": conversationId, "percent": 100, "step": stepCount, "steps": stepCount, "stage": "encoded"]) }
        return ["imageId": id, "mimeType": "image/png", "dataBase64": data.base64EncodedString(), "model": modelID, "createdAt": ISO8601DateFormatter().string(from: Date()), "width": image.width, "height": image.height, "seed": Int(seed), "mode": mode, "negativePrompt": negative, "steps": stepCount, "durationMs": Int((ProcessInfo.processInfo.systemUptime - startedAt) * 1000)]
    }

    private func modelIsInstalled() -> Bool {
        let marker = modelDirectory.appendingPathComponent(".jarvis-verified")
        guard let markerData = try? Data(contentsOf: marker), String(data: markerData, encoding: .utf8) == revision else { return false }
        return components.allSatisfy { FileManager.default.fileExists(atPath: modelDirectory.appendingPathComponent($0).path) }
            && FileManager.default.fileExists(atPath: modelDirectory.appendingPathComponent("vocab.json").path)
            && FileManager.default.fileExists(atPath: modelDirectory.appendingPathComponent("merges.txt").path)
    }

    @available(iOS 17.0, *)
    private func installModelFiles(cancellation: ImageCancellation) async throws -> Int64 {
        let componentItems = try await fetchManifest()
        let downloads = BackgroundModelDownloads.shared
        let staging = try downloads.prepare(revision: revision, files: componentItems)
        let total = componentItems.reduce(Int64(0)) { $0 + $1.size }
        let remaining = downloads.remainingBytes()
        let fs = try FileManager.default.attributesOfFileSystem(forPath: NSHomeDirectory())
        let free = (fs[.systemFreeSize] as? NSNumber)?.int64Value ?? 0
        guard free > remaining + 500_000_000 else { throw NSError(domain: "JarvisLocalImage", code: 5, userInfo: [NSLocalizedDescriptionKey: "Not enough free storage to resume the remaining \(ByteCountFormatter.string(fromByteCount: remaining, countStyle: .file)) of the model and preserve the safety reserve."]) }
        do {
            let initial = downloads.snapshot()
            publishModelDownloadProgress(downloaded: initial.downloaded, total: total, status: initial.status)
            for item in componentItems {
                try checkInstallCancellation(cancellation)
                let target = staging.appendingPathComponent(item.destination).standardizedFileURL
                guard target.path.hasPrefix(staging.standardizedFileURL.path + "/") else { throw NSError(domain: "JarvisLocalImage", code: 6, userInfo: [NSLocalizedDescriptionKey: "The model manifest contained an invalid path."]) }
                try FileManager.default.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
                let downloaded: URL
                if let completed = downloads.completedFile(for: item) {
                    downloaded = completed
                } else {
                    downloaded = try await downloads.download(item, revision: revision, cancellation: cancellation) { [weak self] amount, totalBytes, status in
                        self?.publishModelDownloadProgress(downloaded: amount, total: totalBytes, status: status)
                    }
                }
                try checkInstallCancellation(cancellation)
                do { try verify(downloaded, item: item) }
                catch { downloads.invalidateCompletedFile(item); throw error }
            }
            try checkInstallCancellation(cancellation)
            try validateAndLoadModel(at: staging)
            try checkInstallCancellation(cancellation)
            let marker = staging.appendingPathComponent(".jarvis-verified")
            try Data(revision.utf8).write(to: marker, options: .atomic)
            try FileManager.default.createDirectory(at: modelDirectory.deletingLastPathComponent(), withIntermediateDirectories: true)
            let previous = supportDirectory.appendingPathComponent("Models/.\(modelID)-previous-\(UUID().uuidString)")
            if FileManager.default.fileExists(atPath: modelDirectory.path) { try FileManager.default.moveItem(at: modelDirectory, to: previous) }
            do {
                try FileManager.default.moveItem(at: staging, to: modelDirectory)
                try? FileManager.default.removeItem(at: previous)
                let legacyDirectory = supportDirectory.appendingPathComponent("Models/\(legacyModelID)", isDirectory: true)
                let legacyMarker = legacyDirectory.appendingPathComponent(".jarvis-verified")
                if let marker = try? String(contentsOf: legacyMarker, encoding: .utf8), marker == legacyRevision {
                    try? FileManager.default.removeItem(at: legacyDirectory)
                }
            }
            catch { if FileManager.default.fileExists(atPath: previous.path) { try? FileManager.default.moveItem(at: previous, to: modelDirectory) }; throw error }
            downloads.clearInstalledState()
            return total
        } catch {
            if cancellation.isCancelled || error is CancellationError { _ = downloads.discardCancelledInstall(); throw CancellationError() }
            throw error
        }
    }

    private func checkInstallCancellation(_ cancellation: ImageCancellation) throws {
        try Task.checkCancellation()
        if cancellation.isCancelled { throw CancellationError() }
    }

    private func operationIsActive(_ id: String) -> Bool {
        lock.lock(); defer { lock.unlock() }
        return operationTokens[id] != nil
    }

    private func publishModelDownloadProgress(downloaded: Int64, total: Int64, status: String) {
        let percent = total > 0 ? min(100, Int(Double(downloaded) / Double(total) * 100)) : 0
        DispatchQueue.main.async {
            self.notifyListeners("localImageProgress", data: ["percent": percent, "completedBytes": downloaded, "totalBytes": total, "stage": "download", "downloadStatus": status, "backgroundSessionEnabled": true])
        }
    }

    @available(iOS 17.0, *)
    private func validateAndLoadModel(at directory: URL) throws {
        guard os_proc_available_memory() > 2_750_000_000 else {
            throw NSError(domain: "JarvisLocalImage", code: 12, userInfo: [NSLocalizedDescriptionKey: "The model was downloaded and verified, but the iPhone needs more free memory to initialize it. Close other apps and retry model setup."])
        }
        guard ProcessInfo.processInfo.physicalMemory >= 8_000_000_000 else {
            throw NSError(domain: "JarvisLocalImage", code: 14, userInfo: [NSLocalizedDescriptionKey: "SDXL-Lightning needs an iPhone with at least 8 GB of memory."])
        }
        let configuration = MLModelConfiguration()
        configuration.computeUnits = .cpuAndNeuralEngine
        let pipeline = try StableDiffusionXLPipeline(resourcesAt: directory, configuration: configuration)
        defer { pipeline.unloadResources() }
        try pipeline.loadResources()
    }

    private func fetchManifest() async throws -> [ModelFile] {
        var c = URLComponents(string: "https://huggingface.co/api/models/\(repo)/tree/\(revision)")!
        c.queryItems = [URLQueryItem(name: "recursive", value: "true"), URLQueryItem(name: "expand", value: "true"), URLQueryItem(name: "limit", value: "100")]
        let (data, response) = try await URLSession.shared.data(from: c.url!)
        guard (response as? HTTPURLResponse)?.statusCode == 200,
              let all = try? JSONDecoder().decode([HubItem].self, from: data) else {
            throw NSError(domain: "JarvisLocalImage", code: 8, userInfo: [NSLocalizedDescriptionKey: "The pinned SDXL-Lightning model manifest could not be loaded."])
        }
        let unique = Dictionary(all.filter { item in
            item.type == "file" && (components.contains(where: { item.path.hasPrefix("\($0)/") }) || item.path == "vocab.json" || item.path == "merges.txt")
        }.map { ($0.path, $0) }, uniquingKeysWith: { first, _ in first })
        let expectedComponentsPresent = components.allSatisfy { component in
            unique.values.filter { $0.path.hasPrefix("\(component)/") }.count == 5
        }
        guard unique.count == 32, expectedComponentsPresent,
              unique["vocab.json"] != nil,
              unique["merges.txt"] != nil else {
            throw NSError(domain: "JarvisLocalImage", code: 8, userInfo: [NSLocalizedDescriptionKey: "The pinned SDXL-Lightning model manifest is incomplete or has unexpected files (expected five files for each of six model components plus vocab.json and merges.txt; received \(unique.count))."])
        }
        let files = unique.values.sorted { $0.path < $1.path }.map { item in
            // Hugging Face exposes the SHA-256 for LFS objects and Git's SHA-1
            // blob id for small regular files. Both are verified below.
            let digest = (item.lfs?.oid ?? item.oid).lowercased()
            return ModelFile(source: item.path, destination: item.path, size: item.size, sha256: digest)
        }
        guard files.allSatisfy({ $0.size > 0 && ($0.sha256.range(of: "^[0-9a-f]{64}$", options: .regularExpression) != nil || $0.sha256.range(of: "^[0-9a-f]{40}$", options: .regularExpression) != nil) }) else {
            throw NSError(domain: "JarvisLocalImage", code: 10, userInfo: [NSLocalizedDescriptionKey: "The pinned model manifest contains a missing checksum or file size. Installation stopped before any model file was accepted."])
        }
        return files
    }

    private func verify(_ url: URL, item: ModelFile) throws {
        let attributes = try FileManager.default.attributesOfItem(atPath: url.path)
        guard (attributes[.size] as? NSNumber)?.int64Value == item.size else { throw NSError(domain: "JarvisLocalImage", code: 9, userInfo: [NSLocalizedDescriptionKey: "A downloaded model file had an unexpected size."]) }
        guard item.sha256.count == 64 || item.sha256.count == 40 else { throw NSError(domain: "JarvisLocalImage", code: 10, userInfo: [NSLocalizedDescriptionKey: "The pinned model manifest has no valid checksum for a required file."]) }
        let handle = try FileHandle(forReadingFrom: url)
        defer { try? handle.close() }
        let actual: String
        if item.sha256.count == 64 {
            var hasher = SHA256()
            while true {
                let chunk = try handle.read(upToCount: 1_048_576) ?? Data()
                if chunk.isEmpty { break }
                hasher.update(data: chunk)
            }
            actual = hasher.finalize().map { String(format: "%02x", $0) }.joined()
        } else {
            var hasher = Insecure.SHA1()
            hasher.update(data: Data("blob \(item.size)\0".utf8))
            while true {
                let chunk = try handle.read(upToCount: 1_048_576) ?? Data()
                if chunk.isEmpty { break }
                hasher.update(data: chunk)
            }
            actual = hasher.finalize().map { String(format: "%02x", $0) }.joined()
        }
        guard actual == item.sha256 else { throw NSError(domain: "JarvisLocalImage", code: 11, userInfo: [NSLocalizedDescriptionKey: "A model file failed checksum verification."]) }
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
