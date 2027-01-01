import DuckKit
import NearbyKit
import SwiftUI

@main struct DuckApp: App {
    @UIApplicationDelegateAdaptor(Sides.self) private var sides
    private let game = Result { Game(content: try Content.bundled()) }

    var body: some Scene {
        WindowGroup {
            switch game {
            case .success(let game): Loop(game: game)
            case .failure(let fault):
                VStack(spacing: 24) {
                    Text("The practice round could not be read. Please install the app again. (\(String(describing: fault)))")
                    Drawn("loose_plug").aspectRatio(950 / 410, contentMode: .fit).frame(maxWidth: 320)
                }
                .padding()
            }
        }
    }
}

extension Content {
    /// The made-up files from the website, copied in when the app is built.
    static func bundled() throws -> Content {
        guard let folder = Bundle.main.resourceURL,
              let constants = Bundle.main.url(forResource: "constants", withExtension: "json")
        else { throw ContentFault.notComplete("app files") }
        return try Content(folder: folder, constants: constants)
    }
}

@MainActor @Observable final class Game {
    typealias Page = SavedPlay.Page
    let saved: SavedPlay
    let site: RoomSite
    @ObservationIgnored private(set) lazy var sessions = SavedSessions(site: site)

    let content: Content
    private(set) var room: Room
    private(set) var refusal: Refusal?
    private(set) var page = Page.arrows
    var lastLine = LastLine()
    var sentence: String?
    // A restored draft has no record of which words the coach typed.
    var editedSentence = true
    var line: RoomLine?
    var hosting = false
    var nearby: PlayerRoom?
    var lastAlert: RoomAttributes?
    @ObservationIgnored private lazy var nearbyMaps: [String: NearbyExample] = {
        guard let folder = Bundle.main.resourceURL else { return [:] }
        var maps: [String: NearbyExample] = [:]
        for map in content.examples {
            let file = folder.appending(path: map.sceneFile)
            maps[map.world.name] = try? NearbyExample(content: map, scenes: Data(contentsOf: file))
        }
        return maps
    }()

    func map(for scene: PublicScene) -> Content {
        content.examples.first { $0.places[scene.id] != nil } ?? content
    }

    func nearbyExample(for scene: PublicScene) -> NearbyExample? {
        nearbyMaps[map(for: scene).world.name]
    }

    /// An open room would save its key again, so leave it first.
    func forgetRooms() {
        line?.leave()
        line = nil
        LastRoom.clear(saved, site: site)
        sessions.forgetWaiting()
        forgets += 1
    }
    private(set) var forgets = 0
    #if DEBUG
    var joining = JoinRoom.testLink != nil
    #else
    var joining = false
    #endif

    init(content: Content) {
        lastAlert = RoomActivityControl.clearPreviousSession()
        if let line = LastCardFile.current, !line.visible(at: Date()) { LastCardFile.save(nil) }
        self.content = content
        var folder = URL.applicationSupportDirectory.appending(path: "Play")
        let address = Bundle.main.object(forInfoDictionaryKey: "DuckSite") as? String ?? ""
        #if DEBUG
        let env = ProcessInfo.processInfo.environment
        if env["DUCK_FRESH"] != nil { folder = URL.applicationSupportDirectory.appending(path: "TestPlay") }
        site = RoomSite(env["DUCK_TEST_SITE"] ?? address, debug: env["DUCK_TEST_SITE"] == nil)
        #else
        site = RoomSite(address, debug: false)
        #endif
        let files = PlayFiles(folder: folder)
        let saved = SavedPlay(store: files)
        self.saved = saved
        #if DEBUG
        if env["DUCK_FRESH"] == "1" {
            saved.clearSolo()
            saved.clearRooms()
            saved.removeInstructions()
        }
        #endif
        let restored = saved.solo(content)
        room = restored?.room ?? Room(content: content)
        page = restored?.page ?? .arrows
        lastLine = restored?.line ?? LastLine()
        sentence = restored?.sentence
        if (try? PlayerRoom.savedRooms().isEmpty) == false { joining = true }
    }

    func edit(_ words: String, goals: [Goal]? = nil) {
        guard case .writing = room.view else { return }
        sentence = words
        if let goals { room.markGoals(goals) }
        saved.saveDraft(room, sentence: words)
    }

    /// Every button goes through here. A refused action leaves the room as it was and says why.
    func act(_ change: (inout Room) throws(Refusal) -> Void) {
        do {
            // Change a copy. A button may read the game while it acts, and Swift stops the app if the room is open for change.
            var next = room
            try change(&next)
            room = next
            if let line = room.bigScreen.finishedLine { LastCardFile.save(line) }
            sentence = nil
            if case .revealed(let shown, _) = room.view {
                lastLine = shown.suggestedLine
            } else {
                lastLine = LastLine()
            }
            open(.arrows)
        } catch {
            refusal = error
            AccessibilityNotification.Announcement("\(error.why) \(error.fix)").post()
        }
    }

