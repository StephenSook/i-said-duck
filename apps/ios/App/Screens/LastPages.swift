import DuckKit
import SwiftUI

struct WriteLastLine: View {
    @Environment(Game.self) private var game
    @State private var line = LastLine(who: "Seat 2", withWhat: "a drone", when: "before anyone goes in", skipIf: "you see it is not there")

    var body: some View {
        Page(tone: Look.paleSky, maxWidth: 760) {
            CoachTitle(lines: ["The last", "line"]) {
                VStack(alignment: .leading, spacing: 12) {
                    Text("One line for the day before. It is yours: this version does not check it against the arrows.")
                    if !line.leftOpen {
                        SentenceField(name: "Who checks it?", text: $line.who)
                        SentenceField(name: "With what?", text: $line.withWhat)
                        SentenceField(name: "When?", text: $line.when)
                        SentenceField(name: "Skip it if", text: $line.skipIf)
                    }
                    Toggle("Leave this open on purpose", isOn: $line.leftOpen).font(.strong).tint(Look.deepSky).frame(minHeight: 48)
                    if let refusal = game.refusal { Fault(why: refusal.why, fix: refusal.fix) }
                }
                .card()
            }
            Button("Back to the arrows") { game.open(.arrows) }.buttonStyle(.quiet)
        } footer: {
            Button("Make the card") { game.act { room throws(Refusal) in try room.finish(line) } }.buttonStyle(.main)
        }
    }
}

struct CardPage: View {
    let card: Card
    @Environment(Game.self) private var game
    @Environment(\.dynamicTypeSize) private var textSize

    var body: some View {
        Page(tone: Look.night, maxWidth: 760) {
            VStack(alignment: .leading, spacing: 16) {
                Title(text: card.line.leftOpen ? "Still open" : "One job, one person", size: 48)
                Text(card.line.text).font(.quote)
                Text(card.habit.stillTrue)
                VStack(alignment: .leading, spacing: 8) {
                    row("Early matches", card.habit.early)
                    row("Later matches", card.habit.later)
                    row("Other teams", card.habit.others)
                }
                Text("Made up, like every team and count in this copy.").font(.small)
                ShareLink("Share this card", item: card.shareText).buttonStyle(.quiet).foregroundStyle(Look.deepSky)
            }
            .card()
            // Only a card that says "Seat 2", as the first one does, names one of the five.
            .lookedOver(by: Seat.allCases.first { !card.line.leftOpen && card.line.who.trimmingCharacters(in: .whitespaces).lowercased() == "seat \($0.rawValue)" })
        } footer: {
            Button("Start again") { game.startAgain() }.buttonStyle(.mainOnNight)
        }
    }

    private func row(_ name: String, _ count: Count) -> some View {
        let layout = textSize >= .xxLarge ? AnyLayout(VStackLayout(alignment: .leading)) : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: 12))
        return layout {
            Text(name).font(.strong).frame(minWidth: 120, alignment: .leading)
            VStack(alignment: .leading, spacing: 0) {
                Text(count.share).font(.strong).monospacedDigit()
                Text(count.dates).font(.small)
            }
        }
        .accessibilityElement(children: .combine)
    }
}
