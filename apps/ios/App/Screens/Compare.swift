import DuckKit
import SwiftUI

struct Compare: View {
    let before: Shown
    let now: Shown
    @Environment(Game.self) private var game
    @Environment(\.horizontalSizeClass) private var width

    var body: some View {
        Page(tone: Look.paleSky) {
            // On a phone the two maps need the room more than a title does, so both fit on one screen.
            if width == .regular { Title(text: "Side by side") }
            SideBySide(share: 0.5) { round(before) } right: { round(now) }
            Text("Two similar rounds, not the same one. All \(before.arrows.count + now.arrows.count) arrows were you. This shows how the test works. It does not show that new words help.")
        } footer: {
            Button("Write the last line") { game.open(.lastLine) }.buttonStyle(.main)
        }
    }

    private func round(_ shown: Shown) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("\(Text(shown.kind.rawValue).font(.button)). \"\(shown.round.wording)\"").accessibilityAddTraits(.isHeader)
            ShownMap(shown: shown)
            if let missing = shown.missingLine { Text(missing) }
        }
        .card(padding: width == .regular ? 16 : 12)
    }
}