    func open(_ page: Page) {
        self.page = page
        refusal = nil
        saved.saveSolo(room, page: page, line: lastLine)
    }

    func forgetRefusal() { refusal = nil }

    /// Another opening keeps the words typed for it. Starting over keeps nothing.
    func startAgain(_ next: Room? = nil) {
        if next == nil { saved.clearSolo() }
        room = next ?? Room(content: room.content)
        lastLine = LastLine()
        sentence = saved.restoreOpening(&room)
        open(.arrows)
    }
}

/// An iPhone stays upright, because sideways the keyboard hides the main button. Only the table has no keyboard, and it is wide.
final class Sides: NSObject, UIApplicationDelegate {
    static var mayTurn = false {
        didSet {
            for case let scene as UIWindowScene in UIApplication.shared.connectedScenes {
                for window in scene.windows { window.rootViewController?.setNeedsUpdateOfSupportedInterfaceOrientations() }
            }
        }
    }

    func application(_ app: UIApplication, supportedInterfaceOrientationsFor window: UIWindow?) -> UIInterfaceOrientationMask {
        if window?.windowScene?.session.role == .windowExternalDisplayNonInteractive { return .all }
        if UIDevice.current.userInterfaceIdiom == .pad { return .all }
        return Self.mayTurn ? .allButUpsideDown : .portrait
    }
}

struct SaveNotice: View {
    let saved: SavedPlay

    var body: some View {
        if let notice = saved.notice {
            HStack {
                Text(notice).font(.strong).frame(maxWidth: .infinity, alignment: .leading)
                Button("OK") { saved.dismiss() }.buttonStyle(.quiet)
            }
            .padding(.horizontal, 16)
            .background(Look.sun)
            .onChange(of: notice, initial: true) { AccessibilityNotification.Announcement(notice).post() }
        }
    }
}

/// One page at a time, in the order of the loop.
struct Loop: View {
    @State var game: Game
    private let practice = PracticeRequest.shared
    @State private var replacePractice = false
    @State private var prompt: LinkPrompt?
    @State private var roomPrompt: LinkPrompt?
    @Environment(\.scenePhase) private var phase
    @Environment(\.accessibilityReduceMotion) private var still

    var body: some View {
        GeometryReader { window in
            ZStack {
                page.id(key).transition(.opacity).environment(\.startOver, begun ? { action in
                    switch action {
                    case .joinRoom: game.joining = true
                    case .startOver: replacePractice = true
                    }
                } : nil).environment(\.covered, game.joining)
            }
                .modifier(RoomExtras(screen: game.joining ? nil : game.room.bigScreen.hidingEdits(game.editedSentence),
                                     locked: locked, firstPage: firstPage))
                .alert("Start over and replace this practice?", isPresented: $replacePractice) {
                    Button("Keep playing", role: .cancel) {}
                    Button("Start again", role: .destructive) { game.startAgain() }
                }
                .safeAreaInset(edge: .top, spacing: 0) {
                    if !game.joining { SaveNotice(saved: game.saved) }
                }
                .alert(item: $prompt) { alert(for: $0) }
                .fullScreenCover(isPresented: $game.joining, onDismiss: {
                    game.line = nil
                    game.nearby = nil
                    game.hosting = false
                }) {
                    JoinRoom().font(.body17).foregroundStyle(Look.ink).tint(Look.ink)
                        .safeAreaInset(edge: .top, spacing: 0) { SaveNotice(saved: game.saved) }
                        .alert(item: $roomPrompt) { alert(for: $0) }
                }
                .environment(\.windowWidth, window.size.width)
                .environment(\.windowHeight, window.size.height)
                .environment(\.windowBottom, window.safeAreaInsets.bottom)
        }
        .animation(still ? nil : .easeOut(duration: 0.15), value: key)
        .onOpenURL(perform: receive)
        .onChange(of: phase, initial: true) {
            guard phase == .active, !game.sessions.waiting.isEmpty else { return }
            Task { await game.sessions.retryPending() }
        }
        .onChange(of: practice.pending, initial: true) {
            guard practice.pending else { return }
            practice.pending = false
            if game.hosting || game.line != nil || game.nearby != nil {
                roomPrompt = LinkPrompt(title: "Leave this room first.", next: nil)
                return
            }
            game.joining = false
            switch game.room.view {
            case .writing(let form) where form.before == nil: break
            case .finished: game.startAgain()
            default: replacePractice = true
            }
        }
        .onChange(of: phase) { if phase != .active { game.saved.flushDrafts() } }
        #if DEBUG
        .onAppear { testLink("DUCK_TEST_OPEN") }
        .onChange(of: phase) { old, _ in
            if old == .background { testLink("DUCK_TEST_RETURN") }
        }
        #endif
        .environment(game)
        .foregroundStyle(Look.ink)
        .font(.body17)
        .tint(Look.ink)
        .onChange(of: game.lastLine) {
            if game.page == .lastLine { game.saved.saveSolo(game.room, page: game.page, line: game.lastLine) }
        }
        .onChange(of: key) { old, _ in
            if old == "card" {
                UIAccessibility.post(notification: .screenChanged, argument: game.room.content.introduction)
            } else {
                AccessibilityNotification.ScreenChanged().post()
            }
        }
        // Here and not on the drawing page, because that page is replaced at the moment of the lock.
        .sensoryFeedback(trigger: locked) { old, new in new > old ? .impact(weight: .light) : nil }
    }

