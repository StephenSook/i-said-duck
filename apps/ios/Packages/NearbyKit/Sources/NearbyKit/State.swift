import DuckCore
import DuckKit
import Foundation

public enum RoomFault: String, LocalizedError {
    case damaged = "This saved room cannot open. Ask for a new room."
    case keyGone = "This phone lost its key. Start a new room."
    case notSaved = "Not saved. Make space on this phone, then reopen the room."
    case tools = "This room stopped. Start a new room."
    case busy = "This room is open already."
    case unreadable = "This did not work. Check the round and try again."

    public var errorDescription: String? { rawValue }

    static func message(_ error: Error) -> String {
        switch error {
        case let code as CodeFault: code.rawValue
        case let fault as RoomFault: fault.rawValue
        case DuckError.AlreadyJoined: "This phone is in that room already. Open your saved room."
        case DuckError.BadInvite: CodeFault.invalid.rawValue
        case DuckError.CannotComeBack(why: .keyGone): keyGone.rawValue
        case DuckError.CannotComeBack: damaged.rawValue
        case DuckError.NotSaved: notSaved.rawValue
        case DuckError.Unreadable: unreadable.rawValue
        case DuckError.ToolsFailed, DuckError.RoomOver: tools.rawValue
        default: "Unlock this phone and try opening the room again."
        }
    }
}

public let nearbyNotice = "Room with no internet. Your arrow stays on this phone until the round is closed."

func decode<T: Decodable>(_ text: String) throws -> T {
    try JSONDecoder().decode(T.self, from: Data(text.utf8))
}

public enum RoomWake: Sendable {
    case outside, playing

    public static func live(_ status: LiveSeat.Status, failed: Bool) -> Self {
        !failed && [.joining, .online, .retrying].contains(status) ? .playing : .outside
    }

    static func nearby(_ radio: RadioState, failed: Bool) -> Self {
        !failed && [.searching, .ready, .retrying].contains(radio) ? .playing : .outside
    }

    public func keepOn(active: Bool, visible: Bool) -> Bool {
        self == .playing && active && visible
    }
}

public struct RevealCountdown: Equatable, Sendable {
    public let began = ContinuousClock.now
    public static let beat = Duration.milliseconds(700)

    public func number(at now: ContinuousClock.Instant, reducedMotion: Bool) -> Int? {
        guard !reducedMotion else { return nil }
        for i in 1...3 where now < began + Self.beat * i { return 4 - i }
        return nil
    }

    static func ready(_ phones: Int32?, _ seats: [SeatState]?, _ answers: [LiveAnswer]) -> Bool {
        guard let phones, phones >= 3, let seats, answers.count == phones,
              seats.count == Seat.allCases.count, seats.allSatisfy({ $0 == .answered || $0 == .noAnswer })
        else { return false }
        let opened = zip(Seat.allCases, seats).compactMap { $1 == .answered ? $0 : nil }
        return answers.map(\.seat).sorted() == opened
    }
}

public struct PlayerState {
    public internal(set) var card: NearbyCard?
    public var wake: RoomWake { .nearby(radio, failed: card != nil || seat == nil || needsReopen || fault != nil) }
    public private(set) var countdown: RevealCountdown?
    public enum Page { case joining, digits, waiting, draw, reason, ask, reveal, reopen }
    var needsReopen = false
    var askingReason = false
    var closed = false
    var shown = false
    /// What the core said last.
    private(set) var step: PhoneState?
    public var openLabel: String { locked ? "Open mine now" : "Show the arrows" }
    public var openQuestion: String {
        locked ? "Open your arrow before three phones sign?" : "Show arrows before three phones sign?"
    }

    public var page: Page {
        if needsReopen { return .reopen }
        guard digits != nil else { return .joining }
        guard confirmed else { return .digits }
        guard round != nil else { return .waiting }
        if missing != nil { return .ask }
        if seats != nil { return shown ? .reveal : .waiting }
        if locked || closed { return .waiting }
        return askingReason ? .reason : .draw
    }

    public internal(set) var radio: RadioState = .closed
    public internal(set) var fault: String?
    public internal(set) var canLookAgain = false
    public internal(set) var seat: Seat?
    public internal(set) var phonesIn: Int32?
    public internal(set) var digits: String?
    public internal(set) var confirmed = false
    public internal(set) var round: LiveRound?
    public internal(set) var roundJson: String?
    public internal(set) var drawing: Draft?
    public internal(set) var locked = false
    public internal(set) var missing: [Int32]?
    public internal(set) var seats: [SeatState]?
    public internal(set) var answers: [LiveAnswer] = []
    public internal(set) var refused: [RefusedArrow] = []
    public internal(set) var own: OwnArrow = .fine
    public internal(set) var goals: CoachGoals = .notOpened
    public internal(set) var twoLists = false
    public internal(set) var warnings: [DuckCore.Warning] = []

    mutating func show(_ step: PhoneState) throws {
        fault = step.fault
        warnings = step.warnings
        phonesIn = step.phonesIn
        digits = step.digits
        locked = step.locked
        missing = step.missing
        seats = step.seats
        refused = step.refused
        own = step.own
        goals = step.goals
        twoLists = step.twoLists
        if roundJson != step.roundJson || locked || closed { askingReason = false }
        if roundJson != step.roundJson { card = nil }
        roundJson = step.roundJson
        round = try step.roundJson.map(decode)
        drawing = try step.drawingJson.map(decode)
        answers = try decode(step.answersJson)
        if page != .reveal { countdown = nil }
        else if countdown == nil && RevealCountdown.ready(phonesIn, seats, answers) { countdown = RevealCountdown() }
        self.step = step
    }
}

