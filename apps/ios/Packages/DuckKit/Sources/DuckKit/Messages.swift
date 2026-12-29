import Foundation

public struct Reason: Codable, Equatable, Sendable {
    public enum Basis: String, Codable, Sendable { case took = "took-it-this-way", chose = "chose-it" }
    public enum Feel: String, Codable, CaseIterable, Sendable { case sure, guessing }
    public let word: String
    public let basis: Basis
    public let feel: Feel?

    public init(word: String, basis: Basis, feel: Feel? = nil) {
        self.word = word
        self.basis = basis
        self.feel = feel
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        word = try c.decode(String.self, forKey: .word)
        basis = try c.decode(Basis.self, forKey: .basis)
        feel = try? c.decode(Feel.self, forKey: .feel)
    }

    var withoutFeel: Reason { Reason(word: word, basis: basis) }

    // The nearby core rejects a reason with this field.
    public static let nearbySupportsFeel = false
    public var forNearby: Reason { Self.nearbySupportsFeel ? self : withoutFeel }
}

struct FeelCount: Codable, Equatable, Sendable {
    let sure, guessing: Int

    static func count(_ reasons: [LiveShown.Why], seats: [Seat]) -> FeelCount? {
        let choices = seats.compactMap { seat in reasons.first { $0.seat == seat }?.reason.feel }
        guard !choices.isEmpty else { return nil }
        let guessing = choices.count { $0 == .guessing }
        return FeelCount(sure: choices.count - guessing, guessing: guessing)
    }
}

extension Draft: Codable {
    private enum Key: CodingKey { case path, leaveAt, stamp, endLevel, strokeMs, hold }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Key.self)
        path = try c.decode([Point].self, forKey: .path)
        leaveAt = try c.decode(Double.self, forKey: .leaveAt)
        stamp = try c.decode(Stamp?.self, forKey: .stamp)
        endLevel = try c.decode(Int.self, forKey: .endLevel)
        strokeMs = try c.decodeIfPresent([Double].self, forKey: .strokeMs)
        hold = try c.decodeIfPresent(Bool.self, forKey: .hold) ?? false
        guard (1...600).contains(path.count), path.allSatisfy(validPoint), validLevel(endLevel),
              (0...600).contains(leaveAt), (0...1).contains(stamp?.at ?? 0),
              (stamp?.ability.utf16.count ?? 0) <= 256,
              !hold || (path.count == 1 && leaveAt == 0) else { throw invalid(decoder) }
        if let strokeMs {
            guard strokeMs.count == path.count, strokeMs.allSatisfy({ (0...600_000).contains($0) })
            else { throw invalid(decoder) }
        }
    }

    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: Key.self)
        try c.encode(path, forKey: .path)
        try c.encode(leaveAt, forKey: .leaveAt)
        try c.encode(stamp, forKey: .stamp) // Required even when null.
        try c.encode(endLevel, forKey: .endLevel)
        try c.encodeIfPresent(strokeMs, forKey: .strokeMs)
        if hold { try c.encode(true, forKey: .hold) }
    }
}

public enum ClientMsg: Encodable, Equatable, Sendable {
    case seat(String), key(String)
    case lock(String, Draft), reason(String, Reason)
    case guess(String, Seat, Draft), skipGuess(String)

    private enum Key: CodingKey { case type, seatCode, token, roundId, draft, reason, aboutSeat }

    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: Key.self)
        func header(_ type: String, _ round: String? = nil) throws {
            try c.encode(type, forKey: .type)
            try c.encodeIfPresent(round, forKey: .roundId)
        }
        switch self {
        case .seat(let code):
            try header("hello")
            try c.encode(code, forKey: .seatCode)
        case .key(let token):
            try header("hello")
            try c.encode(token, forKey: .token)
        case .lock(let id, let draft):
            try header("lock", id)
            try c.encode(draft, forKey: .draft)
        case .reason(let id, let reason):
            try header("reason", id)
            try c.encode(reason, forKey: .reason)
        case .guess(let id, let seat, let draft):
            try header("guess", id)
            try c.encode(seat, forKey: .aboutSeat)
            try c.encode(draft, forKey: .draft)
        case .skipGuess(let id): try header("skip-guess", id)
        }
    }
}

private func invalid(_ decoder: Decoder) -> DecodingError {
    .dataCorrupted(.init(codingPath: decoder.codingPath, debugDescription: "Unknown player message"))
}

extension CodingUserInfoKey {
    static let liveSocket = CodingUserInfoKey(rawValue: "liveSocket")!
}

extension Round {
    public var choices: [String] { LiveRound.keys(wording).filter { $0.utf16.count <= 140 } }
}

public struct LiveRound: Decodable, Sendable {
    public let round: Round
    public let roundEndsAt: Double
    public var choices: [String] { round.choices }

