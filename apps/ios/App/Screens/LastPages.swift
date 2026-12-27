import DuckKit
import SwiftUI

struct WriteLastLine: View {
    let shown: Shown
    @Environment(Game.self) private var game
    @State private var line: LastLine

    init(shown: Shown) {
        self.shown = shown
        _line = State(initialValue: shown.suggestedLine)
    }

    var body: some View {
        Page(tone: Look.paleSky, maxWidth: 760) {
            CoachTitle(lines: ["The last", "line"]) {
                VStack(alignment: .leading, spacing: 12) {
                    Text(Sentences.cardGuide)
                    if shown.result == .uncertain {
                        Text("\(TableWords.unsure) \(Sentences.chooseJob)").font(.strong)
                    } else {
                        SentenceField(name: "Who checks it?", text: $line.who)
                    }
                    if !line.leftOpen && (shown.result == .uncertain || line.assignedSeat == nil) {
                        Choice(name: Sentences.whichSeat, value: line.assignedSeat.map { "Seat \($0.rawValue)" } ?? Sentences.chooseSeat) {
                            ForEach(Seat.allCases, id: \.self) { seat in
                                Button("Seat \(seat.rawValue)") { line.who = "Seat \(seat.rawValue)" }
                            }
                        }
                    }
                    SentenceField(name: "With what?", text: $line.withWhat)
                    SentenceField(name: "When?", text: $line.when)
                    SentenceField(name: "Skip it if", text: $line.skipIf)
                    if shown.result != .met {
                        if shown.result == .missed { Text(Sentences.leftOpen).font(.strong) }
                        Toggle(Sentences.leaveOpen, isOn: $line.leftOpen).toggleStyle(CheckStyle())
                    }
                    if let refusal = game.refusal { Fault(why: refusal.why, fix: refusal.fix) }
                }
                .card()
            }
            .onChange(of: line) { game.forgetRefusal() }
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
                Text(card.text).font(.quote)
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
            .lookedOver(by: card.line.assignedSeat)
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