public struct DeskState {
    public internal(set) var radio: RadioState = .closed
    public internal(set) var fault: String?
    public enum Page { case codes, digits, writing, waiting, reveal, finished, mismatch }
    public internal(set) var page = Page.codes {
        didSet { if page != oldValue { codeNotice = nil } }
    }
    public var joining: Bool { page == .codes }
    public var checkedDigits: String? {
        switch page {
        case .writing, .waiting, .reveal, .finished: digits
        default: nil
        }
    }
    public var phoneCount: String { phonesIn == 1 ? "1 phone is in." : "\(phonesIn) phones are in." }
    public internal(set) var waitingSince: ContinuousClock.Instant?
    public func canRestart(at now: ContinuousClock.Instant) -> Bool {
        guard page == .digits, digits == nil, !missing.isEmpty, let waitingSince else { return false }
        return now >= waitingSince + .seconds(30)
    }

    public var missingText: String? {
        guard !missing.isEmpty else { return nil }
        let one = missing.count == 1
        let list = missing.map(String.init).formatted(.list(type: .and).locale(Locale(identifier: "en")))
        if joining {
            return one ? "Seat \(list) left. Their phone can come back until everyone is in." :
                "Seats \(list) left. Their phones can come back until everyone is in."
        }
        guard page == .digits, digits == nil else { return nil }
        return one ? "Waiting for seat \(list)." : "Waiting for seats \(list)."
    }
    private var warnedAboutCode = false
    public private(set) var codeNotice: String?
    public internal(set) var card: CardSheet?
    var played: Set<String> = []
    public var wake: RoomWake { .nearby(radio, failed: fault != nil || page == .finished || page == .mismatch) }
    public private(set) var countdown: RevealCountdown?
    var canCount: Bool { page == .reveal && RevealCountdown.ready(phonesIn, seats, answers) }
    public internal(set) var closedAt: ContinuousClock.Instant?
    var signedRound: String?
    var goalsJSON: String?

    public func canGoOn(at time: ContinuousClock.Instant) -> Bool {
        guard page == .waiting, let closedAt else { return false }
        return time >= closedAt + .seconds(30)
    }

    public internal(set) var phonesIn: Int32 = 0
    public internal(set) var missing: [Int32] = []
    public internal(set) var digits: String?
    public internal(set) var round: LiveRound?
    public internal(set) var lockedCount: Int32 = 0
    public internal(set) var seats: [SeatState]?
    public internal(set) var answers: [LiveAnswer] = []
    public internal(set) var refused: [RefusedArrow] = []
    public internal(set) var reasons: [Seat: Reason] = [:]

    mutating func show(_ step: CoachState) throws {
        fault = step.fault
        if fault == "That seat code was used already." {
            fault = nil
            if !warnedAboutCode {
                codeNotice = "Another phone tried a seat code that was used already. If a player lost their place, start a new room."
                warnedAboutCode = true
            }
        }
        phonesIn = step.phonesIn
        missing = step.missing
        digits = step.digits
        lockedCount = step.lockedCount
        if page == .waiting {
            if step.seats != nil { page = .reveal }
            if lockedCount == phonesIn && closedAt == nil { closedAt = .now }
        }
        seats = step.seats
        refused = step.refused
        answers = try decode(step.answersJson)
        if !canCount { countdown = nil }
        else if countdown == nil { countdown = RevealCountdown() }
        reasons.removeAll()
        for entry in step.reasons {
            if let seat = Seat(rawValue: Int(entry.seat)) {
                reasons[seat] = try decode(entry.reasonJson)
            }
        }
    }
}

private func emptyHeading(_ seats: [SeatState]?) -> String {
    seats?.contains { $0 != .noAnswer } == true ? "No arrows opened." : "Nobody answered."
}

extension DeskState {
    public var emptyTitle: String { emptyHeading(seats) }
    public func rows(in world: World) -> [String] { seatRows(seats, answers, refused, world) }
}

extension PlayerState {
    public var emptyTitle: String { emptyHeading(seats) }
    public func rows(in world: World) -> [String] { seatRows(seats, answers, refused, world) }
}

private func seatRows(_ seats: [SeatState]?, _ answers: [LiveAnswer], _ refused: [RefusedArrow], _ world: World) -> [String] {
    guard let seats else { return [] }
    return zip(Seat.allCases, seats).map { seat, state in
        let prefix = "Seat \(seat.rawValue). "
        let label: String
        switch state {
        case .noAnswer: return prefix + "Did not lock."
        case .lockedNotOpened: return prefix + "Locked but not opened."
        case .refused: return prefix + (refused.first { $0.seat == seat.rawValue }?.why ?? "Arrow refused.")
        case .didNotMatch: return prefix + "Arrow did not match the lock."
        case .openedLate: label = prefix + "Opened late."
        case .answered: label = prefix
        }
        guard let draft = answers.first(where: { $0.seat == seat })?.draft, let end = draft.path.last else { return label }
        let stop = world.location(end)
        let action = draft.hold ? "Stays put \(stop)." : "Leaves at \(draft.leaveAt.formatted()) s. Ends \(stop)."
        return label + (state == .openedLate ? " " : "") + action
    }
}
