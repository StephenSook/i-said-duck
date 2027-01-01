import DuckKit
import NearbyKit
import SwiftUI
import UIKit
import UniformTypeIdentifiers

private struct CardPicture: Transferable {
    let card: CardSheet
    let world: World

    static var transferRepresentation: some TransferRepresentation {
        DataRepresentation(exportedContentType: .png) { item in
            try cardPicture(item.card, world: item.world)
        }
    }
}

struct WriteLastLine: View {
    let shown: Shown?
    @Environment(Game.self) private var game
    @Binding var line: LastLine
    var nearbyFinish: ((LastLine) throws -> Void)?
    var nearbyBack: (() -> Void)?
    var emptyTitle = "Nobody answered."
    var fault: Refusal?
    @State private var nearbyFault: Refusal?
    private var refusal: Refusal? { nearbyFinish == nil ? game.refusal : nearbyFault }
    private var redo: Bool { nearbyFinish == nil && game.room.needsNewCard }
    var online: RevealFacts?
    var busy = false
    private var result: GoalResult? { online?.result ?? shown?.result }
    private var team: TeamPlan? { online?.team ?? shown?.team }
    private var reason: String? {
        if let online { return online.arrows.isEmpty ? emptyTitle : online.finishReason }
        return shown == nil ? emptyTitle : shown?.reason
    }
    private var canAssign: Bool { online?.canAssign ?? (shown?.canAssign == true) }
    private var seats: [Seat] { online?.arrows.map(\.seat) ?? (nearbyFinish == nil ? Seat.allCases : shown?.answers.map(\.seat) ?? []) }
    @FocusState private var focus: String?
    @AccessibilityFocusState private var spokenFocus: String?

    private var together: Bool { team != nil && line.pickOne != true }
    private var plan: LastLine { line.cardJob(team, pick: line.pickOne == true) }

    private var target: String? {
        guard let field = refusal?.field else { return nil }
        if field != "who" { return field }
        if let missing = plan.missingField, missing != "who" { return missing }
        return result == .uncertain ? "seat" : "who"
    }

