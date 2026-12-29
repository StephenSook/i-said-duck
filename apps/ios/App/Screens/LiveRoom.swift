import DuckKit
import SwiftUI

struct LiveRoom: View {
    let line: RoomLine
    @Environment(\.dynamicTypeSize) private var textSize
    @Environment(\.scenePhase) private var phase
    @Environment(\.dismiss) private var dismiss
    private var player: LiveSeat { line.player }

    var body: some View {
        VStack(spacing: 0) {
            if !textSize.isAccessibilitySize {
                LiveBar(line: line).frame(maxWidth: pageWidth).padding(.horizontal, 16)
            }
            if player.matchEnded || !LiveSeat.mayShow(madeUp: !player.hasMatch, at: .now) {
                Page(tone: Look.sun) {
                    Text("These match rounds are over.").font(.quote)
                } footer: {
                    Button("Try the made-up rounds") { line.leave(); dismiss() }.buttonStyle(.main)
                }
            } else if player.status == .stopped {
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
            } else if line.maps.state == .loading {
                Page(tone: Look.sun) {
                    ProgressView("Getting the map.").frame(maxWidth: .infinity)
                } footer: { EmptyView() }
            } else if line.maps.state == .failed {
                Page(tone: Look.sun) {
                    Text("This app cannot show this map.").font(.quote)
                    Button("Try again") { line.maps.retry() }.buttonStyle(.main)
                    Text("If it fails again, ask the coach to open a new room.")
                } footer: { EmptyView() }
            } else if let seat = player.seat, let view = player.view {
                screen(view, seat: seat)
            } else {
                Page(tone: Look.sun) {
                    ProgressView().frame(maxWidth: .infinity)
                } footer: { EmptyView() }
            }
        }
        .modifier(RoomExtras(player: player.status == .stopped ? nil : player.view?.notice))
        .environment(line)
        .preference(key: RoomActivity.self, value: .live(player.status, failed: player.fault != nil))
        .background(Look.sun.ignoresSafeArea())
        .onChange(of: phase, initial: true) { _, next in
            if next == .background { line.handle(.pause) }
            if next == .active { line.handle(.start) }
        }
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.significantTimeChangeNotification)) { _ in
            if player.hasMatch { line.handle(.tick) }
        }
        .onDisappear { line.handle(.pause) }
    }

    // Keep the drawing's identity until the round changes or the server confirms the lock.
    @ViewBuilder private func screen(_ view: ServerMsg.View, seat: Seat) -> some View {
        switch view {
        case .waiting, .lobby:
            Page(tone: Look.sun, waitingForRoom: true) {
                Head(seat: seat)
                Title(text: "You are seat \(seat.rawValue)")
                Text("Waiting for the coach's words.").font(.quote)
            } footer: { EmptyView() }
        case .drawing(let current, let mine, let reason):
            if let mine {
                if reason == nil {
                    OneWord(round: current.round, busy: line.player.held || line.player.waiting) {
                        line.handle(.submit(.reason(current.round.id, $0)))
                    }.id(current.round.id)
                } else {
                    LockedArrow(round: current.round, seat: mine.seat, draft: mine.draft)
                }
            } else {
                Draw(round: current.round, seat: seat, locked: [], endsAt: current.roundEndsAt, live: line)
                    .id(current.round.id)
            }
        case .guessing(let current, let about, let guess):
            if guess != nil { LockedArrow(round: current.round, seat: seat, draft: nil) }
            else {
                Draw(round: current.round, seat: about, locked: [], endsAt: current.roundEndsAt, live: line, guessing: true)
                    .id(current.round.id)
            }
        case .revealed(let now, let before, let control):
            if let floor = line.maps.current {
                LiveReveal(now: now, before: before, control: control, seat: seat, floor: floor, guess: player.revealGuess).id(now.round.id)
            }
        case .finished(let all, let card, let mine):
            RoomCard(title: "Seat \(seat.rawValue), your line", words: mine.map(readable) ?? all,
                     detail: mine != nil ? "For everyone: \(all)" : nil, feelLine: card.feelLine, seat: seat)
        }
    }
}

struct MapSource: View {
    let madeUp: Bool

    var body: some View {
        if !madeUp { Text("From public match data.").font(.small) }
    }
}

struct RoomCard: View {
    let title, words: String
    var detail, feelLine: String?
    var seat: Seat?

