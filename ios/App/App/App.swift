import SwiftUI
import Capacitor

@main
struct CapacitorApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var appDelegate
    @Environment(\.scenePhase) private var scenePhase
    @StateObject private var ownerAuthentication = OwnerAuthenticationService()

    var body: some Scene {
        WindowGroup {
            Group {
                if ownerAuthentication.mayMountPrivateWebView {
                    CapacitorView()
                } else {
                    OwnerLockScreen(service: ownerAuthentication)
                }
            }
                .ignoresSafeArea()
                .onOpenURL { url in
                    guard ownerAuthentication.mayMountPrivateWebView else { return }
                    SceneDelegateProxy.shared.handle(openURL: url)
                }
                .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
                    guard ownerAuthentication.mayMountPrivateWebView else { return }
                    SceneDelegateProxy.shared.handle(userActivity: activity)
                }
                .onChange(of: scenePhase) { phase in
                    if phase == .background { ownerAuthentication.lock() }
                }
        }
    }
}
