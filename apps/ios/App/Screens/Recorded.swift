import DuckKit
import SwiftUI

func recordingFile(_ name: String) throws -> Data {
    #if DEBUG
    let key = name == "recordings" ? "DUCK_TEST_INDEX" : "DUCK_TEST_ANSWERS"
    if let text = ProcessInfo.processInfo.environment[key] { return Data(text.utf8) }
    #endif
    guard let url = Bundle.main.url(forResource: name, withExtension: "json") else { throw ContentFault.notComplete(name) }
    return try Data(contentsOf: url)
}

struct RecordingChoices: View {
    let runs: [Recording]?
    @State private var selected: Recording?

    var body: some View {
        if let runs {
            if !runs.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Choose a recording").font(.strong).accessibilityAddTraits(.isHeader)
                    ForEach(runs) { run in
                        Button("\(run.label) \"\(run.round.wording)\"") { selected = run }.buttonStyle(.quiet)
                    }
                }
                .fullScreenCover(item: $selected) { run in
                    PlayRecording(run: run).font(.body17).foregroundStyle(Look.ink).tint(Look.ink)
                }
            }
        } else { Text(Recording.refusal) }
    }
}

private struct PlayRecording: View {
    let run: Recording
    @Environment(\.dismiss) private var dismiss
    @Environment(Game.self) private var game
    @State private var loading = false
    @State private var result: Result<RecordedResult, Error>?

    var body: some View {
        if let result {
            Page(tone: Look.paleSky, maxWidth: 760) {
                switch result {
                case .failure: Text(Recording.refusal)
                case .success(let session):
                    Text(session.heading).font(.quote).accessibilityAddTraits(.isHeader)
                    if session.rounds.count > 1, let first = session.rounds.first, let last = session.rounds.last {
                        Text(jobChange(first.shown.reveal, last.shown.reveal)).font(.quote)
                    }
                    ForEach(session.rounds, id: \.shown.id) { part in
                        picture(part)
                        if part.shown.kind == .first {
                            if let draft = session.mine { visitor(draft) }
                            else { Text("You skipped this one.") }
                            if session.rounds.count > 1 {
                                Text("They tried again").font(.quote).accessibilityAddTraits(.isHeader)
                            }
                        }
                    }
                }
            } footer: {
                Button("Back") { dismiss() }.buttonStyle(.main)
            }
            .onAppear { AccessibilityNotification.ScreenChanged().post() }
        } else if loading {
            ProgressView()
        } else {
            Draw(round: run.round, seat: .one, locked: [], endsAt: run.endsAt, recording: run) { draft in
                loading = true
                Task {
                    result = await Task.detached { [run] in
                        Result { try run.play(recordingFile("recorded-answers"), mine: draft) }
                    }.value
                }
            }
        }
    }

    private func picture(_ part: RecordedResult.Part) -> some View {
        let shown = part.shown
        let facts = shown.reveal
        let line = facts.countLine ?? facts.headline(alone: false)
        return VStack(alignment: .leading, spacing: 8) {
            Text(part.title).font(.button).accessibilityAddTraits(.isHeader)
            Text(part.label).font(.small)
            Text("\"\(shown.round.wording)\"").font(.quote)
            ShownMap(shown: facts)
            Text(facts.title).font(.strong)
            if let call = facts.callLine { Text(call) }
            Text(line)
            if facts.showVerdict && line != facts.goalLine { Text(facts.goalLine) }
            if part.seen { Text("They saw this round before.") }
            if !part.reasons.isEmpty { Text(Sentences.playersSaid).font(.strong) }
            ForEach(part.reasons, id: \.seat) { choice in
                let why = choice.reason.basis == .took ? "I took it this way" : "I chose this"
                Text("Seat \(choice.seat.rawValue), \"\(choice.reason.word)\". \(why).").font(.small)
            }
        }
        .card()
        .accessibilityElement(children: .contain)
    }

    private func visitor(_ draft: Draft) -> some View {
        let arrow = MapArrow(seat: .one, path: draft.path, stamp: draft.stamp, mine: true, hold: draft.hold)
        let place = draft.path.last.map { game.content.world.nearestPlace(to: $0) } ?? ""
        let spoken = draft.hold ? "You stay here." : "You end near \(place)."
        return VStack(alignment: .leading, spacing: 8) {
            Text("You").font(.button).accessibilityAddTraits(.isHeader)
            MapPicture(world: game.content.world, scene: run.round.scene, spot: run.round.notes.spot,
                       spotWord: "They set up here", me: .one, arrows: [arrow])
                .accessibilityElement()
                .accessibilityLabel("Your arrow. \(spoken)")
                .accessibilityAddTraits(.isImage)
        }
        .card()
    }
}