    var body: some View {
        Page(tone: Look.night, maxWidth: 760) {
            VStack(alignment: .leading, spacing: 12) {
                Title(text: title)
                Text(words).font(.quote).fixedSize(horizontal: false, vertical: true)
                if let detail { Text(detail).fixedSize(horizontal: false, vertical: true) }
                if let feelLine { Text(feelLine) }
                Text(Sentences.cardGuide).font(.small)
            }.card().lookedOver(by: seat)
        } footer: { EmptyView() }
    }
}

struct LockedArrow: View {
    let round: Round
    let seat: Seat
    let draft: Draft?
    var locked = true
    @Environment(RoomLine.self) private var live: RoomLine?
    @Environment(Game.self) private var game

    var body: some View {
        Page(tone: Look.sun, maxWidth: 760, waitingForRoom: true) {
            Title(text: locked ? "Locked in" : "Round closed")
            Text("Waiting for the others.").font(.quote)
            if let draft {
                MapPicture(world: live?.maps.map(for: round)?.world ?? game.map(for: round.scene).world,
                           scene: round.scene, spot: round.notes.spot, spotWord: "They set up here",
                           me: seat, arrows: [MapArrow(seat: seat, path: draft.path,
                                                          stamp: draft.stamp, mine: true, hold: draft.hold)])
                    .accessibilityElement().accessibilityLabel("Your own arrow")
                MapSource(madeUp: round.scene.madeUp)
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
    let floor: LiveMap
    let guess: LiveSeat.Guess?
    @Environment(RoomLine.self) private var line
    @State private var table = false
    @State private var position: Double?

    private func earlierFacts(_ shown: LiveShown) -> RevealFacts? {
        line.maps.map(for: shown.round).map { shown.reveal(in: $0) }
    }

    var body: some View {
        let clock = TableModel(content: floor, live: now)
        let facts = now.reveal(in: floor)
        let first = before.flatMap(earlierFacts)
        let same = control.flatMap(earlierFacts)
        let change = first.map { jobChange($0, facts, control: same) }
        Group {
            if table {
                TableScreen(table: clock, solo: false) { table = false }
            } else {
                Page(tone: Look.paleSky) {
                    RevealBoard(now: facts, me: seat, guess: guess, clock: clock, position: $position) {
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
            if let line = facts.feelLine { Text(line) }
            if let original = facts.ourLine { Text(original).font(.small) }
            if let missing = facts.missingLine { Text(missing) }
        }.card()
    }
}

struct OneWord: View {
    let round: Round
    var busy = false
    var allowsFeel = true
    var beforeLock: (skip: () -> Void, back: () -> Void)?
    let submit: (Reason) -> Void
    @State private var word: String?
    @State private var feel: Reason.Feel?

    var body: some View {
        Page(tone: Look.sun, maxWidth: 640) {
            Title(text: beforeLock == nil ? "Locked in" : allowsFeel ? "Lock with a reason" : "One question, then it locks")
            Text("Which word did you act on?").font(.quote)
            Text(readable(round.wording))
            Choice(name: "Word", value: word.map(readable) ?? "Choose a word") {
                ForEach(Array(round.choices.enumerated()), id: \.offset) { _, choice in
                    Button(readable(choice)) { word = choice }
                }
            }
            .disabled(busy)
            if allowsFeel {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Were you sure?").font(.strong).accessibilityAddTraits(.isHeader)
                    ForEach(Reason.Feel.allCases, id: \.self) { choice in
                        Toggle(choice == .sure ? "Sure" : "Guessing", isOn: Binding(
                            get: { feel == choice },
                            set: { feel = $0 ? choice : nil }
                        ))
                    }
                }
                .toggleStyle(CheckStyle())
                .disabled(busy)
            }
            VStack(spacing: 8) {
                reason("I took it this way", "I thought the words meant this.", .took)
                reason("I chose this", "I picked the move myself.", .chose)
            }
            .buttonStyle(.main)
            .disabled(word == nil || busy)
            if let beforeLock {
                Button("Lock without a reason", action: beforeLock.skip).buttonStyle(.quiet)
                Button("Back to my arrow", action: beforeLock.back).buttonStyle(.quiet)
            }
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
        if let word, !busy { submit(Reason(word: word, basis: basis, feel: allowsFeel ? feel : nil)) }
    }
}
