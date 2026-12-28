import DuckKit
import SwiftUI

struct LiveRoom: View {
    let line: RoomLine
    @Environment(\.dynamicTypeSize) private var textSize
    @Environment(\.scenePhase) private var phase
    @Environment(Game.self) private var game
    private var player: LiveSeat { line.player }

    var body: some View {
        VStack(spacing: 0) {
            if !textSize.isAccessibilitySize {
                LiveBar(line: line).frame(maxWidth: pageWidth).padding(.horizontal, 16)
            }
            if player.status == .stopped {
                Page(tone: Look.sun) {
                    if player.canRejoin {
                        Text("Could not read the room.").font(.strong)
                    } else if let fault = player.fault {
                        Fault(why: readable(fault.why), fix: readable(fault.fix))
                    }
                    Drawn("loose_plug").aspectRatio(950 / 410, contentMode: .fit).frame(maxWidth: 320)
                } footer: {
                    if player.canRejoin { Button("Join again") { line.handle(.rejoin) }.buttonStyle(.main) }
                }
            } else if let seat = player.seat, let view = player.display(in: game.content) {
                screen(view, seat: seat)
            } else {
                Page(tone: Look.sun) {
                    ProgressView().frame(maxWidth: .infinity)
                } footer: { EmptyView() }
            }
        }
        .environment(line)
        .background(Look.sun.ignoresSafeArea())
        .onChange(of: phase, initial: true) { _, next in
            if next == .background { line.handle(.pause) }
            if next == .active { line.handle(.start) }
        }
        .onDisappear { line.handle(.pause) }
    }

    // Keep the drawing's identity until the round changes or the server confirms the lock.
    @ViewBuilder private func screen(_ view: ServerMsg.View, seat: Seat) -> some View {
        switch view {
        case .waiting, .lobby:
            Page(tone: Look.sun) {
                Head(seat: seat)
                Title(text: "You are seat \(seat.rawValue)")
                Text("Waiting for the coach's words.").font(.quote)
            } footer: { EmptyView() }
        case .drawing(let current, let mine, let reason):
            if let mine {
                if reason == nil {
                    OneWord(line: line, current: current).id(current.round.id)
                } else {
                    locked(current.round, mine: mine)
                }
            } else {
                Draw(round: current.round, seat: seat, locked: [], endsAt: current.roundEndsAt, live: line)
                    .id(current.round.id)
            }
        case .guessing(let current, let about, let guess):
            if guess != nil { locked(current.round, mine: nil) }
            else {
                Draw(round: current.round, seat: about, locked: [], endsAt: current.roundEndsAt, live: line, guessing: true)
                    .id(current.round.id)
            }
        case .revealed(let now, let before, let control):
            LiveReveal(now: now, before: before, control: control, seat: seat).id(now.round.id)
        case .finished(let all, _, let mine):
            Page(tone: Look.night, maxWidth: 760) {
                VStack(alignment: .leading, spacing: 12) {
                    Title(text: "Seat \(seat.rawValue), your line")
                    Text(mine.map(readable) ?? all).font(.quote).fixedSize(horizontal: false, vertical: true)
                    if mine != nil { Text("For everyone: \(all)").fixedSize(horizontal: false, vertical: true) }
                    Text(Sentences.cardGuide).font(.small)
                }.card().lookedOver(by: seat)
            } footer: { EmptyView() }
        }
    }

    private func locked(_ round: Round, mine: LiveAnswer?) -> some View {
        Page(tone: Look.sun, maxWidth: 760) {
            Title(text: "Locked in")
            Text("Waiting for the others.").font(.quote)
            if let mine {
                MapPicture(world: game.content.world, scene: round.scene, spot: round.notes.spot, spotWord: "They set up here",
                           me: mine.seat, arrows: [MapArrow(seat: mine.seat, path: mine.draft.path,
                                                          stamp: mine.draft.stamp, mine: true, hold: mine.draft.hold)])
                    .accessibilityElement().accessibilityLabel("Your own arrow")
            }
            Text(readable(round.wording))
        } footer: { EmptyView() }
    }
}

