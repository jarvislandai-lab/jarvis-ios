import AVFoundation
import Capacitor
import CoreImage
import CoreImage.CIFilterBuiltins
import QuartzCore

public final class JarvisVideoPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "JarvisVideoPlugin"
    public let jsName = "JarvisVideo"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "inspect", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "edit", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise)
    ]

    private var exports: [String: AVAssetExportSession] = [:]
    private let stateLock = NSLock()
    private let ciContext = CIContext(options: [.useSoftwareRenderer: false])

    @objc public func inspect(_ call: CAPPluginCall) {
        guard let source = sourceURL(call) else { return }
        Task {
            do {
                let asset = AVURLAsset(url: source)
                let duration = CMTimeGetSeconds(try await asset.load(.duration))
                let tracks = try await asset.loadTracks(withMediaType: .video)
                guard duration.isFinite, duration > 0, let track = tracks.first else {
                    call.reject("This file does not contain a playable video track.", "INVALID_VIDEO")
                    return
                }
                let size = try await track.load(.naturalSize)
                let transform = try await track.load(.preferredTransform)
                let oriented = CGRect(origin: .zero, size: size).applying(transform).standardized
                let audioTracks = try await asset.loadTracks(withMediaType: .audio)
                call.resolve(["duration": duration, "width": abs(oriented.width), "height": abs(oriented.height), "hasAudio": !audioTracks.isEmpty])
            } catch {
                call.reject("Could not inspect this video: \(error.localizedDescription)", "VIDEO_INSPECT_FAILED")
            }
        }
    }

    @objc public func edit(_ call: CAPPluginCall) {
        guard let source = sourceURL(call),
              let operation = call.getString("operation"),
              let conversationId = call.getString("conversationId"), !conversationId.isEmpty else {
            call.reject("A video, supported edit operation, and conversation ID are required.", "INVALID_EDIT")
            return
        }
        let start = call.getDouble("startSeconds") ?? 0
        let duration = call.getDouble("durationSeconds")
        let speed = call.getDouble("speed") ?? 1
        guard ["original", "grayscale", "sepia", "cinematic", "brightness", "contrast", "saturation", "blur", "sharpen", "vignette", "trim", "speed", "merge"].contains(operation) else {
            call.reject("This edit operation is not registered on iOS.", "UNSUPPORTED_EDIT")
            return
        }
        guard start >= 0, duration == nil || (duration!.isFinite && duration! > 0), (0.25...4).contains(speed) else {
            call.reject("The requested trim or speed is outside supported limits.", "INVALID_PARAMETERS")
            return
        }
        Task {
            var exportURL: URL?
            do {
                let suppliedURLs = (call.getArray("sourceUrls", String.self) ?? []).compactMap { URL(string: $0) }
                let sources = suppliedURLs.isEmpty ? [source] : suppliedURLs
                guard sources.count <= 8, sources.allSatisfy({ $0.isFileURL && FileManager.default.fileExists(atPath: $0.path) }) else {
                    throw Self.error("Video editing accepts at most eight existing local files.")
                }
                guard operation != "merge" || sources.count >= 2 else { throw Self.error("Merging requires at least two local video clips.") }
                let composition = AVMutableComposition()
                guard let videoTrack = composition.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid) else { throw Self.error("Could not create a video composition track.") }
                let audioTrack = composition.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid)
                var cursor = CMTime.zero
                var firstTransform: CGAffineTransform?
                var firstOrientation: Bool?
                var mergeInstructions: [AVMutableVideoCompositionInstruction] = []
                let mergeRenderSize = CGSize(width: 1280, height: 720)
                var selectedDuration = CMTime.zero
                for (index, url) in sources.enumerated() {
                    let asset = AVURLAsset(url: url)
                    let durationTime = try await asset.load(.duration)
                    let fullDuration = CMTimeGetSeconds(durationTime)
                    guard fullDuration.isFinite, fullDuration > 0 else { throw Self.error("Clip \(index + 1) has an invalid duration.") }
                    let clipStart = operation == "merge" ? 0 : start
                    let clipDuration = operation == "merge" ? fullDuration : min(duration ?? (fullDuration - clipStart), fullDuration - clipStart)
                    guard clipDuration > 0, clipStart < fullDuration else { throw Self.error("The trim range is outside clip \(index + 1).") }
                    let sourceRange = CMTimeRange(start: CMTime(seconds: clipStart, preferredTimescale: 600), duration: CMTime(seconds: clipDuration, preferredTimescale: 600))
                    let sourceVideos = try await asset.loadTracks(withMediaType: .video)
                    guard let sourceVideo = sourceVideos.first else { throw Self.error("Clip \(index + 1) has no video track.") }
                    let transform = try await sourceVideo.load(.preferredTransform)
                    let naturalSize = try await sourceVideo.load(.naturalSize)
                    let orientation = abs(transform.b) > 0.5 || abs(transform.c) > 0.5
                    if let existing = firstOrientation, existing != orientation { throw Self.error("Portrait and landscape clips cannot be mixed in this version. Choose clips with the same orientation.") }
                    if firstTransform == nil { firstTransform = transform; firstOrientation = orientation }
                    try videoTrack.insertTimeRange(sourceRange, of: sourceVideo, at: cursor)
                    if operation == "merge" {
                        let bounds = CGRect(origin: .zero, size: naturalSize).applying(transform).standardized
                        guard bounds.width > 0, bounds.height > 0 else { throw Self.error("Clip \(index + 1) has invalid dimensions.") }
                        let targetSize = orientation ? CGSize(width: 720, height: 1280) : mergeRenderSize
                        let scale = min(targetSize.width / bounds.width, targetSize.height / bounds.height)
                        let x = (targetSize.width - bounds.width * scale) / 2
                        let y = (targetSize.height - bounds.height * scale) / 2
                        let normalized = transform.concatenating(CGAffineTransform(translationX: -bounds.minX, y: -bounds.minY))
                        let fit = normalized.concatenating(CGAffineTransform(scaleX: scale, y: scale)).concatenating(CGAffineTransform(translationX: x, y: y))
                        let layer = AVMutableVideoCompositionLayerInstruction(assetTrack: videoTrack)
                        layer.setTransform(fit, at: cursor)
                        let instruction = AVMutableVideoCompositionInstruction()
                        instruction.timeRange = CMTimeRange(start: cursor, duration: sourceRange.duration)
                        instruction.layerInstructions = [layer]
                        mergeInstructions.append(instruction)
                    }
                    if let sourceAudio = try await asset.loadTracks(withMediaType: .audio).first, let audioTrack {
                        try audioTrack.insertTimeRange(sourceRange, of: sourceAudio, at: cursor)
                    }
                    cursor = CMTimeAdd(cursor, sourceRange.duration)
                    if index == 0 { selectedDuration = sourceRange.duration }
                }
                videoTrack.preferredTransform = operation == "merge" ? .identity : (firstTransform ?? .identity)
                let sourceTime = operation == "merge" ? cursor : selectedDuration
                if operation == "speed" {
                    composition.scaleTimeRange(CMTimeRange(start: .zero, duration: sourceTime), toDuration: CMTime(seconds: CMTimeGetSeconds(sourceTime) / speed, preferredTimescale: 600))
                }
                let output = try Self.uniqueOutputURL(conversationId: conversationId)
                guard let exporter = AVAssetExportSession(asset: composition, presetName: AVAssetExportPreset1280x720) else { throw Self.error("iOS could not create a compatible 720p video exporter.") }
                exportURL = output
                exporter.outputURL = output
                exporter.outputFileType = .mp4
                exporter.shouldOptimizeForNetworkUse = true
                if operation == "merge" {
                    let videoComposition = AVMutableVideoComposition()
                    videoComposition.renderSize = firstOrientation == true ? CGSize(width: 720, height: 1280) : mergeRenderSize
                    videoComposition.frameDuration = CMTime(value: 1, timescale: 30)
                    videoComposition.instructions = mergeInstructions
                    exporter.videoComposition = videoComposition
                }
                if Self.filter(operation: operation, amount: call.getDouble("amount") ?? 1) != nil {
                    let amount = call.getDouble("amount") ?? 1
                    let requestedOperation = operation
                    exporter.videoComposition = AVVideoComposition(asset: composition) { request in
                        let image = request.sourceImage.clampedToExtent()
                        guard let filter = Self.filter(operation: requestedOperation, amount: amount) else {
                            request.finish(with: request.sourceImage, context: nil)
                            return
                        }
                        filter.setValue(image, forKey: kCIInputImageKey)
                        guard let result = filter.outputImage?.cropped(to: request.sourceImage.extent) else {
                            request.finish(with: request.sourceImage, context: nil)
                            return
                        }
                        request.finish(with: result, context: self.ciContext)
                    }
                }
                self.register(exporter, for: conversationId)
                let progressTask = Task { @MainActor [weak self] in
                    while !Task.isCancelled {
                        let status = exporter.status
                        if status == .completed || status == .failed || status == .cancelled { break }
                        self?.notifyListeners("renderProgress", data: ["conversationId": conversationId, "progress": Double(exporter.progress), "status": "rendering"])
                        try? await Task.sleep(nanoseconds: 250_000_000)
                    }
                }
                await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
                    exporter.exportAsynchronously { continuation.resume() }
                }
                progressTask.cancel()
                await MainActor.run { self.notifyListeners("renderProgress", data: ["conversationId": conversationId, "progress": 1.0, "status": "verifying"]) }
                self.removeExporter(for: conversationId)
                guard exporter.status == .completed, FileManager.default.fileExists(atPath: output.path) else {
                    try? FileManager.default.removeItem(at: output)
                    throw exporter.error ?? Self.error("The video export did not complete.")
                }
                let exportedBytes = (try FileManager.default.attributesOfItem(atPath: output.path)[.size] as? NSNumber)?.intValue ?? 0
                guard exportedBytes > 0, exportedBytes <= 40 * 1024 * 1024 else {
                    try? FileManager.default.removeItem(at: output)
                    throw Self.error("The edited video exceeds JARVIS’s 40 MB conversation attachment limit. The original is unchanged.")
                }
                let verification = AVURLAsset(url: output)
                let verifiedDuration = CMTimeGetSeconds(try await verification.load(.duration))
                let verifiedTracks = try await verification.loadTracks(withMediaType: .video)
                guard verifiedDuration.isFinite, verifiedDuration > 0, !verifiedTracks.isEmpty else {
                    try? FileManager.default.removeItem(at: output)
                    throw Self.error("The exported file failed video playback verification.")
                }
                call.resolve(["uri": output.absoluteString, "duration": verifiedDuration, "mimeType": "video/mp4", "bytes": exportedBytes, "operation": operation])
            } catch {
                if let exportURL { try? FileManager.default.removeItem(at: exportURL) }
                self.removeExporter(for: conversationId)
                call.reject("Video editing failed: \(error.localizedDescription)", "VIDEO_EDIT_FAILED")
            }
        }
    }

    @objc public func cancel(_ call: CAPPluginCall) {
        guard let conversationId = call.getString("conversationId") else { call.resolve(); return }
        let activeExporter = self.exporter(for: conversationId)
        activeExporter?.cancelExport()
        call.resolve()
    }

    private func sourceURL(_ call: CAPPluginCall) -> URL? {
        guard let raw = call.getString("sourceUrl"), !raw.isEmpty else { call.reject("A local video file URL is required.", "VIDEO_URL_REQUIRED"); return nil }
        guard let url = URL(string: raw), url.isFileURL else { call.reject("Video editing accepts local files only.", "LOCAL_VIDEO_REQUIRED"); return nil }
        guard FileManager.default.fileExists(atPath: url.path) else { call.reject("The local video file is unavailable.", "VIDEO_FILE_MISSING"); return nil }
        return url
    }

    private func register(_ exporter: AVAssetExportSession, for conversationId: String) {
        stateLock.lock(); defer { stateLock.unlock() }
        exports[conversationId] = exporter
    }

    private func removeExporter(for conversationId: String) {
        stateLock.lock(); defer { stateLock.unlock() }
        exports.removeValue(forKey: conversationId)
    }

    private func exporter(for conversationId: String) -> AVAssetExportSession? {
        stateLock.lock(); defer { stateLock.unlock() }
        return exports[conversationId]
    }

    private static func uniqueOutputURL(conversationId: String) throws -> URL {
        let safeId = conversationId.replacingOccurrences(of: "[^A-Za-z0-9_-]", with: "", options: .regularExpression)
        guard !safeId.isEmpty else { throw error("Invalid conversation ID.") }
        let folder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("JARVIS/VideoExports/\(safeId)", isDirectory: true)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        return folder.appendingPathComponent("jarvis-edit-\(UUID().uuidString).mp4")
    }

    private static func filter(operation: String, amount: Double) -> CIFilter? {
        switch operation {
        case "grayscale": let f = CIFilter.colorControls(); f.saturation = 0; return f
        case "sepia": let f = CIFilter.sepiaTone(); f.intensity = 1; return f
        case "cinematic": let f = CIFilter.colorControls(); f.saturation = 0.82; f.contrast = 1.15; return f
        case "brightness": let f = CIFilter.colorControls(); f.brightness = Float(max(-1, min(1, amount))); return f
        case "contrast": let f = CIFilter.colorControls(); f.contrast = Float(max(0.1, min(3, amount))); return f
        case "saturation": let f = CIFilter.colorControls(); f.saturation = Float(max(0, min(3, amount))); return f
        case "blur": let f = CIFilter.gaussianBlur(); f.radius = Float(max(0.1, min(10, amount)) * 2); return f
        case "sharpen": let f = CIFilter.sharpenLuminance(); f.sharpness = Float(max(0.1, min(10, amount))); return f
        case "vignette": let f = CIFilter.vignette(); f.intensity = Float(max(0.1, min(3, amount))); return f
        default: return nil
        }
    }

    private static func error(_ message: String) -> NSError {
        NSError(domain: "JARVISVideo", code: 1, userInfo: [NSLocalizedDescriptionKey: message])
    }
}
