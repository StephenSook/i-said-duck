import Foundation

public extension Goal {
    var fields: [String: String] {
        let how = switch self {
        case .oneClears: "clear-with-ability"
        case .goAround: "go-around"
        case .ignore: "ignore"
        }
        return ["how": how, "who": self == .oneClears ? "one" : "any", "grade": "best"]
    }
}

public enum CoachAction: Encodable, Equatable, Sendable {
    case pick(String), seal(String, String, [Goal]), reveal(String), next(String), finish(String, LastLine)

    case readRound(String, CoachReading?), newCode(Seat)

    private enum Key: CodingKey { case type, seat, habitId, roundId, wording, goals, coachReading, who, withWhat, when, skipIf, leftOpen }

    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: Key.self)
        func header(_ type: String, _ id: String) throws {
            try c.encode(type, forKey: .type)
            try c.encode(id, forKey: .roundId)
        }
        switch self {
        case .newCode(let seat):
            try c.encode("new-code", forKey: .type)
            try c.encode(seat, forKey: .seat)
        case .pick(let habit):
            try c.encode("pick", forKey: .type)
            try c.encode(habit, forKey: .habitId)
        case .seal(let id, let wording, let goals):
            try header("seal", id)
            try c.encode(wording, forKey: .wording)
            try c.encode(goals.map(\.fields), forKey: .goals)
        case .reveal(let id): try header("reveal", id)
        case .next(let id): try header("next", id)
        case .readRound(let id, let choice):
            try header("coach-reading", id)
            switch choice {
            case .seats(let seats): try c.encode(seats, forKey: .coachReading)
            case .unsure: try c.encode("unsure", forKey: .coachReading)
            case nil: try c.encodeNil(forKey: .coachReading)
            }
        case .finish(let id, let line):
            try header("finish", id)
            try c.encode(line.who, forKey: .who)
            try c.encode(line.withWhat, forKey: .withWhat)
            try c.encode(line.when, forKey: .when)
            try c.encode(line.skipIf, forKey: .skipIf)
            try c.encode(line.leftOpen, forKey: .leftOpen)
        }
    }
}

public enum CoachPage: Sendable {
    case lobby([ServerMsg.Place], [Choice])
    case writing(Round, LiveShown?)
    case waiting(Round, locked: Int, said: Int, revealFrom: Date, lockLine: String?)

    public struct Choice: Codable, Identifiable, Sendable {
        public let id, team, map, side, ability: String
        public let early: Count
    }

    /// The room keeps the real time. A slow phone clock must not hold the button longer than the 30 seconds.
    func opening(after old: CoachPage?, at now: Date) -> CoachPage {
        guard case .waiting(let round, let locked, let said, let from, let lockLine) = self else { return self }
        var opens = min(from, now.addingTimeInterval(30))
        if case .waiting(let same, _, _, let earlier, _) = old, same.id == round.id { opens = min(opens, earlier) }
        return .waiting(round, locked: locked, said: said, revealFrom: opens, lockLine: lockLine)
    }

    func includesMatch(packed: Set<String>) -> Bool {
        switch self {
        case .lobby(_, let choices): choices.contains { !packed.contains($0.map) }
        case .writing(let round, let before): !round.scene.madeUp || before?.round.scene.madeUp == false
        case .waiting(let round, _, _, _, _): !round.scene.madeUp
        }
    }
}

extension CoachAction {
    /// Another person's news may come first. The coach waits for the page that answers their own message.
    func answered(by page: CoachPage) -> Bool {
        switch (self, page) {
        case (.pick(let id), .writing(let round, _)): round.notes.habitId == id
        case (.pick, .lobby), (.seal, .writing): false
        default: true
        }
    }

    func fits(_ page: CoachPage?, _ view: ServerMsg.View?, habits: [CoachPage.Choice]? = nil, at now: Date) -> Bool {
        switch (self, page, view) {
        case (.newCode, _, _): true
        case (.pick(let id), .lobby(_, let choices), _): choices.contains { $0.id == id }
        case (.pick(let id), .writing(let round, _), _): round.notes.habitId != id && habits?.contains { $0.id == id } == true
        case (.seal(let id, _, let goals), .writing(let round, _), _): id == round.id && !goals.isEmpty
        case (.reveal(let id), .waiting(let round, let locked, _, let from, _), _):
            id == round.id && (locked == Seat.allCases.count || now >= from)
        case (.readRound(let id, let choice), _, .revealed(let shown, _, _)):
            id == shown.round.id && !shown.answers.isEmpty && (choice?.clears ?? []).allSatisfy { !shown.missing.contains($0) }
        case (.next(let id), _, .revealed(let shown, _, _)), (.finish(let id, _), _, .revealed(let shown, _, _)):
            id == shown.round.id
        default: false
        }
    }
}

public struct NewCode: Decodable, Equatable, Sendable, CustomStringConvertible {
    public let seat: Seat
    public let code: String
    public var description: String { "New code for seat \(seat.rawValue)" }
}

private struct SealedGoal: Decodable {
    let how, who: String

    var say: String {
        switch (how, who) {
        case ("clear-with-ability", "one"): Goal.oneClears.rawValue
        case ("go-around", "any"): Goal.goAround.rawValue
        case ("ignore", "any"): Goal.ignore.rawValue
        default: how
        }
    }
}

