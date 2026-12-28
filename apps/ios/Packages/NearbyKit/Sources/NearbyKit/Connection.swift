import Foundation

/// One subscription owns both directions. A reconnect gets a fresh instance.
final class Connection {
    let id = UUID()
    private var input = MessageBuffer()
    private var output = Outbox()
    private var writing = false

    var ended: Bool { input.ended }
    func receive(_ piece: Data) -> [String] { input.take(piece) }
    func queue(_ text: String) -> Bool { output.append(text) }

    func nextWrite(limit: Int) -> Data? {
        guard !writing, let piece = output.piece(limit: limit) else { return nil }
        writing = true
        return piece
    }

    func written() {
        guard writing else { return }
        output.accept()
        writing = false
    }

    fileprivate func notify(limit: Int, offer: (Data) -> Bool) -> Bool? {
        guard let part = output.piece(limit: limit) else { return nil }
        guard offer(part) else { return false }
        output.accept()
        return true
    }
}

/// CoreBluetooth has one shared notification queue. Give each phone one piece per turn.
struct Notifications {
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
