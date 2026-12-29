import DuckKit
import SwiftUI

struct Compare: View {
    let before: Shown
    let now: Shown
    @Environment(Game.self) private var game
    @Environment(\.horizontalSizeClass) private var width

    var body: some View {
        Page(tone: Look.paleSky) {
            let control = game.room.control
            if width == .regular { Title(text: now.kind == .sameWords ? "Same words again" : "Side by side") }
            Text(jobChange(before.reveal, now.reveal, control: control?.reveal)).font(.quote)
            if let control {
                round(before)
                round(control)
                round(now)
            } else {
                SideBySide(share: 0.5) { round(before) } right: { round(now) }
            }
            if before.round.scene.id == now.round.scene.id { Text(Sentences.sameMap) }
            else if control?.round.scene.id == now.round.scene.id { Text("The last two maps show the same round again.") }
            else { Text(Sentences.similarMaps) }
            Text(Sentences.practice + " " + (now.kind == .sameWords ? Sentences.unchanged : Sentences.noClaim))
            if game.room.canChangeWords {
                Button(Sentences.again) { game.act { room throws(Refusal) in try room.next() } }.buttonStyle(.quiet)
            } else {
                Text(Sentences.lastRound).font(.strong)
            }
        } footer: {
            Button(now.lastAction) { game.open(.lastLine) }.buttonStyle(.main)
        }
    }

    private func round(_ shown: Shown) -> some View {
        let facts = shown.reveal
        return VStack(alignment: .leading, spacing: 8) {
            Text("\(Text(shown.kind.rawValue).font(.button)). \"\(shown.round.wording)\"").accessibilityAddTraits(.isHeader)
            ShownMap(shown: facts)
            Text(facts.planCount).font(.strong)
            if facts.coachReading != nil { Text(Sentences.coachCredit).font(.small) }
            if let call = facts.callLine { Text(call) }
            if let original = facts.ourLine { Text(original).font(.small) }
            if facts.closeCall != nil { Text(facts.goalLine) }
            Text(facts.groupLine(alone: true)).font(.small)
            if let line = facts.feelLine { Text(line) }
            if let missing = facts.missingLine { Text(missing) }
        }
        .card(padding: width == .regular ? 16 : 12)
    }
}
