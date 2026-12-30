import Foundation

/// These are the only two values the widget extension can read.
public enum LockNotice: Codable, Hashable, Sendable {
    case room, locked(Int, Int), opened, ready

    public static let roundTitle = "A new round is ready"
    public static let roundBody = "Draw your arrow."

    public var text: String {
        switch self {
        case .room: "Room open."
        case .locked(let count, let total): "Room open. \(count) of \(total) locked."
        case .opened: "The arrows are open."
        case .ready: Self.roundTitle
        }
    }
}

public enum LastCardAction {
    public static let title = "Start a practice round"
}

public struct FinishedLine: Codable, Equatable, Sendable {
    public let text: String
    public let madeUp: Bool
    public let expires: Date?

    init(_ text: String, expires: Date? = nil) {
        self.text = text
        self.expires = expires
        madeUp = true
    }

    public func visible(at now: Date) -> Bool {
        madeUp && (expires.map { now < $0 } ?? true)
    }
}
