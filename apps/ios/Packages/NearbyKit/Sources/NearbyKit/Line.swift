import Foundation

public enum RadioState: Equatable, Sendable {
    case searching, ready, retrying, off, denied, unsupported, paused, closed

    public var message: String? {
        switch self {
        case .searching: "Looking for the room."
        case .retrying: "The line dropped. Trying again."
        case .off: "Turn on Bluetooth. We will try again."
        case .denied: "Allow Bluetooth for this app in Settings."
        case .unsupported: "This device cannot use Bluetooth."
        case .paused: "Open the app to keep playing."
        case .ready, .closed: nil
        }
    }
}

/// A new ID for each subscription, even when the same device comes back.
/// Queue sends. Never deliver an event from inside send.
@MainActor public protocol NearbyLine: AnyObject {
    func open(service: UUID, role: LineRole, events: @escaping (LineEvent) -> Void)
    func close()
    func send(_ message: String, to peer: UUID)
}

public enum LineRole { case player, coach }

public enum LineEvent {
    case status(RadioState)
    case up(UUID)
    case got(UUID, String)
    case gone(UUID)
}
