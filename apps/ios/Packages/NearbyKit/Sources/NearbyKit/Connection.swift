import Foundation

/// One subscription owns both directions. A reconnect gets a fresh instance.
@MainActor final class Connection {
    let id = UUID()
    private var input = MessageBuffer()
    private var output = Outbox()
    private var writing = false
    private let now: () -> ContinuousClock.Instant
    private let onStall: () -> Void
    private var deadline: ContinuousClock.Instant?
    private var timer: Task<Void, Never>?

    init(now: @escaping () -> ContinuousClock.Instant = { .now }, onStall: @escaping () -> Void = {}) {
        self.now = now
        self.onStall = onStall
    }

    deinit { timer?.cancel() }

    private(set) var closing = false
    var ended: Bool { input.ended }

    func endNotifications() {
        closing = true
        deadline = nil
        timer?.cancel()
        output.endStream()
    }

    func receive(_ piece: Data) -> [String] { input.take(piece) }
    func queue(_ text: String) -> Bool {
        guard !closing else { return false }
        guard output.append(text) else {
            // A send must return before the room handles the drop.
            Task { [weak self] in self?.onStall() }
            return false
        }
        if deadline == nil {
            deadline = now() + .seconds(10)
            checkProgress()
        }
        return true
    }

    func checkProgress() {
        timer?.cancel()
        guard let deadline else { return }
        guard now() < deadline else { onStall(); return }
        timer = Task { [weak self] in
            do { try await Task.sleep(until: deadline, clock: .continuous) } catch { return }
            if !Task.isCancelled { self?.checkProgress() }
        }
    }

    private func accepted() {
        output.accept()
        // Move the deadline only on progress. One timer can cover many pieces.
        deadline = output.isEmpty ? nil : now() + .seconds(10)
        if output.isEmpty { timer?.cancel() }
    }

    func nextWrite(limit: Int) -> Data? {
        guard !writing, let piece = output.piece(limit: limit) else { return nil }
        writing = true
        return piece
    }

    func written() {
        guard writing else { return }
        accepted()
        writing = false
    }

    fileprivate func notify(limit: Int, offer: (Data) -> Bool) -> Bool? {
        guard let part = output.piece(limit: limit) else { return nil }
        guard offer(part) else { return false }
        accepted()
        return true
    }
}

/// CoreBluetooth has one shared notification queue. Give each phone one piece per turn.
@MainActor struct Notifications {
    private var waiting: [Connection] = []

    mutating func schedule(_ connection: Connection) {
        if !waiting.contains(where: { $0 === connection }) { waiting.append(connection) }
    }

    mutating func remove(_ id: UUID) { waiting.removeAll { $0.id == id } }

    /// False means wait for the system's ready callback, even if another send arrives.
    @discardableResult
    mutating func drain(limit: (UUID) -> Int, offer: (UUID, Data) -> Bool) -> Bool {
        var progressed = false
        while !waiting.isEmpty {
            let line = waiting.removeFirst()
            let accepted = line.notify(limit: limit(line.id)) { offer(line.id, $0) }
            guard let accepted else { continue }
            guard accepted else {
                // Keep the next turn unless this phone stalled an entire ready callback.
                if progressed { waiting.insert(line, at: 0) } else { waiting.append(line) }
                return false
            }
            progressed = true
            waiting.append(line)
        }
        return true
    }
}
