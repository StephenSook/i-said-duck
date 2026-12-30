import ActivityKit
import DuckKit
import SwiftUI
import WidgetKit

@main struct DuckWidgets: WidgetBundle {
    var body: some Widget {
        LastCardWidget()
        RoomWidget()
    }
}

private struct RoomWidget: Widget {
    private func visible(_ context: ActivityViewContext<RoomAttributes>) -> LockNotice {
        context.isStale && context.state == .ready ? .room : context.state
    }

    @ViewBuilder private func message(_ context: ActivityViewContext<RoomAttributes>) -> some View {
        if visible(context) == .ready {
            Text(LockNotice.roundTitle).font(.headline)
            Text(LockNotice.roundBody)
        } else {
            Text("Last update").font(.caption)
            Text(visible(context).text).font(.headline)
            if context.isStale { Text("Open the app to see the room now.").font(.subheadline) }
        }
    }

    var body: some WidgetConfiguration {
        ActivityConfiguration(for: RoomAttributes.self) { context in
            VStack(alignment: .leading) { message(context) }.padding(16)
                .widgetURL(visible(context) == .ready ? context.attributes.roundURL : nil)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.center) {
                    if visible(context) == .ready { VStack { message(context) } }
                    else { Text(visible(context).text) }
                }
            } compactLeading: {
                Image(systemName: context.state == .opened ? "lock.open" : "lock")
                    .accessibilityLabel(visible(context).text)
            } compactTrailing: {
                if case .locked(let count, let total) = context.state {
                    Text("\(count)/\(total)").monospacedDigit()
                }
            } minimal: {
                Image(systemName: context.state == .opened ? "lock.open" : "lock")
                    .accessibilityLabel(visible(context).text)
            }.widgetURL(visible(context) == .ready ? context.attributes.roundURL : nil)
        }
    }
}

private struct Entry: TimelineEntry {
    var date = Date()
    var line: String?
}

private struct LastCardProvider: TimelineProvider {
    func placeholder(in context: Context) -> Entry { Entry() }

    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        completion(context.isPreview ? Entry() : entries[0])
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        completion(Timeline(entries: entries, policy: .never))
    }

    private var entries: [Entry] {
        let now = Date()
        guard let line = LastCardFile.current, line.visible(at: now) else { return [Entry()] }
        var entries = [Entry(date: now, line: line.text)]
        if let expires = line.expires { entries.append(Entry(date: expires)) }
        return entries
    }
}

private struct LastCardWidget: Widget {
    @ViewBuilder private func card(_ entry: Entry, withAction: Bool) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Made-up round").font(.caption.bold())
            Text(entry.line ?? "Finish a card to see the last line here.")
                .font(.headline).minimumScaleFactor(0.75).privacySensitive()
            if withAction {
                Button(intent: StartPractice()) { Text(LastCardAction.title) }
                    .buttonStyle(.bordered)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: LastCardFile.kind, provider: LastCardProvider()) { entry in
            ViewThatFits(in: .vertical) {
                card(entry, withAction: true)
                card(entry, withAction: false)
            }
            .containerBackground(for: .widget) { Color(red: 0.83, green: 0.95, blue: 1) }
            .foregroundStyle(Color(red: 0.04, green: 0.10, blue: 0.20))
        }
        .configurationDisplayName("Last line")
        .description("See the last card you finished.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}