    static func keys(_ wording: String) -> [String] {
        var words: [String] = []
        func add(_ piece: String) {
            let word = piece.lowercased().replacingOccurrences(
                of: #"^[^\p{L}\p{N}']+|[^\p{L}\p{N}\p{M}']+$"#, with: "", options: .regularExpression)
            if !word.isEmpty, !words.contains(word) { words.append(word) }
        }
        // Only these scripts use dictionary boundaries. Keep links like "go-around" intact elsewhere.
        let dictionary = #"[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Thai}]"#
        // Match JavaScript whitespace. Foundation also splits on a zero-width space.
        let parts = wording.unicodeScalars.split {
            $0 == "\u{feff}" || ($0.properties.isWhitespace && $0 != "\u{85}")
        }
        for piece in parts {
            let part = String(piece)
            if part.range(of: dictionary, options: .regularExpression) == nil {
                add(part)
            } else {
                part.enumerateSubstrings(in: part.startIndex..., options: .byWords) { piece, _, _, _ in
                    if let piece { add(piece) }
                }
            }
        }
        return words
    }

    public init(from decoder: Decoder) throws {
        struct Limits: Decodable {
            struct Notes: Decodable { let spotLevel: Int? }
            let notes: Notes
            let roundEndsAt: Double
        }
        round = try Round(from: decoder)
        let limits = try Limits(from: decoder)
        roundEndsAt = limits.roundEndsAt
        guard round.scene.madeUp || decoder.userInfo[.liveSocket] as? Bool == true,
              round.scene.players.compactMap(\.seat).sorted() == Seat.allCases,
              round.scene.players.count <= 10, round.scene.players.allSatisfy({ validPoint($0.at) && validLevel($0.level ?? 0) }),
              round.id.utf16.count <= 256, round.scene.id.utf16.count <= 256, (round.scene.map?.utf16.count ?? 0) <= 256,
              round.wording.utf16.count <= 200, round.notes.text.utf16.count <= 2048,
              (3...512).contains(round.notes.spot.count), round.notes.spot.allSatisfy(validPoint),
              validLevel(limits.notes.spotLevel ?? 0), (0...600).contains(roundEndsAt) else { throw invalid(decoder) }
    }
}

public struct LiveAnswer: Decodable, Sendable {
    public let seat: Seat
    public let roundId: String
    public let draft: Draft

    public init(from decoder: Decoder) throws {
        struct Tag: Decodable { let seat: Seat; let roundId: String }
        let tag = try Tag(from: decoder)
        seat = tag.seat
        roundId = tag.roundId
        draft = try Draft(from: decoder)
    }
}

public struct LiveShown: Decodable, Sendable {
    public struct Reading: Decodable, Sendable {
        public let goalsMet: [Bool]
        public let sure: Bool
        public let groups: [[Seat]]
        public let uncoveredFor: Double
        struct Arrival: Decodable, Sendable { let seat: Seat; let at: Double?; let cleared: Bool? }
        let usedAbility: [Seat]?
        let seats: [Seat]
        let arrivals: [Arrival]
    }
    struct Status: Decodable, Sendable { let seat: Seat; let state: String }
    let seats: [Status]
    let clearOne: [Bool]
    public struct Why: Codable, Equatable, Sendable { public let seat: Seat; public let reason: Reason }
    public let round: Round
    let habit: Habit?
    let map: String?
    let entryAt: Double
    let spotLevel: Int
    public let answers: [LiveAnswer]
    public let reading: Reading
    public let coachReading: CoachReading?
    public let reasons: [Why]
    let feelCount: FeelCount?
    /// The answers the coach marked. Everybody sees them once the arrows are shown.
    public let goals: [Goal]
    public var missing: [Seat] { Seat.allCases.filter { !answers.map(\.seat).contains($0) } }

