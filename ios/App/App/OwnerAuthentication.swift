import AVFoundation
import Combine
import CryptoKit
import SwiftUI
import Vision
import UIKit
import Security

enum OwnerAuthenticationState: Equatable {
    case locked
    case enrolling
    case authenticating
    case authenticated
    case error
}

struct OwnerAuthenticationEvidence {
    let ownerIdentityMatched: Bool
    let presentationAttackCheckPassed: Bool
    let modelPipelineReady: Bool

    var permitsUnlock: Bool {
        ownerIdentityMatched && presentationAttackCheckPassed && modelPipelineReady
    }
}

struct OwnerAuthenticationStateMachine {
    private(set) var state: OwnerAuthenticationState = .locked

    var mayMountPrivateWebView: Bool { state == .authenticated }

    mutating func beginEnrollment() {
        guard state != .authenticated else { return }
        state = .enrolling
    }

    mutating func beginAuthentication() {
        guard state != .authenticated else { return }
        state = .authenticating
    }

    mutating func finishAuthentication(_ evidence: OwnerAuthenticationEvidence?) {
        guard state == .authenticating else { return }
        state = evidence?.permitsUnlock == true ? .authenticated : .error
    }

    mutating func finishEnrollment(templateWasCreatedByVerifiedModels: Bool) {
        guard state == .enrolling else { return }
        // Enrollment never unlocks the app. A new template must be verified at a later
        // authentication step before private content can be mounted.
        state = templateWasCreatedByVerifiedModels ? .locked : .error
    }

    mutating func fail() { state = .error }
    mutating func lock() { state = .locked }
}

struct FaceFrameAssessment {
    let faceCount: Int
    let suitableForCapture: Bool
    let message: String
}

@MainActor
final class OwnerCameraController: NSObject, ObservableObject, AVCaptureVideoDataOutputSampleBufferDelegate {
    @Published private(set) var authorizationMessage = "Camera has not been requested."
    @Published private(set) var faceMessage = "Position one face in the frame."
    @Published private(set) var suitableFrameCount = 0
    @Published private(set) var isRunning = false

    let session = AVCaptureSession()
    var onSuitableFrame: (() -> Void)?

    private let sessionQueue = DispatchQueue(label: "com.jarvis.owner-camera.session")
    private let analysisQueue = DispatchQueue(label: "com.jarvis.owner-camera.vision", qos: .userInitiated)
    private var configured = false
    private var frameNumber = 0
    private var assessmentInFlight = false

    func start() async -> Bool {
        let current = AVCaptureDevice.authorizationStatus(for: .video)
        let permitted: Bool
        if current == .authorized {
            permitted = true
        } else if current == .notDetermined {
            permitted = await AVCaptureDevice.requestAccess(for: .video)
        } else {
            permitted = false
        }

        guard permitted else {
            authorizationMessage = current == .denied || current == .restricted
                ? "Camera permission is denied. Enable it in iOS Settings to continue."
                : "Camera permission was not granted."
            return false
        }
        authorizationMessage = "Camera permission granted. Face checks run on this iPhone."

        return await withCheckedContinuation { continuation in
            sessionQueue.async { [weak self] in
                guard let self else { continuation.resume(returning: false); return }
                do {
                    if !self.configured { try self.configureSession() }
                    if !self.session.isRunning { self.session.startRunning() }
                    DispatchQueue.main.async {
                        self.isRunning = self.session.isRunning
                        continuation.resume(returning: self.session.isRunning)
                    }
                } catch {
                    DispatchQueue.main.async {
                        self.authorizationMessage = "Camera could not start: \(error.localizedDescription)"
                        self.isRunning = false
                        continuation.resume(returning: false)
                    }
                }
            }
        }
    }

    func stop() {
        sessionQueue.async { [weak self] in
            guard let self else { return }
            if self.session.isRunning { self.session.stopRunning() }
            DispatchQueue.main.async { self.isRunning = false }
        }
    }

    func resetCaptureCount() { suitableFrameCount = 0 }