    @ViewBuilder private func message(_ field: String) -> some View {
        if target == field, let refusal { Fault(why: refusal.why, fix: refusal.fix) }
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
            CoachTitle(lines: canAssign ? ["Write the", "last line"] : ["Finish with", "these words"]) {
                VStack(alignment: .leading, spacing: 12) {
                    Text(redo ? "The card rules changed. Make this card again." : Sentences.cardGuide)
                    if !canAssign {
                        if redo { Text(line.text) }
                        Text(Sentences.unassigned(result ?? .missed, reason)).font(.strong)
                    } else if result == .uncertain {
                        Text("\(reason ?? TableWords.unsure) \(Sentences.chooseJob)").font(.strong)
                    }
                    if let team {
                        if together { Text(team.line + ".").font(.strong) }
                        Toggle("Give one player the job instead", isOn: Binding(
                            get: { line.pickOne == true }, set: { line.pickOne = $0 }
                        )).toggleStyle(CheckStyle())
                    }
                    if canAssign && !together && result != .uncertain {
                        input("who", "Who checks it?", $line.who)
                    }
                    if canAssign && !together && !line.leftOpen && (result == .uncertain || line.assignedSeat == nil) {
                        Choice(name: Sentences.whichSeat, value: line.assignedSeat.map { "Seat \($0.rawValue)" } ?? Sentences.chooseSeat) {
                            ForEach(seats, id: \.self) { seat in
                                Button("Seat \(seat.rawValue)") { line.who = "Seat \(seat.rawValue)" }
                            }
                        }
                        .focused($focus, equals: "seat")
                        .accessibilityFocused($spokenFocus, equals: "seat")
                        .id("seat")
                        message("seat")
                    }
                    if canAssign {
                        if !together { input("withWhat", "With what?", $line.withWhat) }
                        input("when", "When?", $line.when)
                        input("skipIf", together ? "Change this if" : "Skip it if", $line.skipIf)
                    }
                    if result != .met {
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
            // A room answers later than the press.
            .onChange(of: fault) {
                nearbyFault = fault
                if let target { focus = target; spokenFocus = target }
            }
            .onChange(of: line) {
                if nearbyFinish != nil { nearbyFault = nil } else { game.forgetRefusal() }
            }
            Button("Back to the arrows") {
                if let nearbyBack { nearbyBack() } else { game.open(.arrows) }
            }.buttonStyle(.quiet)
        } footer: {
            Button("Make the card") {
                if let nearbyFinish {
                    do { try nearbyFinish(plan) }
                    catch let fault as Refusal { nearbyFault = fault }
                    catch { nearbyFault = Refusal(field: "phase", why: "This did not work.", fix: "Check the round and try again.") }
                } else {
                    game.act { room throws(Refusal) in try room.finish(plan) }
                }
                if let target {
                    focus = target
                    spokenFocus = target
                }
            }.buttonStyle(.main).disabled(busy)
        }
    }
}

struct CardPage: View {
    private let card: CardSheet
    private let seat: Seat?
    private let nearby: Bool
    private var mine: String?
    @Environment(\.nearbyBar) private var nearbyBar
    @State private var confirmingClose = false
    @Environment(\.dismiss) private var dismiss

    init(card: Card, world: World) {
        self.card = CardSheet(card, world: world)
        seat = card.line.assignedSeat
        nearby = false
    }

    init(nearby card: CardSheet, mine: String? = nil) {
        self.mine = mine
        self.card = card
        seat = nil
        nearby = true
    }

    private var world: World { game.room.content.world }

    @Environment(Game.self) private var game
    @Environment(\.dynamicTypeSize) private var textSize
    @State private var copied = false

    var body: some View {
        Page(tone: Look.night, maxWidth: 760) {
            VStack(alignment: .leading, spacing: 16) {
                if let mine {
                    if !mine.isEmpty { Text(mine).font(.quote).accessibilityAddTraits(.isHeader) }
                } else {
                    Title(text: nearby ? "Read this out loud." : card.title, size: 48)
                    if nearby { Text(card.title).font(.strong) }
                }
                Text(card.text).font(.quote)
                ForEach(card.caption, id: \.self) { Text($0).fixedSize(horizontal: false, vertical: true) }
                Text(Sentences.counts).font(.strong).accessibilityAddTraits(.isHeader)
                Text(card.habit.stillTrue)
                VStack(alignment: .leading, spacing: 8) {
                    ForEach(card.habit.counts, id: \.name) { count in
                        row(count.name, count.words, count.dates)
                    }
                }
                if !card.playerLines.isEmpty {
                    Text(Sentences.players).font(.strong).accessibilityAddTraits(.isHeader)
                    ForEach(card.playerLines, id: \.self) { Text($0) }
                }
                Text(Sentences.cardGuide).font(.small)
                if let lock = card.lockLine { Text(lock).font(.small) }
                Text(Sentences.madeUp).font(.small)
                VStack(alignment: .leading, spacing: 4) { actions }
                    .buttonStyle(.quiet)
                    .foregroundStyle(Look.deepSky)
                if copied { Text("Copied.").font(.small) }
            }
            .card()
            .lookedOver(by: seat)
        } footer: {
            Button("Copy for team chat") {
                UIPasteboard.general.string = card.shareText
                copied = true
                AccessibilityNotification.Announcement("Copied.").post()
            }.buttonStyle(.mainOnNight)
        }
    }

    @ViewBuilder private var actions: some View {
        if nearby {
            if mine == nil {
                Button("Done") {
                    if nearbyBar?.desk?.shouldConfirmClose == true { confirmingClose = true }
                    else { dismiss() }
                }
                .alert("Some phones do not have the last line yet.", isPresented: $confirmingClose) {
                    Button("Keep open", role: .cancel) {}
                    Button("Close anyway", role: .destructive) { dismiss() }
                }
            }
        } else {
            Button("Start again") { game.startAgain() }
            if let next = game.room.nextPractice(in: game.content) {
                Button("Another team") { game.startAgain(next) }
            }
        }
        ShareLink("Share this card", item: card.shareText)
        if nearby || card.shown != nil {
            ShareLink(item: CardPicture(card: card, world: world), preview: SharePreview(card.text)) {
                Text("Share as picture")
            }
        }
        if (nearby || card.shown != nil) && UIPrintInteractionController.isPrintingAvailable {
            PrintCardButton(card: card, world: world)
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
