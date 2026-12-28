import DuckKit
import SwiftUI

struct ExampleSheet: View {
    let close: (Bool) -> Void
    @Environment(Game.self) private var game
    @Environment(\.scenePhase) private var phase
    @Environment(\.accessibilityReduceMotion) private var reduced
    @Environment(\.dynamicTypeSize) private var textSize
    @State private var story: PlayExample?
    @State private var failed = false
    @State private var elapsed = 0
    @State private var paused = false
    @State private var scroll = ScrollPosition()
    @AccessibilityFocusState private var reading: Bool

    private var still: Bool {
        #if DEBUG
        if ProcessInfo.processInfo.environment["DUCK_STILL_EXAMPLE"] == "1" { return true }
        #endif
        return reduced
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                if let story {
                    let frame = ExampleFrame(still ? 13800 : elapsed)
                    let row = textSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading)) : AnyLayout(HStackLayout(spacing: 12))
                    row {
                        row {
                            Tag("Example")
                            Text("made up").font(.strong)
                        }
                        .accessibilityElement(children: .ignore)
                        .accessibilityLabel(transcript(story))
                        .accessibilityAddTraits(.isHeader)
                        .accessibilityFocused($reading)
                        .onAppear { reading = true }
                        if !textSize.isAccessibilitySize { Spacer(minLength: 0) }
                        closeButton
                    }
                    if still { picture(story, ExampleFrame(5800)) }
                    picture(story, frame)
                    if !still {
                        Button(frame.done ? "Play again" : paused ? "Resume" : "Pause") {
                            if frame.done {
                                elapsed = 0
                                paused = false
                                scroll.scrollTo(edge: .top)
                            } else { paused.toggle() }
                        }
                        .buttonStyle(.quiet).foregroundStyle(Look.deepSky)
                    }
                    if frame.done {
                        Button("Try it yourself") { close(true) }.buttonStyle(.main)
                    }
                } else if failed {
                    Text("The example could not load.")
                    closeButton
                } else {
                    ProgressView()
                }
            }
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: 560, alignment: .leading)
            .padding(16)
            .frame(maxWidth: .infinity)
        }
        .scrollPosition($scroll)
        .font(.body17).foregroundStyle(Look.ink)
        .task {
            guard story == nil else { return }
            do { story = try await Self.load(game.content) }
            catch { failed = true }
        }
        .onChange(of: phase) { if phase != .active { paused = true } }
        .onChange(of: still) { if still { paused = true } }
        .task(id: story != nil && phase == .active && !paused && !still && !ExampleFrame(elapsed).done) {
            guard story != nil, phase == .active, !paused, !still else { return }
            let start = ContinuousClock.now
            let saved = elapsed
            while !ExampleFrame(elapsed).done {
                do { try await Task.sleep(for: .milliseconds(16)) } catch { return }
                guard !paused, phase == .active else { return }
                let delta = start.duration(to: .now).components
                elapsed = saved + Int(delta.seconds * 1000 + delta.attoseconds / 1_000_000_000_000_000)
            }
        }
    }

    private var closeButton: some View {
        Button("Close") { close(false) }.buttonStyle(.quiet).foregroundStyle(Look.deepSky)
            .keyboardShortcut(.cancelAction)
    }

    @concurrent private static func load(_ content: Content) async throws -> PlayExample {
        guard let file = Bundle.main.url(forResource: "example", withExtension: "json") else {
            throw ContentFault.notComplete("example.json")
        }
        return try PlayExample(content: content, data: Data(contentsOf: file))
    }

    // One stable description, like the website. Drawing never changes the spoken words.
    private func transcript(_ story: PlayExample) -> String {
        "Example. Made up. " + [story.before, story.after].map {
            [$0.round.wording, $0.title, $0.callLine, $0.countLine ?? $0.requestLine(alone: false)]
                .compactMap { $0 }.joined(separator: " ")
        }.joined(separator: " ")
    }

    private func picture(_ story: PlayExample, _ frame: ExampleFrame) -> some View {
        let shown = frame.second ? story.after : story.before
        let old = story.before.round.wording.prefix { $0 != " " }
        let words = shown.round.wording
        return VStack(alignment: .leading, spacing: 8) {
            if frame.changing, let comma = words.firstIndex(of: ",") {
                let change = words.prefix(through: comma)
                Text("\"\(Text(old).strikethrough().foregroundStyle(Look.deepCoral)) \(Text(change).underline().foregroundStyle(Look.deepSky))\(words.dropFirst(change.count))\"")
                    .font(.quote)
            } else {
                Text("\"\(words)\"").font(.quote)
            }
            ShownMap(shown: shown, playback: frame.playback, spotWord: frame.settled ? nil : "They set up here")
            ResultHeading(facts: shown, detail: shown.requestLine(alone: false))
                .opacity(frame.settled ? 1 : 0)
        }
        .accessibilityHidden(true)
    }
}
