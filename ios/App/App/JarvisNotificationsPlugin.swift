import Capacitor
import Foundation
import UserNotifications

@objc(JarvisNotificationsPlugin)
public class JarvisNotificationsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "JarvisNotificationsPlugin"
    public let jsName = "JarvisNotifications"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "requestPermission", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "schedule", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise)
    ]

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
            let trigger = UNCalendarNotificationTrigger(dateMatching: Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: date), repeats: false)
            let request = UNNotificationRequest(identifier: id, content: content, trigger: trigger)
            UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [id])
            UNUserNotificationCenter.current().add(request) { error in
                if let error { call.reject("Reminder could not be scheduled: \(error.localizedDescription)"); return }
                call.resolve(["scheduled": true])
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