struct LiveBar: View {
    let line: RoomLine
    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var textSize

    var body: some View {
        let large = textSize.isAccessibilitySize
        let layout = large ? AnyLayout(VStackLayout(alignment: .leading)) : AnyLayout(HStackLayout())
        VStack(alignment: .leading, spacing: 4) {
            layout {
                VStack(alignment: .leading, spacing: 0) {
                    Text("Live room").font(.strong)
                    Text(line.player.statusText).font(.small)
                }
                if !large { Spacer() }
                Button("Leave room") {
                    line.leave()
                    dismiss()
                }.buttonStyle(.quiet)
            }
            if let fault = line.player.fault, line.player.status != .stopped {
                Fault(why: readable(fault.why), fix: readable(fault.fix))
            }
        }
    }
}

private struct LiveReveal: View {
    let now: LiveShown
    let before, control: LiveShown?
    let seat: Seat
    @Environment(Game.self) private var game
    @State private var table = false
    @State private var position: Double?

    var body: some View {
        let clock = TableModel(content: game.content, live: now)
        let facts = now.reveal(in: game.content)
        let first = before?.reveal(in: game.content)
        let same = control?.reveal(in: game.content)
        let change = first.map { jobChange($0, facts, control: same) }
        Group {
            if table {
                TableScreen(table: clock, solo: false) { table = false }
            } else {
                Page(tone: Look.paleSky) {
                    RevealBoard(now: facts, me: seat, reasons: now.reasons, clock: clock, position: $position) {
                        // The arrows are drawn by now, so they do not draw themselves again on the way back.
                        Button(TableWords.open) { position = position ?? clock.end; table = true }.buttonStyle(.quiet)
                    }
                    if let change, let first {
                        Text(change).font(.quote)
                        earlier("Before", first)
                        if let same { earlier("Same words again", same) }
                    }
                } footer: { EmptyView() }
            }
        }
        .onChange(of: [now.coachReading, before?.coachReading, control?.coachReading]) { old, new in
            let update = facts.caption.isEmpty ? "Our reading. " + facts.title : facts.caption.joined(separator: " ")
            AccessibilityNotification.Announcement(old.first == new.first ? change ?? update : update).post()
        }
    }

    private func earlier(_ label: String, _ facts: RevealFacts) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("\(label). \"\(readable(facts.round.wording))\"").font(.strong).accessibilityAddTraits(.isHeader)
            ShownMap(shown: facts, me: seat)
            if let original = facts.ourLine { Text(original).font(.small) }
            if let missing = facts.missingLine { Text(missing) }
        }.card()
    }
}

private struct OneWord: View {
    let line: RoomLine
    let current: LiveRound
    @State private var word: String?

    var body: some View {
        Page(tone: Look.sun, maxWidth: 640) {
            Title(text: "Locked in")
            Text("Which word did you act on?").font(.quote)
            Text(readable(current.round.wording))
            Choice(name: "Word", value: word.map(readable) ?? "Choose a word") {
                ForEach(Array(current.choices.enumerated()), id: \.offset) { _, choice in
                    Button(readable(choice)) { word = choice }
                }
            }
            VStack(spacing: 8) {
                reason("I took it this way", "I thought the words meant this.", .took)
                reason("I chose this", "I picked the move myself.", .chose)
            }
            .buttonStyle(.main)
            .disabled(word == nil || line.player.held || line.player.waiting)
        } footer: { EmptyView() }
    }

    private func reason(_ title: String, _ detail: String, _ basis: Reason.Basis) -> some View {
        Button {
            say(basis)
        } label: {
            VStack {
                Text(title)
                Text(detail).font(.small)
            }
        }
        .accessibilityLabel(title)
        .accessibilityValue(detail)
    }

    private func say(_ basis: Reason.Basis) {
        if let word { line.handle(.submit(.reason(current.round.id, Reason(word: word, basis: basis)))) }
    }
}
