import Capacitor
import Foundation
import UserNotifications
import AVFoundation
import Speech
import UIKit

@objc(JarvisNotificationsPlugin)
public class JarvisNotificationsPlugin: CAPPlugin, CAPBridgedPlugin, NotificationHandlerProtocol {
    @objc override public func load() {
        bridge?.notificationRouter.localNotificationHandler = self
    }
    public func willPresent(notification: UNNotification) -> UNNotificationPresentationOptions {
        [.banner, .list, .sound]
    }
    public func didReceive(response: UNNotificationResponse) {}

    @objc func appIcon(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let app = UIApplication.shared
            func report() {
                call.resolve(["available": app.supportsAlternateIcons, "light": app.alternateIconName == "LightIcon"])
            }
            guard let light = call.getBool("light"), app.supportsAlternateIcons else { report(); return }
            let name: String? = light ? "LightIcon" : nil
            if app.alternateIconName == name { report(); return }
            app.setAlternateIconName(name) { error in
                DispatchQueue.main.async {
                    if let error { call.reject(error.localizedDescription); return }
                    report()
                }
            }
        }
    }

    public let identifier = "JarvisNotificationsPlugin"
    public let jsName = "JarvisNotifications"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "appIcon", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "permissionStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "responseCache", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openSettings", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestPermission", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "downloadAlerts", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "taskCompleted", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "schedule", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise)
    ]

    private static let downloadSetting = "jarvis.downloadAlerts"
    private static let downloadID = "jarvis.downloadReady"

    @objc func responseCache(_ call: CAPPluginCall) {
        let clear = call.getBool("clear") == true
        DispatchQueue.global(qos: .utility).async {
            let cache = URLCache.shared
            if clear { cache.removeAllCachedResponses() }
            call.resolve(["bytes": cache.currentDiskUsage + cache.currentMemoryUsage])
        }
    }

    @objc func openSettings(_ call: CAPPluginCall) {
        guard let url = URL(string: UIApplication.openSettingsURLString) else {
            call.reject("iPhone Settings could not be opened.")
            return
        }
        DispatchQueue.main.async {
            UIApplication.shared.open(url) { opened in
                if opened { call.resolve() } else { call.reject("iPhone Settings could not be opened.") }
            }
        }
    }

    // Read-only. Opening Settings must never trigger a system permission prompt.
    @objc func permissionStatus(_ call: CAPPluginCall) {
        let microphone: String
        switch AVAudioSession.sharedInstance().recordPermission {
        case .granted: microphone = "Allowed"
        case .denied: microphone = "Denied"
        case .undetermined: microphone = "Not requested"
        @unknown default: microphone = "Unknown"
        }
        let speech: String
        switch SFSpeechRecognizer.authorizationStatus() {
        case .authorized: speech = "Allowed"
        case .restricted: speech = "Restricted"
        case .denied: speech = "Denied"
        case .notDetermined: speech = "Not requested"
        @unknown default: speech = "Unknown"
        }
        UNUserNotificationCenter.current().getNotificationSettings { settings in
            let alerts: String
            switch settings.authorizationStatus {
            case .authorized: alerts = "Allowed"
            case .provisional: alerts = "Quiet delivery"
            case .ephemeral: alerts = "Temporary"
            case .denied: alerts = "Denied"
            case .notDetermined: alerts = "Not requested"
            @unknown default: alerts = "Unknown"
            }
            call.resolve(["microphone": microphone, "speech": speech, "notifications": alerts])
        }
    }

    @objc func downloadAlerts(_ call: CAPPluginCall) {
        if let enabled = call.getBool("enabled") {
            UserDefaults.standard.set(enabled, forKey: Self.downloadSetting)
            if !enabled {
                let center = UNUserNotificationCenter.current()
                center.removePendingNotificationRequests(withIdentifiers: [Self.downloadID])
                center.removeDeliveredNotifications(withIdentifiers: [Self.downloadID])
            }
        }
        call.resolve(["enabled": UserDefaults.standard.bool(forKey: Self.downloadSetting)])
    }

    static func notifyModelDownload() {
        guard UserDefaults.standard.bool(forKey: downloadSetting) else { return }
        let content = UNMutableNotificationContent()
        content.title = "JARVIS model download"
        content.body = "Model files downloaded. Open JARVIS to check installation."
        let request = UNNotificationRequest(identifier: downloadID, content: content, trigger: nil)
        UNUserNotificationCenter.current().add(request) { error in
            if error != nil { NSLog("JARVIS could not deliver the model download alert.") }
        }
    }

    @objc func taskCompleted(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), UUID(uuidString: id) != nil else {
            call.reject("A valid task ID is required.")
            return
        }
        let content = UNMutableNotificationContent()
        content.title = "JARVIS"
        content.body = "Task marked complete."
        let request = UNNotificationRequest(identifier: "completed." + id, content: content, trigger: nil)
        UNUserNotificationCenter.current().add(request) { error in
            if error != nil { call.reject("The task completion alert could not be delivered."); return }
            call.resolve(["submitted": true])
        }
    }

    @objc func requestPermission(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { granted, error in
            if let error { call.reject("Notification permission could not be requested: \(error.localizedDescription)"); return }
            call.resolve(["granted": granted])
        }
    }

    @objc func schedule(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), !id.isEmpty,
              let title = call.getString("title"), !title.isEmpty,
              let dueAt = call.getDouble("dueAt") else { call.reject("A reminder ID, title and due time are required."); return }
        let date = Date(timeIntervalSince1970: dueAt / 1000)
        guard date.timeIntervalSinceNow > 1 else { call.reject("Choose a future reminder time."); return }
        UNUserNotificationCenter.current().getNotificationSettings { settings in
            guard settings.authorizationStatus == .authorized || settings.authorizationStatus == .provisional else {
                call.reject("Allow JARVIS notifications in iPhone Settings before scheduling this reminder.", "NOTIFICATIONS_DENIED")
                return
            }
            let content = UNMutableNotificationContent()
            content.title = "JARVIS reminder"
            content.body = title
            content.sound = .default
            let trigger = UNCalendarNotificationTrigger(dateMatching: Calendar.current.dateComponents([.year, .month, .day, .hour, .minute, .second], from: date), repeats: false)
            let request = UNNotificationRequest(identifier: id, content: content, trigger: trigger)
            // Reuse the identifier so iOS replaces the existing reminder on success.
            UNUserNotificationCenter.current().add(request) { error in
                if let error { call.reject("Reminder could not be scheduled: \(error.localizedDescription)"); return }
                UNUserNotificationCenter.current().getPendingNotificationRequests { requests in
                    call.resolve(["scheduled": requests.contains { $0.identifier == id }])
                }
            }
        }
    }

    @objc func cancel(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), !id.isEmpty else { call.reject("A reminder ID is required."); return }
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [id])
        UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: [id])
        call.resolve(["cancelled": true])
    }
}
