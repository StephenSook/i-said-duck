import Foundation
import Testing
@testable import NearbyKit

/// Deliver one queued message at a time, with a cut point between any two.
@MainActor final class MemoryAir {
    var pieceSize = 20
    var waiting: [() -> Void] = []

    func run(until stop: () -> Bool = { false }) {
        for _ in 0..<10_000 {
            guard !waiting.isEmpty, !stop() else { return }
            waiting.removeFirst()()
        }
        Issue.record("The room did not settle.")
    }
}

@MainActor final class MemoryLine: NearbyLine {
    let air: MemoryAir
    private var service: UUID?
    private var events: ((LineEvent) -> Void)?
    private var peers: [UUID: MemoryLine] = [:]
    private var old: (() -> Void)?
    private var buffers: [UUID: MessageBuffer] = [:]
    private let device = UUID()
    private let skip = DeviceWait()
    var now = ContinuousClock.now
    var silent = false
    var legacy = false
    var cardMessages = 0

    func skipDevice(on peer: UUID, for duration: Duration) {
        guard let other = peers[peer] else { return }
        skip.skip(other.device, for: duration, at: now)
        drop()
    }
    private(set) var sent = 0

    init(_ air: MemoryAir) { self.air = air }

    func open(service: UUID, role: LineRole, events: @escaping (LineEvent) -> Void) {
        self.service = service
        self.events = events
        events(.status(role == .coach ? .ready : .searching))
    }

    func status(_ status: RadioState) { events?(.status(status)) }

    func connect(_ host: MemoryLine) {
        guard let service, host.service == service else { Issue.record("Room unavailable."); return }
        guard skip.until(host.device, at: now) == nil else { return }
        let peer = UUID()
        peers[peer] = host
        host.peers[peer] = self
        host.events?(.up(peer))
        events?(.up(peer))
    }

    func send(_ message: String, to peer: UUID) {
        if message.hasPrefix("isaidduck-card:") {
            if legacy { return }
            peers[peer]?.cardMessages += 1
        }
        sent += 1
        guard let other = peers[peer], let bytes = NearbyWire.frame(message) else {
            Issue.record("No line for this message.")
            return
        }
        air.waiting.append { [weak other] in
            guard let other, !other.silent, other.peers[peer] != nil else { return }
            for start in stride(from: 0, to: bytes.count, by: other.air.pieceSize) {
                let part = bytes[start..<min(start + other.air.pieceSize, bytes.count)]
                let texts = other.buffers[peer, default: MessageBuffer()].take(part)
                for text in texts { other.events?(.got(peer, text)) }
            }
        }
    }

    func drop(keepAtCoach: Bool = false) {
        for (id, other) in peers {
            peers[id] = nil
            buffers[id] = nil
            events?(.gone(id))
            old = { [weak other] in
                other?.peers[id] = nil
                other?.buffers[id] = nil
                other?.events?(.gone(id))
            }
            if !keepAtCoach { finishOldDrop() }
        }
    }

    func finishOldDrop() {
        old?()
        old = nil
    }

    func close() {
        events = nil
        service = nil
        finishOldDrop()
        drop()
    }
}
