import SwiftUI
import WidgetKit

struct Entry: TimelineEntry { let date = Date() }

struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> Entry { Entry() }
    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) { completion(Entry()) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        completion(Timeline(entries: [Entry()], policy: .never))
    }
}

struct Shortcuts: View {
    @Environment(\.widgetFamily) var family
    let background = LinearGradient(colors: [.indigo, .black], startPoint: .topLeading, endPoint: .bottomTrailing)

    var body: some View {
        if #available(iOS 17.0, *) {
            content.containerBackground(for: .widget) { background }
        } else {
            content.padding().background(background)
        }
    }

    var content: some View {
        HStack(spacing: 18) {
            VStack {
                Image(systemName: "waveform").font(.title2).frame(width: 60, height: 60)
                    .overlay(Circle().stroke(AngularGradient(colors: [.cyan, .purple, .mint, .cyan], center: .center), lineWidth: 5))
                Text("JARVIS").font(.caption.bold()).tracking(2)
            }
            if family == .systemMedium {
                VStack(alignment: .leading) {
                    shortcut("Chat", "bubble.left", "chat")
                    shortcut("Images", "photo", "images")
                    shortcut("Scheduled", "calendar", "scheduled")
                }
            }
        }
        .foregroundColor(.white)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .widgetURL(URL(string: "com.jarvisdots.mobile://widget/chat"))
    }

    @ViewBuilder func shortcut(_ title: String, _ icon: String, _ path: String) -> some View {
        if let url = URL(string: "com.jarvisdots.mobile://widget/" + path) {
            Link(destination: url) {
                Label(title, systemImage: icon).font(.subheadline).lineLimit(1).minimumScaleFactor(0.75)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
            }
        }
    }
}

@main
struct JarvisWidgets: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "JarvisShortcuts", provider: Provider()) { _ in Shortcuts() }
            .configurationDisplayName("JARVIS shortcuts")
            .description("Open chat, images or scheduled tasks.")
            .supportedFamilies([.systemSmall, .systemMedium])
    }
}
