import DuckKit
import SwiftUI
import UIKit

struct WriteLastLine: View {
    let shown: Shown
    @Environment(Game.self) private var game
    @Binding var line: LastLine
    @FocusState private var focus: String?
    @AccessibilityFocusState private var spokenFocus: String?

    private var target: String? {
        guard let field = game.refusal?.field else { return nil }
        if field != "who" { return field }
        if let missing = line.missingField, missing != "who" { return missing }
        return shown.result == .uncertain ? "seat" : "who"
    }

    @ViewBuilder private func message(_ field: String) -> some View {
        if target == field, let refusal = game.refusal { Fault(why: refusal.why, fix: refusal.fix) }
    }

    @ViewBuilder private func input(_ field: String, _ name: String, _ text: Binding<String>) -> some View {
        SentenceField(name: name, text: text, field: field, focus: $focus)
            .accessibilityFocused($spokenFocus, equals: field)
            .id(field)
        message(field)
    }

    var body: some View {
        Page(tone: Look.paleSky, maxWidth: 760, refusalTarget: target) {
            CoachTitle(lines: ["The last", "line"]) {
                VStack(alignment: .leading, spacing: 12) {
                    Text(game.room.needsNewCard ? "The card rules changed. Make this card again." : Sentences.cardGuide)
                    if !shown.canAssign {
                        if game.room.needsNewCard { Text(line.text) }
                        Text(Sentences.leftOpen).font(.strong)
                    } else if shown.result == .uncertain {
                        Text("\(TableWords.unsure) \(Sentences.chooseJob)").font(.strong)
                    } else {
                        input("who", "Who checks it?", $line.who)
                    }
                    if shown.canAssign && !line.leftOpen && (shown.result == .uncertain || line.assignedSeat == nil) {
                        Choice(name: Sentences.whichSeat, value: line.assignedSeat.map { "Seat \($0.rawValue)" } ?? Sentences.chooseSeat) {
                            ForEach(Seat.allCases, id: \.self) { seat in
                                Button("Seat \(seat.rawValue)") { line.who = "Seat \(seat.rawValue)" }
                            }
                        }
                        .focused($focus, equals: "seat")
                        .accessibilityFocused($spokenFocus, equals: "seat")
                        .id("seat")
                        message("seat")
                    }
                    if shown.canAssign {
                        input("withWhat", "With what?", $line.withWhat)
                        input("when", "When?", $line.when)
                        input("skipIf", "Skip it if", $line.skipIf)
                    }
                    if shown.result != .met {
                        Toggle(Sentences.leaveOpen, isOn: $line.leftOpen).toggleStyle(CheckStyle())
                            .focused($focus, equals: "leftOpen")
                            .accessibilityFocused($spokenFocus, equals: "leftOpen")
                            .id("leftOpen")
                        message("leftOpen")
                    }
                    message("phase")
                }
                .card()
            }
            .onChange(of: line) { game.forgetRefusal() }
            Button("Back to the arrows") { game.open(.arrows) }.buttonStyle(.quiet)
        } footer: {
            Button("Make the card") {
                game.act { room throws(Refusal) in try room.finish(line) }
                if let target {
                    focus = target
                    spokenFocus = target
                }
            }.buttonStyle(.main)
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
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 16) { actions }
                    VStack(alignment: .leading, spacing: 4) { actions }
                }
                .buttonStyle(.quiet)
                .foregroundStyle(Look.deepSky)
            }
            .card()
            .lookedOver(by: card.line.assignedSeat)
        } footer: {
            Button("Start again") { game.startAgain() }.buttonStyle(.mainOnNight)
        }
    }

    @ViewBuilder private var actions: some View {
        ShareLink("Share this card", item: card.shareText)
        if card.shown != nil && UIPrintInteractionController.isPrintingAvailable {
            PrintCardButton(card: card, world: game.content.world)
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
