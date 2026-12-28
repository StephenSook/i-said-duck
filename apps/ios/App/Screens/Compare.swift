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
            Text(before.round.scene.id == now.round.scene.id ? Sentences.sameMap : Sentences.similarMaps)
            Text(Sentences.practice + " " + (now.kind == .sameWords ? Sentences.unchanged : Sentences.noClaim))
            if game.room.canChangeWords {
                Button(Sentences.again) { game.act { room throws(Refusal) in try room.next() } }.buttonStyle(.quiet)
            } else {
                Text(Sentences.lastRound).font(.strong)
            }
        } footer: {
            Button(Sentences.lastLine) { game.open(.lastLine) }.buttonStyle(.main)
        }
    }

    private func round(_ shown: Shown) -> some View {
        let facts = shown.reveal
        return VStack(alignment: .leading, spacing: 8) {
            Text("\(Text(shown.kind.rawValue).font(.button)). \"\(shown.round.wording)\"").accessibilityAddTraits(.isHeader)
            ShownMap(shown: facts)
            Text(facts.groupLine(alone: true)).font(.small)
            if facts.coachReading != nil { Text(Sentences.coachCredit).font(.small) }
            Text(facts.title).font(.strong)
            if let call = facts.callLine { Text(call) }
            if let original = facts.ourLine { Text(original).font(.small) }
            else { Text(facts.countLine ?? facts.headline(alone: true)) }
            if let missing = facts.missingLine { Text(missing) }
        }
        .card(padding: width == .regular ? 16 : 12)
    }
}