    private func configureSession() throws {
        session.beginConfiguration()
        session.sessionPreset = .high
        defer { session.commitConfiguration() }

        guard let camera = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .front) else {
            throw CameraError.frontCameraUnavailable
        }
        let input = try AVCaptureDeviceInput(device: camera)
        guard session.canAddInput(input) else { throw CameraError.inputUnavailable }
        session.addInput(input)

        let output = AVCaptureVideoDataOutput()
        output.alwaysDiscardsLateVideoFrames = true
        output.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarFullRange]
        output.setSampleBufferDelegate(self, queue: analysisQueue)
        guard session.canAddOutput(output) else { throw CameraError.outputUnavailable }
        session.addOutput(output)
        if let connection = output.connection(with: .video), connection.isVideoOrientationSupported {
            connection.videoOrientation = .portrait
        }
        configured = true
    }

    nonisolated func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
        Task { @MainActor [weak self] in
            guard let self, !self.assessmentInFlight else { return }
            self.frameNumber += 1
            // Vision runs on a serial utility queue for one frame in every six; late
            // camera frames are discarded to avoid unnecessary work and heat.
            guard self.frameNumber.isMultiple(of: 6), let pixelBuffer = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
            self.assessmentInFlight = true
            self.analysisQueue.async { [weak self] in
                let assessment = Self.assess(pixelBuffer)
                Task { @MainActor [weak self] in
                    guard let self else { return }
                    self.faceMessage = assessment.message
                    if assessment.suitableForCapture {
                        self.suitableFrameCount += 1
                        self.onSuitableFrame?()
                    } else if assessment.faceCount != 1 {
                        self.suitableFrameCount = 0
                    }
                    self.assessmentInFlight = false
                }
            }
        }
    }

    nonisolated private static func assess(_ pixelBuffer: CVPixelBuffer) -> FaceFrameAssessment {
        let request = VNDetectFaceLandmarksRequest()
        do {
            try VNImageRequestHandler(cvPixelBuffer: pixelBuffer, orientation: .leftMirrored).perform([request])
        } catch {
            return FaceFrameAssessment(faceCount: 0, suitableForCapture: false, message: "Vision could not assess this frame.")
        }
        let faces = request.results ?? []
        guard faces.count == 1, let face = faces.first else {
            return FaceFrameAssessment(faceCount: faces.count, suitableForCapture: false, message: faces.isEmpty ? "No face detected. Center your face in the guide." : "More than one face detected. Make sure only you are visible.")
        }

        let box = face.boundingBox
        let insideFrame = box.minX >= 0.04 && box.minY >= 0.04 && box.maxX <= 0.96 && box.maxY <= 0.96
        let largeEnough = box.height >= 0.22 && box.width >= 0.16
        let poseOK = abs(face.yaw?.doubleValue ?? 0) <= 0.55 && abs(face.roll?.doubleValue ?? 0) <= 0.55
        let luminance = meanLuminance(pixelBuffer)
        let lightingOK = luminance >= 0.12 && luminance <= 0.88
        guard insideFrame, largeEnough, poseOK, lightingOK else {
            let message = !lightingOK ? "Lighting is too dark or too bright." : !largeEnough ? "Move closer so your face is larger in the frame." : !insideFrame ? "Keep your full face inside the frame." : "Face forward and hold still."
            return FaceFrameAssessment(faceCount: 1, suitableForCapture: false, message: message)
        }
        // This checks capture framing and lighting only. It is not identity matching
        // and is not a liveness or presentation-attack decision.
        return FaceFrameAssessment(faceCount: 1, suitableForCapture: true, message: "Face framing and lighting look suitable. Identity and liveness are not verified.")
    }

    nonisolated private static func meanLuminance(_ buffer: CVPixelBuffer) -> Double {
        CVPixelBufferLockBaseAddress(buffer, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(buffer, .readOnly) }
        guard let bytes = CVPixelBufferGetBaseAddressOfPlane(buffer, 0)?.assumingMemoryBound(to: UInt8.self) else { return 0 }
        let width = CVPixelBufferGetWidthOfPlane(buffer, 0)
        let height = CVPixelBufferGetHeightOfPlane(buffer, 0)
        let stride = CVPixelBufferGetBytesPerRowOfPlane(buffer, 0)
        var sum = 0.0
        var count = 0
        for y in Swift.stride(from: 0, to: height, by: 8) {
            for x in Swift.stride(from: 0, to: width, by: 8) {
                sum += Double(bytes[y * stride + x]) / 255.0
                count += 1
            }
        }
        return count == 0 ? 0 : sum / Double(count)
    }

    private enum CameraError: LocalizedError {
        case frontCameraUnavailable, inputUnavailable, outputUnavailable
        var errorDescription: String? {
            switch self {
            case .frontCameraUnavailable: return "This device has no available front camera."
            case .inputUnavailable: return "The front camera input could not be configured."
            case .outputUnavailable: return "The camera video output could not be configured."
            }
        }
    }
}

