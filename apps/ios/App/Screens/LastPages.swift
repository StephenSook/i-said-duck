import DuckKit
import SwiftUI
import UIKit
import UniformTypeIdentifiers

private struct CardPicture: Transferable {
    let card: Card
    let world: World

    static var transferRepresentation: some TransferRepresentation {
        DataRepresentation(exportedContentType: .png) { item in
            try cardPicture(item.card, world: item.world)
        }
    }
}

struct WriteLastLine: View {
    let shown: Shown
    @Environment(Game.self) private var game
    @Binding var line: LastLine
    @FocusState private var focus: String?
    @AccessibilityFocusState private var spokenFocus: String?

    private var together: Bool { shown.team != nil && line.pickOne != true }
    private var plan: LastLine { line.cardJob(shown.team, pick: line.pickOne == true) }

    private var target: String? {
        guard let field = game.refusal?.field else { return nil }
        if field != "who" { return field }
        if let missing = plan.missingField, missing != "who" { return missing }
        return shown.result == .uncertain ? "seat" : "who"
    }

    @ViewBuilder private func message(_ field: String) -> some View {
        if target == field, let refusal = game.refusal { Fault(why: refusal.why, fix: refusal.fix) }
    }

    @ViewBuilder private func input(_ field: String, _ name: String, _ text: Binding<String>) -> some View {
        let limited = Binding(get: { text.wrappedValue }, set: { value in
            if value.utf16.count <= 60 || value.utf16.count < text.wrappedValue.utf16.count { text.wrappedValue = value }
        })
        SentenceField(name: name, text: limited, field: field, focus: $focus)
            .accessibilityFocused($spokenFocus, equals: field)
            .id(field)
        message(field)
    }

    var body: some View {
        Page(tone: Look.paleSky, maxWidth: 760, refusalTarget: target) {
            CoachTitle(lines: shown.canAssign ? ["Write the", "last line"] : ["Finish with", "these words"]) {
                VStack(alignment: .leading, spacing: 12) {
                    Text(game.room.needsNewCard ? "The card rules changed. Make this card again." : Sentences.cardGuide)
                    if !shown.canAssign {
                        if game.room.needsNewCard { Text(line.text) }
                        Text(Sentences.unassigned(shown.result, shown.reason)).font(.strong)
                    } else if shown.result == .uncertain {
                        Text("\(TableWords.unsure) \(Sentences.chooseJob)").font(.strong)
                    }
                    if let team = shown.team {
                        if together { Text(team.line + ".").font(.strong) }
                        Toggle("Give one player the job instead", isOn: Binding(
                            get: { line.pickOne == true }, set: { line.pickOne = $0 }
                        )).toggleStyle(CheckStyle())
                    }
                    if shown.canAssign && !together && shown.result != .uncertain {
                        input("who", "Who checks it?", $line.who)
                    }
                    if shown.canAssign && !together && !line.leftOpen && (shown.result == .uncertain || line.assignedSeat == nil) {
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
                        if !together { input("withWhat", "With what?", $line.withWhat) }
                        input("when", "When?", $line.when)
                        input("skipIf", together ? "Change this if" : "Skip it if", $line.skipIf)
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
                game.act { room throws(Refusal) in try room.finish(plan) }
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
    @State private var copied = false

    var body: some View {
        Page(tone: Look.night, maxWidth: 760) {
            VStack(alignment: .leading, spacing: 16) {
                Title(text: card.title, size: 48)
                Text(card.text).font(.quote)
                ForEach(card.caption, id: \.self) { Text($0) }
                if let old = card.oldPlan { Text(old) }
                Text(Sentences.counts).font(.strong).accessibilityAddTraits(.isHeader)
                Text(card.habit.stillTrue)
                VStack(alignment: .leading, spacing: 8) {
                    ForEach(card.habit.counts, id: \.name) { count in
                        row(count.name, count.words, count.dates)
                    }
                }
                Text(Sentences.players).font(.strong).accessibilityAddTraits(.isHeader)
                ForEach(card.playerLines(in: game.room.content.world), id: \.self) { Text($0) }
                Text(Sentences.cardGuide).font(.small)
                Text(card.lockLine).font(.small)
                Text(Sentences.madeUp).font(.small)
                VStack(alignment: .leading, spacing: 4) { actions }
                    .buttonStyle(.quiet)
                    .foregroundStyle(Look.deepSky)
                if copied { Text("Copied.").font(.small) }
            }
            .card()
            .lookedOver(by: card.line.assignedSeat)
        } footer: {
            Button("Copy for team chat") {
                UIPasteboard.general.string = card.shareText
                copied = true
                AccessibilityNotification.Announcement("Copied.").post()
            }.buttonStyle(.mainOnNight)
        }
    }

    @ViewBuilder private var actions: some View {
        Button("Start again") { game.startAgain() }
        if let next = game.room.nextPractice(in: game.content) {
            Button("Another team") { game.startAgain(next) }
        }
        ShareLink("Share this card", item: card.shareText)
        if card.shown != nil {
            ShareLink(item: CardPicture(card: card, world: game.room.content.world), preview: SharePreview(card.text)) {
                Text("Share as picture")
            }
        }
        if card.shown != nil && UIPrintInteractionController.isPrintingAvailable {
            PrintCardButton(card: card, world: game.room.content.world)
        }
    }

    private func row(_ name: String, _ words: String, _ dates: String) -> some View {
        let layout = textSize >= .xxLarge ? AnyLayout(VStackLayout(alignment: .leading)) : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: 12))
        return layout {
            Text(name).font(.strong).frame(minWidth: 74, alignment: .leading)
            VStack(alignment: .leading, spacing: 0) {
                Text(words).font(.strong).monospacedDigit()
                Text(dates).font(.small)
            }
        }
        .accessibilityElement(children: .combine)
    }
}
