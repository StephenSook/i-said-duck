import Foundation

private let broken = ContentFault.notComplete("recording")

private func dayIsValid(_ date: String) -> Bool {
    guard date.wholeMatch(of: /[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}/) != nil else { return false }
    let parts = date.split(separator: "-").compactMap { Int($0) }
    return DateComponents(calendar: Calendar(identifier: .gregorian), year: parts[0], month: parts[1], day: parts[2]).isValidDate
}

private struct Header: Decodable, Sendable {
    let madeUp: Bool
    let group, consent, recordedOn, wording, kind: String
    let scene, people: Int
    let sawRoundBefore: Bool
    let later: [Later]?

    struct Later: Decodable, Sendable {
        let madeUp: Bool
        let scene: Int
    }
}

private struct Session: Decodable {
    let madeUp: Bool
    let group, consent: String
    let people: Int
    let rounds: [Part]

    struct Part: Decodable {
        let madeUp, sawRoundBefore: Bool
        let scene: Int
        let recordedOn, wording, kind: String
        let goals: [Mark]
        let answers: [Move]
        let reasons: [LiveShown.Why]
        let feelCount: FeelCount?
    }

    struct Mark: Decodable {
        let who, how, grade: String
        func goal() throws -> Goal {
            switch (who, how, grade) {
            case ("one", "clear-with-ability", "best"): .oneClears
            case ("any", "go-around", "best"): .goAround
            case ("any", "ignore", "best"): .ignore
            default: throw broken
            }
        }
    }

    struct Move: Decodable {
        let answer: Answer
        init(from decoder: Decoder) throws {
            struct Tag: Decodable { let seat: Seat }
            answer = try Answer(seat: Tag(from: decoder).seat, draft: Draft(from: decoder))
        }
    }
}

public struct RecordedResult: Sendable {
    public struct Part: Sendable {
        public let shown: Shown
        public let title, label: String
        public let seen: Bool
        public var reasons: [LiveShown.Why] { shown.reasons }
    }
    public let heading: String
    public let rounds: [Part]
    public let mine: Draft?

    public var comparison: String? {
        let older = rounds.dropLast()
        guard let now = rounds.last?.shown, let before = older.last(where: { $0.shown.kind != .sameWords })?.shown else { return nil }
        let previous = older.last?.shown
        let control = now.kind == .newWords && previous?.kind == .sameWords ? previous : nil
        return jobChange(before.reveal, now.reveal, control: control?.reveal)
    }
}

/// Only the index is needed to choose a group and draw. The answers wait for lock or skip.
public struct Recording: Identifiable, Sendable {
    public static let refusal = "We could not read this recording."
    private let content: Content
    private let header: Header
    private let count: Int
    public let id: Int
    public let round: Round
    public let endsAt: Double
    public var label: String { "\(header.group). Recorded run, \(header.people) people, \(readable(header.recordedOn))." }

    public var places: [Place] { content.places[round.scene.id] ?? [] }

    public static func list(_ base: Content, _ index: Data, released: Data? = nil) throws -> [Self] {
        let content = released.flatMap { try? base.withRecordings($0) } ?? base
        let list = try JSONDecoder().decode([Header].self, from: index)
        return try list.enumerated().compactMap { i, h in
            guard h.madeUp, h.people == Seat.allCases.count, h.group.wholeMatch(of: /Group [1-9][0-9]*/) != nil,
                  dayIsValid(h.consent), dayIsValid(h.recordedOn), h.kind == "first" else { throw broken }
            // Keep the original answer index even when another recording needs a missing scene.
            guard content.scenes.indices.contains(h.scene),
                  (h.later ?? []).allSatisfy({ $0.madeUp && content.scenes.indices.contains($0.scene) }) else { return nil }
            let round = try makeRound(content, h.scene, h.wording, 1)
            return Self(content: content, header: h, count: list.count, id: i, round: round, endsAt: content.scenes[h.scene].roundEndsAt)
        }
    }

    private static func makeRound(_ content: Content, _ scene: Int, _ wording: String, _ number: Int) throws -> Round {
        guard content.scenes.indices.contains(scene), wording.utf16.count <= 200, !words(wording).isEmpty,
              LiveRound.keys(wording).allSatisfy({ $0.utf16.count <= 140 }) else { throw broken }
        let record = content.scenes[scene]
        let notes = Notes(habit: content.habit(record.habitId), spot: record.spot, spotLevel: record.spotLevel)
        return Round(id: "round-\(number)", scene: record.scene, notes: notes, wording: wording)
    }

    public func check(_ draft: Draft) throws(Refusal) {
        try content.check(draft, start: round.scene.start(of: .one), endsAt: endsAt)
    }

    public func play(_ data: Data, mine: Draft?) throws -> RecordedResult {
        if let mine { try check(mine) }
        let sessions = try JSONDecoder().decode([Session].self, from: data)
        guard sessions.count == count, sessions.indices.contains(id) else { throw broken }
        let session = sessions[id]
        guard session.madeUp, session.people == header.people, session.group == header.group, session.consent == header.consent,
              let first = session.rounds.first, first.scene == header.scene, first.wording == header.wording,
              first.kind == header.kind, first.recordedOn == header.recordedOn, first.sawRoundBefore == header.sawRoundBefore
        else { throw broken }
        let rounds = try session.rounds.enumerated().map { i, part in
            try replay(part, i, previous: i == 0 ? nil : session.rounds[i - 1].wording)
        }
        let heading = "\(header.group). \(header.people) people. \(rounds.count) \(rounds.count == 1 ? "round" : "rounds")."
        return RecordedResult(heading: heading, rounds: rounds, mine: mine)
    }

    private func replay(_ part: Session.Part, _ index: Int, previous: String?) throws -> RecordedResult.Part {
        let round = try Self.makeRound(content, part.scene, part.wording, index + 1)
        let kind: Shown.Kind
        switch part.kind {
        case "first" where index == 0: kind = .first
        case "new-words" where index > 0: kind = .newWords
        case "same-words" where index > 0: kind = .sameWords
        default: throw broken
        }
        var title = kind.rawValue
        if let previous {
            guard (words(previous) == words(part.wording)) == (kind == .sameWords) else { throw broken }
            if kind == .newWords { title = whatChanged(in: part.wording, since: previous) }
        }
        let goals = try part.goals.map { try $0.goal() }
        let answers = part.answers.map(\.answer).sorted { $0.seat < $1.seat }
        let keys = LiveRound.keys(part.wording)
        guard part.madeUp, dayIsValid(part.recordedOn), !goals.isEmpty, Set(goals).count == goals.count,
              answers.map(\.seat) == Seat.allCases, Set(part.reasons.map(\.seat)).count == part.reasons.count,
              part.reasons.allSatisfy({ keys.contains($0.reason.word.lowercased()) }) else { throw broken }
        for answer in answers {
            let draft = answer.draft
            try content.check(draft, start: round.scene.start(of: answer.seat), endsAt: content.scenes[part.scene].roundEndsAt)
            guard draft.endLevel == 0, draft.path.allSatisfy(content.world.contains),
                  draft.stamp.map({ Sentences.abilities.contains($0.ability) }) ?? true else { throw broken }
        }
        let shown = Shown(round: round, kind: kind, answers: answers, goals: goals, content: content, reasons: part.reasons, feelCount: part.feelCount)
        return .init(shown: shown, title: title, label: "Recorded run, \(header.people) people, \(readable(part.recordedOn)).",
                     seen: part.sawRoundBefore)
    }
}