private struct OwnerTemplatePayload: Codable {
    let schema: Int
    let modelIdentifier: String
    let createdAt: Date
    let embedding: [Float]
}

/// Storage plumbing only. This type is intentionally not called by enrollment or
/// authentication until a licensed, verified recognition and PAD pipeline exists.
enum OwnerTemplateKeychain {
    private static let templateAccount = "owner-template-aes-gcm-v1"
    private static let keyAccount = "owner-template-key-v1"
    private static let service = "com.jarvisdots.mobile.owner-auth"

    static func load() throws -> Data? { try read(account: templateAccount) }

    static func storeVerifiedTemplate(_ payload: Data) throws {
        guard !payload.isEmpty else { throw VaultError.emptyPayload }
        let key = try loadOrCreateKey()
        let box = try AES.GCM.seal(payload, using: key)
        guard let sealed = box.combined else { throw VaultError.encryptionFailed }
        try write(sealed, account: templateAccount)
    }

    static func deleteEnrollment() throws {
        try delete(account: templateAccount)
        try delete(account: keyAccount)
    }

    private static func loadOrCreateKey() throws -> SymmetricKey {
        if let bytes = try read(account: keyAccount) { return SymmetricKey(data: bytes) }
        let key = SymmetricKey(size: .bits256)
        let bytes = key.withUnsafeBytes { Data($0) }
        try write(bytes, account: keyAccount)
        return key
    }

    private static func read(account: String) throws -> Data? {
        let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: account, kSecReturnData as String: true, kSecMatchLimit as String: kSecMatchLimitOne]
        var result: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data = result as? Data else { throw VaultError.keychain(status) }
        return data
    }

    private static func write(_ data: Data, account: String) throws {
        let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: account]
        let attributes: [String: Any] = [kSecValueData as String: data, kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
        let status = SecItemUpdate(query as CFDictionary, attributes as CFDictionary)
        if status == errSecItemNotFound {
            var item = query
            attributes.forEach { item[$0.key] = $0.value }
            let added = SecItemAdd(item as CFDictionary, nil)
            guard added == errSecSuccess else { throw VaultError.keychain(added) }
        } else if status != errSecSuccess {
            throw VaultError.keychain(status)
        }
    }

    private static func delete(account: String) throws {
        let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: account]
        let status = SecItemDelete(query as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else { throw VaultError.keychain(status) }
    }

    enum VaultError: Error { case emptyPayload, encryptionFailed, keychain(OSStatus) }
}

@MainActor
final class OwnerAuthenticationService: ObservableObject {
    @Published private(set) var state: OwnerAuthenticationState = .locked
    @Published private(set) var message = "Experimental owner authentication. Recognition and anti-spoof models are not installed. JARVIS stays locked."
    let camera = OwnerCameraController()

    private var machine = OwnerAuthenticationStateMachine()
    private var capturePurpose: OwnerAuthenticationState = .locked
    private var completionScheduled = false
    private let requiredQualityFrames = 5

    var mayMountPrivateWebView: Bool { machine.mayMountPrivateWebView }

    init() {
        camera.onSuitableFrame = { [weak self] in self?.considerCaptureProgress() }
    }

    func beginLiveEnrollment() {
        guard state != .authenticated else { return }
        machine.beginEnrollment()
        update(state: .enrolling, message: "Live camera quality check only. No owner template can be created until identity and anti-spoof models are ready.")
        startCamera(for: .enrolling)
    }