    private struct LinkPrompt: Identifiable {
        let id = UUID()
        let title: String
        let next: URL?
    }

    #if DEBUG
    private func testLink(_ name: String) {
        if let text = ProcessInfo.processInfo.environment[name], let url = URL(string: text) { receive(url) }
    }
    #endif

    private func receive(_ url: URL) {
        if url.scheme == "isaidduck", url.host == "round" {
            // A running room already shows the latest view. Restore only our own last activity.
            guard game.line == nil, game.nearby == nil, !game.hosting, let alert = game.lastAlert,
                  alert.roundURL == url else { return }
            game.lastAlert = nil
            if let file = alert.nearbyFile {
                let player = PlayerRoom()
                player.comeBack(file)
                if player.savedID != nil { game.nearby = player }
            } else if let link = LastRoom.link(site: game.site, saved: game.saved) {
                game.line = try? RoomLine(link, site: game.site, saved: game.saved, content: game.content)
            }
            game.joining = true
            return
        }
        let incoming: LinkPrompt
        do {
            let invite = try game.site.universalLink(url)
            if let current = game.line?.invite, current.socket == invite.socket, current.code == invite.code { return }
            let next = url
            if game.hosting || game.nearby != nil {
                incoming = LinkPrompt(title: "Leave the room with no internet first.", next: nil)
            } else if game.line != nil {
                incoming = LinkPrompt(title: "Leave this room and join the new one?", next: next)
            } else if case .drawing = game.room.view {
                incoming = LinkPrompt(title: "Leave your drawing and join the room?", next: next)
            } else {
                incoming = LinkPrompt(title: "Join this room?", next: next)
            }
        } catch {
            incoming = LinkPrompt(title: error.rawValue, next: nil)
        }
        if game.joining { roomPrompt = incoming } else { prompt = incoming }
    }

    private func alert(for prompt: LinkPrompt) -> Alert {
        guard let next = prompt.next else { return Alert(title: Text(prompt.title)) }
        return Alert(title: Text(prompt.title), primaryButton: .cancel(Text("Stay")),
                     secondaryButton: .default(Text("Join")) { join(next) })
    }

    private func join(_ url: URL) {
        guard !game.hosting, game.nearby == nil, let invite = try? game.site.universalLink(url) else { return }
        let next = RoomLine(invite, link: url.absoluteString, saved: game.saved, content: game.content)
        game.line?.leave()
        game.line = next
        game.joining = true
    }

    private var firstPage: Bool {
        if case .writing(let writing) = game.room.view { writing.before == nil } else { false }
    }

    private var begun: Bool {
        if case .finished = game.room.view { false } else { !firstPage }
    }

    private var locked: Int {
        if case .drawing(let drawing) = game.room.view { drawing.locked.count } else { 0 }
    }

    @ViewBuilder private var page: some View {
        switch game.room.view {
        case .writing(let writing):
            if let before = writing.before { ChangeWords(before: before, goals: writing.goals, draft: game.sentence) } else { Start(writing: writing) }
        case .drawing(let drawing):
            if let seat = drawing.next {
                Draw(round: drawing.round, seat: seat, locked: drawing.locked, endsAt: game.room.endsAt, soloID: game.room.drawingID)
            } else { AllLocked().background { SwitcherCover() } }
        case .revealed(let now, let before):
            switch game.page {
            case .arrows: Reveal(now: now, before: before)
            case .table: TableScreen(table: TableModel(content: game.room.content, shown: now), solo: true) { game.open(.arrows) }
            case .compare: Compare(before: before ?? now, now: now)
            case .lastLine: WriteLastLine(shown: now, line: $game.lastLine)
            }
        case .finished(let card): CardPage(card: card, world: game.room.content.world)
        }
    }

    private var key: String {
        switch game.room.view {
        case .writing: "write \(game.room.roundID)"
        case .drawing(let drawing): "draw \(game.room.roundID) \(drawing.next?.rawValue ?? 0)"
        case .revealed: "show \(game.room.roundID) \(game.page)"
        case .finished: "card"
        }
    }
}
