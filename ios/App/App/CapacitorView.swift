import SwiftUI
import Capacitor
import WebKit

private final class JarvisWebView: WKWebView {
    override var inputAccessoryView: UIView? { nil }
}

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        JarvisBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

final class JarvisBridgeViewController: CAPBridgeViewController {
    override func webView(with frame: CGRect, configuration: WKWebViewConfiguration) -> WKWebView {
        JarvisWebView(frame: frame, configuration: configuration)
    }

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
