import DuckKit
import SwiftUI

struct LiveRoom: View {
    let line: RoomLine
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var phase
    @Environment(Game.self) private var game
    private var player: LiveSeat { line.player }

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                VStack(alignment: .leading, spacing: 0) {
                    Text("Live room").font(.strong)
                    Text(status).font(.small)
                }
                Spacer()
                Button("Leave room") { dismiss() }.buttonStyle(.quiet)
            }
            .frame(maxWidth: pageWidth).padding(.horizontal, 16)
            if let notice = line.keyNotice { Text(notice).font(.small) }
            if let fault = player.fault, player.status != .stopped {
                Fault(why: fault.why, fix: fault.fix)
            }
            if player.status == .stopped {
                Page(tone: Look.sun) {
                    if let fault = player.fault { Fault(why: fault.why, fix: fault.fix) }
                    Drawn("loose_plug").aspectRatio(950 / 410, contentMode: .fit).frame(maxWidth: 320)
                } footer: { EmptyView() }
            } else if let seat = player.seat, let view = player.view {
                screen(view, seat: seat)
            } else {
                Spacer()
                ProgressView()
                Spacer()
            }
        }
        .background(Look.sun.ignoresSafeArea())
        .onChange(of: phase, initial: true) { _, next in
            if next == .background { line.handle(.pause) }
            if next == .active { line.handle(.start) }
        }
        .onDisappear { line.handle(.pause) }
    }

    private var status: String {
        if player.held { return "Reconnecting. Will send when back." }
        if player.waiting { return "Sending" }
        switch player.status {
        case .online: return "Connected"
        case .joining: return player.seat == nil ? "Joining" : "Reconnecting"
        case .retrying, .paused: return "Reconnecting"
        case .stopped: return "Disconnected"
        case .finished: return "Finished"
        }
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
        case .revealed(let now, _, _):
            LiveReveal(now: now, seat: seat).id(now.round.id)
        case .finished(let all, _, let mine):
            Page(tone: Look.night, maxWidth: 760) {
                VStack(alignment: .leading, spacing: 12) {
                    Title(text: "Seat \(seat.rawValue), your line")
                    Text(mine ?? all).font(.quote)
                    if mine != nil { Text("For everyone: \(all)") }
                    Text("For the day before. Players may not bring it into an official match.").font(.small)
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
                           me: mine.seat, arrows: [mine.mapArrow(me: mine.seat)])
                    .accessibilityElement().accessibilityLabel("Your own arrow")
            }
            Text(round.wording)
        } footer: { EmptyView() }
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
            Text(current.round.wording)
            Choice(name: "Word", value: word ?? "Choose a word") {
                ForEach(Array(current.choices.enumerated()), id: \.offset) { _, choice in
                    Button(choice) { word = choice }
                }
            }
            VStack(spacing: 8) {
                Button("I took it this way") { say(.took) }
                Button("I chose this") { say(.chose) }
            }
            .buttonStyle(.main)
            .disabled(word == nil || line.player.held || line.player.waiting)
        } footer: { EmptyView() }
    }

    private func say(_ basis: Reason.Basis) {
        if let word { line.handle(.submit(.reason(current.round.id, Reason(word: word, basis: basis)))) }
    }
}

private extension LiveAnswer {
    func mapArrow(me: Seat) -> MapArrow {
        MapArrow(seat: seat, path: draft.path, stamp: draft.stamp, mine: seat == me, hold: draft.hold)
    }
}

private struct LiveReveal: View {
    let now: LiveShown
    let seat: Seat
    @Environment(Game.self) private var game

    var body: some View {
        let missing = now.missing.map { "seat \($0.rawValue)" }.joined(separator: ", ")
        let arrows = now.answers.compactMap { game.content.arrow(seat: $0.seat, draft: $0.draft) }
        Page(tone: Look.paleSky) {
            Title(text: arrows.isEmpty ? "Nobody answered" : arrows.count == 1 ? "One arrow" : "\(arrows.count) arrows")
            SideBySide {
                VStack(alignment: .leading, spacing: 12) {
                    MapPicture(world: game.content.world, scene: now.round.scene, spot: now.round.notes.spot,
                               spotWord: "They set up here", me: seat, arrows: now.answers.map { $0.mapArrow(me: seat) },
                               missing: now.missing)
                        .accessibilityHidden(true)
                    Text(now.round.wording).font(.strong)
                }.card()
            } right: {
                VStack(alignment: .leading, spacing: 8) {
                    if !arrows.isEmpty { Text(now.reading.goalLine).font(.quote) }
                    ArrowTable(arrows: arrows, missing: missing.isEmpty ? nil : "No answer from \(missing).")
                    ForEach(now.reasons, id: \.seat) { choice in
                        let why = choice.reason.basis == .took ? "I took it this way" : "I chose this"
                        Text("Seat \(choice.seat.rawValue), \"\(choice.reason.word)\". \(why).")
                    }
                }.card()
            }
        } footer: { EmptyView() }
    }
}
