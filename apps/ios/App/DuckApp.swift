import DuckKit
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

    let content: Content
    private(set) var room: Room
    private(set) var refusal: Refusal?
    private(set) var page = Page.arrows
    var lastLine = LastLine()

    init(content: Content) {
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
            files[.liveDrawing] = nil
        }
        #endif
        let restored = saved.solo(content)
        room = restored?.room ?? Room(content: content)
        page = restored?.page ?? .arrows
        lastLine = restored?.line ?? LastLine()
    }

    /// Every button goes through here. A refused action leaves the room as it was and says why.
    func act(_ change: (inout Room) throws(Refusal) -> Void) {
        do {
            try change(&room)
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

    func startAgain() {
        room = Room(content: content)
        lastLine = LastLine()
        refusal = nil
        page = .arrows
        saved.clearSolo()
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
        if UIDevice.current.userInterfaceIdiom == .pad { return .all }
        return Self.mayTurn ? .allButUpsideDown : .portrait
    }
}

/// One page at a time, in the order of the loop.
struct Loop: View {
    @State var game: Game
    @Environment(\.accessibilityReduceMotion) private var still

    var body: some View {
        GeometryReader { window in
            ZStack { page.id(key).transition(.opacity) }.environment(\.windowWidth, window.size.width)
                .environment(\.windowHeight, window.size.height).environment(\.windowBottom, window.safeAreaInsets.bottom)
        }
        .animation(still ? nil : .easeOut(duration: 0.15), value: key)
        .environment(game)
        .foregroundStyle(Look.ink)
        .font(.body17)
        .tint(Look.ink)
        .onChange(of: game.lastLine) {
            if game.page == .lastLine { game.saved.saveSolo(game.room, page: game.page, line: game.lastLine) }
        }
        .onChange(of: key) { AccessibilityNotification.ScreenChanged().post() }
        // Here and not on the drawing page, because that page is replaced at the moment of the lock.
        .sensoryFeedback(trigger: locked) { old, new in new > old ? .impact(weight: .light) : nil }
    }

    private var locked: Int {
        if case .drawing(let drawing) = game.room.view { drawing.locked.count } else { 0 }
    }

    @ViewBuilder private var page: some View {
        switch game.room.view {
        case .writing(let writing):
            if let before = writing.before { ChangeWords(before: before, goals: writing.goals) } else { Start(writing: writing) }
        case .drawing(let drawing):
            if let seat = drawing.next {
                Draw(round: drawing.round, seat: seat, locked: drawing.locked, endsAt: game.room.endsAt)
            } else { AllLocked() }
        case .revealed(let now, let before):
            switch game.page {
            case .arrows: Reveal(now: now, before: before)
            case .table: TableScreen(table: TableModel(content: game.content, shown: now), solo: true) { game.open(.arrows) }
            case .compare: Compare(before: before ?? now, now: now)
            case .lastLine: WriteLastLine(shown: now, line: $game.lastLine)
            }
        case .finished(let card): CardPage(card: card)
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
