import DuckKit
import SwiftUI

/// The display has its own window even when sharing is off. Never mirror the coach's window.
@MainActor @Observable final class ScreenLink {
    static let shared = ScreenLink()
    var connected = false
    var board: CoachBoard?
}

final class BigScreenDelegate: NSObject, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard session.role == .windowExternalDisplayNonInteractive, let scene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: scene)
        window.rootViewController = UIHostingController(rootView: Television())
        self.window = window
        window.isHidden = false
        ScreenLink.shared.connected = true
    }

    func sceneDidDisconnect(_ scene: UIScene) {
        ScreenLink.shared.board = nil
        ScreenLink.shared.connected = false
        window = nil
    }
}

@MainActor @Observable final class CoachBoard {
    private(set) var screen = BigScreen.ready
    var playback: TableModel.Playback?
    var ink: [[CGPoint]] = []

    func show(_ screen: BigScreen) {
        self.screen = screen
        if case .open = screen { return }
        playback = nil
        ink = []
    }

    func stop() {
        if ScreenLink.shared.board === self { ScreenLink.shared.board = nil }
    }
}

private struct Television: View {
    var body: some View {
        VStack(spacing: 24) {
            Tag("Made-up round")
            if let board = ScreenLink.shared.board {
                switch board.screen {
                case .ready: Text("I Said Duck")
                case .waiting(let sentence, let locked, let total):
                    if let sentence { Text(sentence.text) }
                    Text("\(locked) of \(total) locked").monospacedDigit()
                case .open(let map):
                    GeometryReader { box in
                        HStack(spacing: 24) {
                            picture(map, board: board).frame(width: box.size.width * 0.58)
                            VStack(alignment: .leading, spacing: 16) {
                                Text(map.count).font(.title(48))
                                Text(map.words)
                            }
                        }
                        .frame(maxHeight: .infinity)
                    }
                case .finished(let line): Text(line.text)
                }
            } else { Text("I Said Duck") }
        }
        .font(.custom("Nunito-Black", size: 40))
        .minimumScaleFactor(0.45)
        .foregroundStyle(Look.ink)
        .padding(32)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Look.paleSky.ignoresSafeArea())
    }

    private func picture(_ map: BigScreen.Map, board: CoachBoard) -> some View {
        MapPicture(world: map.world, scene: map.scene, spot: map.spot,
                   spotWord: board.playback?.status.rawValue ?? "They set up here",
                   arrows: map.arrows.map {
                       MapArrow(seat: $0.seat, path: $0.path, stamp: $0.stampAt.map { Stamp(ability: "", at: $0) },
                                second: $0.second, hold: $0.hold)
                   }, missing: Seat.allCases.filter { seat in !map.arrows.contains { $0.seat == seat } },
                   revealed: true, playback: board.playback)
            .overlay { Ink(board: board) }
    }
}

private struct Ink: View {
    let board: CoachBoard

    var body: some View {
        let lines = board.ink
        Canvas { context, size in
            for line in lines {
                let path = Path { path in
                    path.addLines(line.map { CGPoint(x: $0.x * size.width, y: $0.y * size.height) })
                }
                context.stroke(path, with: .color(.white), style: StrokeStyle(lineWidth: 7, lineCap: .round, lineJoin: .round))
                context.stroke(path, with: .color(Look.deepCoral), style: StrokeStyle(lineWidth: 4, lineCap: .round, lineJoin: .round))
            }
        }
        .clipped().allowsHitTesting(false).accessibilityHidden(true)
    }
}

struct PencilMarks: ViewModifier {
    @Environment(CoachBoard.self) private var board: CoachBoard?

    func body(content: Self.Content) -> some View {
        if let board, UIDevice.current.userInterfaceIdiom == .pad {
            content.overlay {
                GeometryReader { box in
                    Color.clear.overlay { Ink(board: board) }
                        .contentShape(.rect)
                        .gesture(PencilStroke(board: board, size: box.size))
                }
            }
            if !board.ink.isEmpty {
                Button("Clear marks") { board.ink = [] }.buttonStyle(.quiet)
            }
        } else { content }
    }
}

private struct PencilStroke: UIGestureRecognizerRepresentable {
    let board: CoachBoard
    let size: CGSize

    func makeCoordinator(converter: CoordinateSpaceConverter) -> Judge { Judge() }

    func makeUIGestureRecognizer(context: Context) -> UIPanGestureRecognizer {
        let pan = UIPanGestureRecognizer()
        pan.allowedTouchTypes = [NSNumber(value: UITouch.TouchType.pencil.rawValue)]
        pan.delegate = context.coordinator
        return pan
    }

    func handleUIGestureRecognizerAction(_ pan: UIPanGestureRecognizer, context: Context) {
        guard case .open = board.screen, size.width > 0, size.height > 0 else { return }
        let p = context.converter.location(in: .local)
        let point = CGPoint(x: p.x / size.width, y: p.y / size.height)
        if pan.state == .began { board.ink.append([point]) }
        else if pan.state == .changed, let last = board.ink.indices.last { board.ink[last].append(point) }
    }

    final class Judge: NSObject, UIGestureRecognizerDelegate {
        func gestureRecognizer(_ recognizer: UIGestureRecognizer, shouldBeRequiredToFailBy other: UIGestureRecognizer) -> Bool {
            other is UIPanGestureRecognizer
        }
    }
}
