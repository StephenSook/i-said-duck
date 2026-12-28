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
    func skipDevice(on peer: UUID, for duration: Duration)
    func send(_ message: String, to peer: UUID)
}

public enum LineRole { case player, coach }

public enum LineEvent {
    case status(RadioState)
    case up(UUID)
    case got(UUID, String)
    case gone(UUID)
}

@MainActor final class DeviceWait {
    private var deadlines: [UUID: ContinuousClock.Instant] = [:]

    func skip(_ device: UUID, for duration: Duration, at now: ContinuousClock.Instant) {
        deadlines[device] = now + duration
    }

    func until(_ device: UUID, at now: ContinuousClock.Instant) -> ContinuousClock.Instant? {
        deadlines = deadlines.filter { $0.value > now }
        // Restart the scan as soon as any skipped device can be tried again.
        return deadlines[device] == nil ? nil : deadlines.values.min()
    }
}
