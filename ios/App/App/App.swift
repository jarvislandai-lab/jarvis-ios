import SwiftUI
import Capacitor

@main
struct CapacitorApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var appDelegate

    var body: some Scene {
        WindowGroup {
            CapacitorView()
                // Extend under system bars for CSS env() insets, but let SwiftUI
                // resize the bridge for the actual docked keyboard frame.
                .ignoresSafeArea(.container)
                .onOpenURL { url in SceneDelegateProxy.shared.handle(openURL: url) }
                .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
                    SceneDelegateProxy.shared.handle(userActivity: activity)
                }
        }
    }
}