    func beginAuthentication() {
        guard state != .authenticated else { return }
        machine.beginAuthentication()
        update(state: .authenticating, message: "Checking one live camera stream. Identity and liveness verification are unavailable, so this attempt cannot unlock JARVIS.")
        startCamera(for: .authenticating)
    }

    func lock() {
        completionScheduled = false
        camera.onSuitableFrame = { [weak self] in self?.considerCaptureProgress() }
        camera.stop()
        machine.lock()
        update(state: .locked, message: "JARVIS is locked. Local recognition and anti-spoof models are not installed.")
    }

    private func startCamera(for purpose: OwnerAuthenticationState) {
        capturePurpose = purpose
        completionScheduled = false
        camera.resetCaptureCount()
        Task {
            guard await camera.start() else {
                fail(camera.authorizationMessage)
                return
            }
            if !hasVerifiedRecognitionAndPADModels {
                message = "Camera is live and Vision framing checks are local. Models are missing; no identity decision, enrollment, or unlock is possible."
            }
        }
    }

    private var hasVerifiedRecognitionAndPADModels: Bool { false }

    private func considerCaptureProgress() {
        guard !completionScheduled, camera.suitableFrameCount >= requiredQualityFrames else { return }
        completionScheduled = true
        camera.stop()
        switch capturePurpose {
        case .enrolling:
            machine.finishEnrollment(templateWasCreatedByVerifiedModels: false)
            update(state: .error, message: "Live framing check finished. No embedding was generated and nothing was stored. Verified recognition and anti-spoof models are required for enrollment.")
        case .authenticating:
            machine.finishAuthentication(nil)
            update(state: .error, message: "Face detected, but identity and liveness were not verified. Access denied; JARVIS remains locked.")
        default:
            fail("Authentication state was interrupted.")
        }
    }

    private func fail(_ reason: String) {
        camera.stop()
        machine.fail()
        update(state: .error, message: reason)
    }

    private func update(state: OwnerAuthenticationState, message: String) {
        self.state = state
        self.message = message
    }
}

struct OwnerLockScreen: View {
    @ObservedObject var service: OwnerAuthenticationService
    @ObservedObject private var camera: OwnerCameraController

    init(service: OwnerAuthenticationService) {
        self.service = service
        self._camera = ObservedObject(wrappedValue: service.camera)
    }

