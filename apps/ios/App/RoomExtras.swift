import ActivityKit
import DuckKit
import NearbyKit
import SwiftUI
import UIKit
import WidgetKit

// Cover this window before the system takes its picture, including any open menu.
struct SwitcherCover: UIViewRepresentable {
    func makeUIView(context: Context) -> Watcher { Watcher() }
    func updateUIView(_ view: Watcher, context: Context) {}

    final class Watcher: UIView {
        private let cover = UIView()

        override func didMoveToWindow() {
            super.didMoveToWindow()
            let center = NotificationCenter.default
            center.removeObserver(self)
            uncover()
            guard let scene = window?.windowScene else { return }
            center.addObserver(self, selector: #selector(conceal), name: UIScene.willDeactivateNotification, object: scene)
            center.addObserver(self, selector: #selector(uncover), name: UIScene.didActivateNotification, object: scene)
            if scene.activationState != .foregroundActive { conceal() }
        }

        @objc private func conceal() {
            guard let window else { return }
            cover.frame = window.bounds
            cover.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            cover.backgroundColor = UIColor(Look.paper)
            window.addSubview(cover)
        }

        @objc private func uncover() { cover.removeFromSuperview() }
    }
}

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
    var nearbyFile: String?
    var running: Bool { activityID != nil }
    private var ready = false
    var old = false {
        didSet { if old != oldValue, !ready, let notice { publish(notice) } }
    }

    static func clearPreviousSession() -> RoomAttributes? {
        let rooms = Activity<RoomAttributes>.activities
        let ready = rooms.first { $0.content.state == .ready && $0.activityState == .active }
        for id in rooms.map(\.id) {
            Task { await publish(nil, to: id) }
        }
        return ready?.attributes
    }

    @concurrent private static func publish(_ notice: LockNotice?, stale: Date? = nil, to id: String) async {
        guard let activity = Activity<RoomAttributes>.activities.first(where: { $0.id == id }) else { return }
        if let notice {
            let alert = notice == .ready ? AlertConfiguration(title: "\(LockNotice.roundTitle)",
                                                             body: "\(LockNotice.roundBody)", sound: .default) : nil
            await activity.update(ActivityContent(state: notice, staleDate: stale), alertConfiguration: alert)
        } else {
            await activity.end(nil, dismissalPolicy: .immediate)
        }
    }

    func start() {
        guard let notice, notice != .opened, !running else { return }
        do {
            activityID = try Activity.request(attributes: RoomAttributes(nearbyFile: nearbyFile),
                                              content: ActivityContent(state: notice, staleDate: nil), pushType: nil).id
            failed = false
        } catch { failed = true }
    }

    func show(_ next: LockNotice?) {
        notice = next
        if !ready || next == nil { publish(next) }
    }

    func round(_ available: Bool, expires: Date?) {
        ready = available
        // The room may have moved on while the alert was showing.
        publish(available ? .ready : notice ?? .room, expires: expires)
    }

    func stop() { publish(nil) }

    private func publish(_ next: LockNotice?, expires: Date? = nil) {
        guard let id = activityID else { return }
        if next == nil { activityID = nil }
        let previous = update
        let stale = next == .ready ? expires : (old ? Date.now : nil)
        update = Task {
            await previous?.value
            if next == .ready && (!ready || activityID != id || UIApplication.shared.applicationState != .background) { return }
            await Self.publish(next, stale: stale, to: id)
        }
    }
}

struct RoomExtras: ViewModifier {
    var screen: BigScreen?
    var player: LockNotice?
    var live: RoomLine?
    var nearby: PlayerRoom?
    private var rounds: RoundAlerts? { live?.roundAlerts ?? nearby?.roundAlerts }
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
            .onChange(of: phase, initial: true) { [control, live] _, next in
                control.old = next != .active
                guard let rounds, next != .inactive else { return }
                control.nearbyFile = nearby?.savedID
                rounds.show = { [weak control, weak live] ready in
                    control?.round(ready, expires: live?.player.hasMatch == true ? LiveSeat.matchEnd : nil)
                }
                rounds.away = next == .background
                if next == .active {
                    live?.handle(.start)
                    // The line may have died while the phone slept.
                    live?.handle(.tick)
                    nearby?.setActive(true)
                } else if !control.running {
                    live?.handle(.pause)
                    nearby?.setActive(false)
                }
            }
            .onDisappear {
                rounds?.away = false
                rounds?.show = nil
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
