import SwiftUI
import Capacitor

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        JarvisBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

final class JarvisBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(LocalAIPlugin())
        bridge?.registerPluginInstance(JarvisVoicePlugin())
        bridge?.registerPluginInstance(CloudAIPlugin())
        bridge?.registerPluginInstance(OllamaAIPlugin())
        bridge?.registerPluginInstance(JarvisNotificationsPlugin())
        bridge?.registerPluginInstance(JarvisKeychainPlugin())
        bridge?.registerPluginInstance(JarvisVideoPlugin())
        bridge?.registerPluginInstance(LocalImageGenerationPlugin())
    }
}
