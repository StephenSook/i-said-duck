import DuckCore
import DuckKit
import Foundation

public enum RoomFault: String, LocalizedError {
    case damaged = "This saved room cannot open. Ask for a new room."
    case keyGone = "This room's key is gone. Ask for a new room."
    case notSaved = "Not saved. Make space on this phone, then reopen the room."
    case tools = "This room stopped. Start a new room."
    case busy = "This room is open already."
    case unreadable = "This did not work. Check the round and try again."

    public var errorDescription: String? { rawValue }

    static func message(_ error: Error) -> String {
        switch error {
        case let code as CodeFault: code.rawValue
        case let fault as RoomFault: fault.rawValue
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

public struct PlayerState {
    public internal(set) var radio: RadioState = .closed
    public internal(set) var fault: String?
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
        roundJson = step.roundJson
        round = try step.roundJson.map(decode)
        drawing = try step.drawingJson.map(decode)
        answers = try decode(step.answersJson)
    }
}

public struct DeskState {
    public internal(set) var radio: RadioState = .closed
    public internal(set) var fault: String?
    public internal(set) var joining = true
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
        phonesIn = step.phonesIn
        missing = step.missing
        digits = step.digits
        lockedCount = step.lockedCount
        seats = step.seats
        refused = step.refused
        answers = try decode(step.answersJson)
        reasons.removeAll()
        for entry in step.reasons {
            if let seat = Seat(rawValue: Int(entry.seat)) {
                reasons[seat] = try decode(entry.reasonJson)
            }
        }
    }
}