    var body: some View {
        ZStack {
            LinearGradient(colors: [Color(red: 0.015, green: 0.02, blue: 0.07), Color(red: 0.035, green: 0.025, blue: 0.11)], startPoint: .topLeading, endPoint: .bottomTrailing).ignoresSafeArea()
            Circle().fill(Color.blue.opacity(0.14)).frame(width: 280).blur(radius: 70).offset(x: 80, y: -170)
            VStack(spacing: 18) {
                HStack(spacing: 12) {
                    ZStack { Circle().stroke(Color.cyan.opacity(0.6), lineWidth: 1.5).frame(width: 46, height: 46); Image(systemName: "sparkle").foregroundStyle(.cyan) }
                    VStack(alignment: .leading, spacing: 3) { Text("J A R V I S").font(.system(size: 17, weight: .bold, design: .rounded)).tracking(4); Text("OWNER ACCESS · EXPERIMENTAL").font(.system(size: 9, weight: .semibold, design: .monospaced)).tracking(1.4).foregroundStyle(.white.opacity(0.55)) }
                    Spacer()
                    Circle().fill(Color.orange).frame(width: 8, height: 8).shadow(color: .orange, radius: 8)
                }
                .padding(.top, 18)

                if camera.isRunning {
                    OwnerCameraPreview(session: camera.session)
                        .frame(height: 300)
                        .clipShape(RoundedRectangle(cornerRadius: 28))
                        .overlay(RoundedRectangle(cornerRadius: 28).stroke(Color.cyan.opacity(0.35), lineWidth: 1))
                    Text(camera.faceMessage).font(.system(size: 14, weight: .medium)).multilineTextAlignment(.center).foregroundStyle(.white.opacity(0.82))
                    Text("QUALITY CHECKS ONLY · NOT IDENTITY OR LIVENESS").font(.system(size: 9, weight: .bold, design: .monospaced)).tracking(0.8).foregroundStyle(.orange)
                } else {
                    Spacer(minLength: 22)
                    ZStack {
                        ForEach(0..<3) { ring in Circle().stroke([Color.blue.opacity(0.28), Color.purple.opacity(0.34), Color.cyan.opacity(0.38)][ring], lineWidth: 1.5).frame(width: CGFloat(130 + ring * 46), height: CGFloat(130 + ring * 46)) }
                        Circle().fill(Color.blue.opacity(0.26)).frame(width: 96).blur(radius: 22)
                        Image(systemName: "faceid").font(.system(size: 44, weight: .light)).foregroundStyle(Color.cyan.opacity(0.9))
                    }.frame(height: 230)
                    Text("JARVIS is locked").font(.system(size: 27, weight: .bold, design: .rounded))
                    Text("A face detector is not an owner authenticator. This build has no verified identity or presentation-attack models, so private screens stay unavailable.")
                        .font(.system(size: 15)).lineSpacing(4).multilineTextAlignment(.center).foregroundStyle(.white.opacity(0.62)).padding(.horizontal, 8)
                    Spacer(minLength: 12)
                }

                VStack(spacing: 10) {
                    Text(service.message).font(.system(size: 12, weight: .medium)).foregroundStyle(.white.opacity(0.7)).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
                    Text(camera.authorizationMessage).font(.system(size: 11)).foregroundStyle(.white.opacity(0.45)).multilineTextAlignment(.center)
                    Button { service.beginLiveEnrollment() } label: {
                        Label("Live enrollment quality check", systemImage: "camera.viewfinder").frame(maxWidth: .infinity).padding(.vertical, 15)
                    }.buttonStyle(GlassActionStyle(primary: true)).disabled(service.state == .enrolling || service.state == .authenticating)
                    Button { service.beginAuthentication() } label: {
                        Label("Attempt owner verification", systemImage: "lock.shield").frame(maxWidth: .infinity).padding(.vertical, 13)
                    }.buttonStyle(GlassActionStyle(primary: false)).disabled(service.state == .enrolling || service.state == .authenticating)
                    Text("No Face ID, PIN, password, alternate owner, or cloud fallback is provided.")
                        .font(.system(size: 10)).foregroundStyle(.white.opacity(0.4)).multilineTextAlignment(.center)
                }
                .padding(18)
                .background(.ultraThinMaterial.opacity(0.75), in: RoundedRectangle(cornerRadius: 24))
                .overlay(RoundedRectangle(cornerRadius: 24).stroke(.white.opacity(0.1), lineWidth: 1))
                Spacer(minLength: 8)
            }
            .padding(.horizontal, 22)
        }
        .preferredColorScheme(.dark)
        .onDisappear { camera.stop() }
    }
}

private struct GlassActionStyle: ButtonStyle {
    let primary: Bool
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.system(size: 14, weight: .semibold))
            .foregroundStyle(primary ? Color.white : Color.white.opacity(0.78))
            .background(primary ? Color.blue.opacity(configuration.isPressed ? 0.65 : 0.42) : Color.white.opacity(configuration.isPressed ? 0.1 : 0.045), in: RoundedRectangle(cornerRadius: 15))
            .overlay(RoundedRectangle(cornerRadius: 15).stroke(primary ? Color.cyan.opacity(0.42) : Color.white.opacity(0.12), lineWidth: 1))
            .scaleEffect(configuration.isPressed ? 0.985 : 1)
    }
}

private struct OwnerCameraPreview: UIViewRepresentable {
    let session: AVCaptureSession
    func makeUIView(context: Context) -> CameraPreviewView {
        let view = CameraPreviewView()
        view.previewLayer.videoGravity = .resizeAspectFill
        view.previewLayer.session = session
        view.previewLayer.connection?.videoOrientation = .portrait
        return view
    }
    func updateUIView(_ uiView: CameraPreviewView, context: Context) { uiView.previewLayer.session = session }
}

private final class CameraPreviewView: UIView {
    override class var layerClass: AnyClass { AVCaptureVideoPreviewLayer.self }
    var previewLayer: AVCaptureVideoPreviewLayer { layer as! AVCaptureVideoPreviewLayer }
}