    public init(from decoder: Decoder) throws {
        struct Result: Decodable {
            struct Notes: Decodable { let spotLevel: Int? }
            struct Scene: Decodable { let map: String? }
            let scene: Scene
            let habit: Habit?
            let entryAt: Double
            let notes: Notes
            let answers: [LiveAnswer]
            let reading: Reading
            let reasons: [Why]
            let feelCount: FeelCount?
            let goals: [Mark]
            let seats: [Status]?
        }
        struct Mark: Decodable { let how: How; let who: String? }
        enum How: String, Decodable {
            case clear = "clear-with-ability", around = "go-around", ignore
            var goal: Goal { switch self { case .clear: .oneClears; case .around: .goAround; case .ignore: .ignore } }
        }
        let live = try LiveRound(from: decoder)
        round = live.round
        let result = try Result(from: decoder)
        habit = result.habit
        map = result.scene.map
        entryAt = result.entryAt
        spotLevel = result.notes.spotLevel ?? 0
        answers = result.answers
        reading = result.reading
        feelCount = result.feelCount ?? FeelCount.count(result.reasons, seats: answers.map(\.seat))
        reasons = result.reasons.map { Why(seat: $0.seat, reason: $0.reason.withoutFeel) }
        seats = result.seats ?? []
        clearOne = result.goals.map { ($0.who ?? "one") == "one" }
        goals = result.goals.map(\.how.goal)
        let id = round.id
        let answered = Set(answers.map(\.seat))
        guard answers.allSatisfy({ $0.roundId == id && $0.draft.leaveAt <= live.roundEndsAt }),
              answered.count == answers.count, (0...live.roundEndsAt).contains(entryAt),
              habit?.validNumbers != false, (0...600).contains(reading.uncoveredFor),
              reading.arrivals.count <= 5, reading.arrivals.allSatisfy({ (0...600).contains($0.at ?? 0) }),
              reading.seats.count <= 5, (reading.usedAbility?.count ?? 0) <= 5,
              reading.groups.count <= 5, reading.groups.allSatisfy({ $0.count <= 5 }),
              reasons.count <= 5, seats.count <= 5, goals.count <= 8, reading.goalsMet.count <= 8
        else { throw invalid(decoder) }

        enum Key: CodingKey { case coachReading }
        let fields = try decoder.container(keyedBy: Key.self)
        if !fields.contains(.coachReading) {
            coachReading = nil
        } else if (try? fields.decode(String.self, forKey: .coachReading)) == "unsure" {
            coachReading = .unsure
        } else {
            let choice = try fields.decode([Seat].self, forKey: .coachReading)
            guard Set(choice).count == choice.count, answered.isSuperset(of: choice) else { throw invalid(decoder) }
            coachReading = .seats(choice)
        }
    }
}

public enum ServerMsg: Decodable, Sendable {
    case welcome(Seat, String), otherRole, refused(Refusal), view(View)

    private enum Key: CodingKey { case type, role, token, view }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Key.self)
        switch try c.decode(String.self, forKey: .type) {
        case "welcome":
            if let role = try? c.decode(String.self, forKey: .role), ["screen", "coach"].contains(role) {
                self = .otherRole
            } else {
                self = .welcome(try c.decode(Seat.self, forKey: .role), try c.decode(String.self, forKey: .token))
            }
        case "refused": self = .refused(try Refusal(from: decoder))
        case "view": self = .view(try c.decode(View.self, forKey: .view))
        default: throw invalid(decoder)
        }
    }

    public struct Place: Decodable, Sendable { public let seat: Seat; public let joined: Bool; let code: String? }
    public struct LastCard: Decodable, Sendable {
        public let who, withWhat, when, skipIf: String
        public let leftOpen: Bool
        public let early, later, others: Count
        public internal(set) var feelLine: String?
        private enum CodingKeys: CodingKey { case who, withWhat, when, skipIf, leftOpen, early, later, others }

        var plan: LastLine { LastLine(who: who, withWhat: withWhat, when: when, skipIf: skipIf, leftOpen: leftOpen) }
    }

    public enum View: Decodable, Sendable {
        case lobby([Place]), waiting
        case drawing(LiveRound, LiveAnswer?, Reason?)
        case guessing(LiveRound, Seat, Draft?)
        case revealed(LiveShown, LiveShown?, LiveShown?)
        case finished(String, LastCard, String?)

        private enum Key: CodingKey {
            case phase, seats, habits, round, mine, myReason, aboutSeat, myGuess, now, before, control, line, card
        }

        public init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: Key.self)
            switch try c.decode(String.self, forKey: .phase) {
            case "lobby":
                let seats = try c.decode([Place].self, forKey: .seats)
                guard try c.decodeNil(forKey: .habits), seats.map(\.seat).sorted() == Seat.allCases,
                      seats.allSatisfy({ $0.code == nil }) else { throw invalid(decoder) }
                self = .lobby(seats)
            case "waiting-for-coach": self = .waiting
            case "drawing":
                self = .drawing(try c.decode(LiveRound.self, forKey: .round), try c.decode(LiveAnswer?.self, forKey: .mine),
                                try c.decode(Reason?.self, forKey: .myReason)?.withoutFeel)
            case "guessing":
                self = .guessing(try c.decode(LiveRound.self, forKey: .round), try c.decode(Seat.self, forKey: .aboutSeat),
                                 try c.decode(Draft?.self, forKey: .myGuess))
            case "revealed":
                self = .revealed(try c.decode(LiveShown.self, forKey: .now), try c.decode(LiveShown?.self, forKey: .before),
                                 try c.decode(LiveShown?.self, forKey: .control))
            case "finished":
                self = .finished(try c.decode(String.self, forKey: .line), try c.decode(LastCard.self, forKey: .card),
                                 try c.decode(String?.self, forKey: .mine))
            default: throw invalid(decoder)
            }
        }
    }
}