private func sealCode(_ hash: String?) -> String? {
    guard let hash, hash.range(of: #"^[0-9a-fA-F]{64}$"#, options: .regularExpression) != nil,
          var value = UInt64(hash.prefix(12), radix: 16) else { return nil }
    let alphabet = Array("23456789ABCDEFGHJKMNPQRSTUVWXYZ")
    var code = ""
    for _ in 0..<8 {
        code = String(alphabet[Int(value % UInt64(alphabet.count))]) + code
        value /= UInt64(alphabet.count)
    }
    return String(code.prefix(4)) + " " + String(code.suffix(4))
}

private func lockLine(sealedAt: String?, sealHash: String?, goals: [SealedGoal]) -> String? {
    guard let sealedAt, !goals.isEmpty,
          let date = try? Date(sealedAt, strategy: .iso8601.year().month().day().time(includingFractionalSeconds: true).timeZone(separator: .colon))
    else { return nil }
    let clock = DateFormatter()
    clock.locale = Locale(identifier: "en_US_POSIX")
    clock.dateFormat = "h:mm a"
    let code = sealCode(sealHash).map { " Code \($0)" } ?? ""
    return "Locked at \(clock.string(from: date)), before anyone drew: \(goals.map(\.say).joined(separator: ". ")).\(code)"
}

// Only a coach connection can decode these pages. Shared results use the player decoder.
struct CoachReply: Decodable {
    let event: LiveSeat.Event?
    private enum Key: CodingKey {
        case type, role, token, roomId, view, phase, seats, habits, roundId, scene, notes, before, round, lockedCount, reasonCount, revealFrom
        case goals, sealedAt, sealHash
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Key.self)
        let invalid = CocoaError(.fileReadCorruptFile)
        switch try c.decode(String.self, forKey: .type) {
        case "welcome":
            guard try c.decode(String.self, forKey: .role) == "coach" else { throw invalid }
            event = .coachWelcome(try c.decode(String.self, forKey: .token))
        case "new-code":
            guard !c.contains(.roomId) else { event = nil; return }
            event = .newCode(try NewCode(from: decoder))
        case "refused": event = .message(.refused(try Refusal(from: decoder)))
        case "view":
            let v = try c.nestedContainer(keyedBy: Key.self, forKey: .view)
            let phase = try v.decode(String.self, forKey: .phase)
            let choices = try v.decodeIfPresent([CoachPage.Choice].self, forKey: .habits)
            if let choices, Set(choices.map(\.id)).count != choices.count { throw invalid }
            switch phase {
            case "lobby":
                let seats = try v.decode([ServerMsg.Place].self, forKey: .seats)
                guard let choices, seats.map(\.seat).sorted() == Seat.allCases,
                      seats.allSatisfy({ !$0.joined || $0.code == nil }) else { throw invalid }
                event = .coachView(.lobby(seats, choices), Set(seats.filter(\.joined).map(\.seat)), choices)
            case "writing":
                let seats = try v.decodeIfPresent([Seat].self, forKey: .seats)
                if let seats, Set(seats).count != seats.count { throw invalid }
                let scene = try v.decode(PublicScene.self, forKey: .scene)
                let notes = try v.decode(Notes.self, forKey: .notes)
                guard scene.players.compactMap(\.seat).sorted() == Seat.allCases, scene.players.count <= 10,
                      scene.players.allSatisfy({ validPoint($0.at) && validLevel($0.level ?? 0) }),
                      (3...512).contains(notes.spot.count), notes.spot.allSatisfy(validPoint) else { throw invalid }
                let round = Round(id: try v.decode(String.self, forKey: .roundId), scene: scene, notes: notes, wording: "")
                event = .coachView(.writing(round, try v.decode(LiveShown?.self, forKey: .before)), seats.map { Set($0) }, choices)
            case "coach-waiting":
                let round = try v.decode(LiveRound.self, forKey: .round)
                let locked = try v.decode(Int.self, forKey: .lockedCount)
                let said = try v.decode(Int.self, forKey: .reasonCount)
                let date = try v.decode(String.self, forKey: .revealFrom)
                guard (0...5).contains(locked), (0...locked).contains(said) else { throw invalid }
                let from = try Date(date, strategy: .iso8601.year().month().day().time(includingFractionalSeconds: true).timeZone(separator: .colon))
                let sealed = try v.nestedContainer(keyedBy: Key.self, forKey: .round)
                let sealedAt = try sealed.decodeIfPresent(String.self, forKey: .sealedAt)
                let sealHash = try sealed.decodeIfPresent(String.self, forKey: .sealHash)
                let goals = try v.decodeIfPresent([SealedGoal].self, forKey: .goals) ?? []
                let lockLine = lockLine(sealedAt: sealedAt, sealHash: sealHash, goals: goals)
                event = .coachView(.waiting(round.round, locked: locked, said: said, revealFrom: from, lockLine: lockLine), nil, nil)
            case "revealed", "finished": event = .message(try ServerMsg(from: decoder))
            default: throw invalid
            }
        default: event = nil
        }
    }
}

extension RevealFacts {
    public var suggestedLine: LastLine {
        if team != nil { return LastLine(withWhat: "a drone", when: "when we go in", skipIf: "they move it") }
        let who = result == .met && clears.count == 1 ? "Seat \(clears[0].rawValue)" : ""
        return LastLine(who: who, withWhat: "a drone", when: "before anyone goes in", skipIf: "you see it is not there")
    }

    public var finishReason: String? { reason }
    public var canAssign: Bool {
        !arrows.isEmpty && result != .missed && coachReading != .unsure && goalsMet.contains(true)
    }
    public var team: TeamPlan? {
        let matches = zip(goals, goalsMet).compactMap { $1 ? $0 : nil }
        guard canAssign, result == .met, !matches.contains(.oneClears) else { return nil }
        let stayed = arrows.allSatisfy(\.hold)
        switch matches.first(where: { $0 != .goAround || !stayed }) {
        case .goAround: return .goAround
        case .ignore: return .ignore
        default: return nil
        }
    }
}
