import CoreBluetooth
import Foundation

@MainActor public final class BluetoothLine: NearbyLine {
    private var radio: Radio?
    private let wait = DeviceWait()

    public func skipDevice(on peer: UUID, for duration: Duration) {
        (radio as? PlayerRadio)?.skipDevice(on: peer, for: duration)
    }

    public init() {}

    public func open(service: UUID, role: LineRole, events: @escaping (LineEvent) -> Void) {
        close()
        switch role {
        case .player:
            let player = PlayerRadio(service, events)
            player.wait = wait
            radio = player
        case .coach: radio = CoachRadio(service, events)
        }
        radio?.start()
    }

    public func close() {
        radio?.stop()
        radio = nil
    }

    public func send(_ message: String, to peer: UUID) {
        radio?.send(message, to: peer)
    }
}

// Both managers deliver all delegate calls on the main queue.
@MainActor class Radio: NSObject {
    let service: CBUUID
    let toCoach = CBUUID(string: "6b1f0c52-3d0e-4c8b-9a57-2e8f4d61a0b1")
    let toPlayer = CBUUID(string: "6b1f0c52-3d0e-4c8b-9a57-2e8f4d61a0b2")
    private var events: ((LineEvent) -> Void)?
    private var delays = Retry()
    private var reconnecting = false
    private var pending: Task<Void, Never>?

    init(_ id: UUID, _ events: @escaping (LineEvent) -> Void) {
        service = CBUUID(nsuuid: id)
        self.events = events
    }

    func emit(_ event: LineEvent) { events?(event) }
    func start() {}
    func reset() {}
    func send(_ message: String, to peer: UUID) {}

    func stop() {
        events = nil
        pending?.cancel()
        reset()
    }

    func powered(_ state: CBManagerState) -> Bool {
        switch state {
        case .poweredOn:
            emit(.status(reconnecting ? .retrying : .searching))
            return true
        case .poweredOff: emit(.status(.off))
        case .unauthorized: emit(.status(.denied))
        case .unsupported: emit(.status(.unsupported))
        default: emit(.status(.retrying))
        }
        return false
    }

    func ready() {
        reconnecting = false
        delays = Retry()
        emit(.status(.ready))
    }

    /// Replace the manager on failure so old callbacks cannot finish a new connection.
    func retry() {
        guard pending == nil, events != nil else { return }
        reconnecting = true
        reset()
        emit(.status(.retrying))
        let delay = delays.next()
        pending = Task { [weak self] in
            do { try await Task.sleep(for: .seconds(delay)) } catch { return }
            guard let self, !Task.isCancelled else { return }
            self.pending = nil
            self.start()
        }
    }
}
