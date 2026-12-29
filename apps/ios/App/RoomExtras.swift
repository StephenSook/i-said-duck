import ActivityKit
import DuckKit
import SwiftUI
import WidgetKit

extension LastCardFile {
    static func save(_ line: FinishedLine?) {
        guard var url else { return }
        do {
            if let line {
                try JSONEncoder().encode(line).write(to: url, options: [.atomic, .completeFileProtection])
                var values = URLResourceValues()
                values.isExcludedFromBackup = true
                try url.setResourceValues(values)
            } else {
                try FileManager.default.removeItem(at: url)
            }
        } catch { return }
        WidgetCenter.shared.reloadTimelines(ofKind: kind)
    }
}

@MainActor @Observable final class RoomActivityControl {
    private var activityID: String?
    private var update: Task<Void, Never>?
    var notice: LockNotice?
    var failed = false
    var running: Bool { activityID != nil }
    /// The room cannot reach a phone that is locked, so the last update says that it is old.
    var old = false {
        didSet { if old != oldValue, let notice { publish(notice) } }
    }

    static func clearPreviousSession() {
        for id in Activity<RoomAttributes>.activities.map(\.id) {
            Task { await publish(nil, to: id) }
        }
    }

    @concurrent private static func publish(_ notice: LockNotice?, old: Bool = false, to id: String) async {
        guard let activity = Activity<RoomAttributes>.activities.first(where: { $0.id == id }) else { return }
        if let notice {
            await activity.update(ActivityContent(state: notice, staleDate: old ? .now : nil))
        } else {
            await activity.end(nil, dismissalPolicy: .immediate)
        }
    }

    func start() {
        guard let notice, notice != .opened, !running else { return }
        do {
            activityID = try Activity.request(attributes: RoomAttributes(),
                                              content: ActivityContent(state: notice, staleDate: nil), pushType: nil).id
            failed = false
        } catch { failed = true }
    }

    func show(_ next: LockNotice?) {
        notice = next
        publish(next)
    }

    func stop() { publish(nil) }

    private func publish(_ next: LockNotice?) {
        guard let id = activityID else { return }
        if next == nil { activityID = nil }
        let previous = update
        update = Task { [old] in
            await previous?.value
            await Self.publish(next, old: old, to: id)
        }
    }
}

struct RoomExtras: ViewModifier {
    var screen: BigScreen?
    var player: LockNotice?
    var locked = 0
    var total = Seat.allCases.count
    var firstPage = false
    @State private var board = CoachBoard()
    @Environment(\.scenePhase) private var phase
    @State private var control = RoomActivityControl()

    func body(content: Self.Content) -> some View {
        content
            .environment(screen == nil ? nil as CoachBoard? : board)
            .environment(control)
            .onChange(of: screen, initial: true) {
                board.show(screen ?? .ready)
                if screen == nil || firstPage { board.stop() }
            }
            .onChange(of: firstPage ? nil : screen?.coachNotice(locked: locked, total: total) ?? player, initial: true) { _, next in
                control.show(next)
            }
            .onChange(of: phase) { _, next in
                control.old = next != .active
            }
            .onDisappear {
                control.stop()
                board.stop()
            }
    }
}

struct RoomButtons: View {
    static let reminder = "Keep the app open to see the arrows."
    let waiting: Bool
    @Environment(CoachBoard.self) private var board: CoachBoard?
    @Environment(RoomActivityControl.self) private var control: RoomActivityControl?
    private let link = ScreenLink.shared

    var body: some View {
        if let board, link.connected {
            let sharing = link.board === board
            Button(sharing ? "Stop showing" : "Show on the big screen") {
                link.board = sharing ? nil : board
            }.buttonStyle(.quiet)
        }
        if let control, let notice = control.notice {
            if notice.showKeepOpen(waiting: waiting) { Text(Self.reminder).font(.small) }
            if control.running {
                Button("Stop showing on the Lock Screen") { control.stop() }.buttonStyle(.quiet)
            } else if notice != .opened && ActivityAuthorizationInfo().areActivitiesEnabled {
                Button("Show room on the Lock Screen") { control.start() }.buttonStyle(.quiet)
                if control.failed { Text("Could not show this room on the Lock Screen.").font(.small) }
            }
        }
    }
}
