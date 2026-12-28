import CoreBluetooth
import Foundation
import Testing
@testable import NearbyKit

@Test @MainActor func powerAndPermissionAreVisible() {
    var states: [RadioState] = []
    let radio = PlayerRadio(UUID()) {
        if case .status(let state) = $0 { states.append(state) }
    }
    #expect(!radio.powered(.poweredOff))
    #expect(!radio.powered(.unauthorized))
    #expect(radio.powered(.poweredOn))
    #expect(states == [.off, .denied, .searching])
    #expect(states.allSatisfy { $0.message != nil })
}

@Test func aStalledSubscriberCannotTakeEveryTurn() {
    let stalled = Connection(), active = Connection()
    #expect(stalled.queue("a") && active.queue("b"))
    var queue = Notifications()
    queue.schedule(stalled)
    queue.schedule(active)
    var received = Data()
    for _ in 0..<4 {
        queue.drain(limit: { _ in 20 }) { id, part in
            if id == stalled.id { return false }
            received.append(part)
            return true
        }
    }
    #expect(received == NearbyWire.frame("b"))
}

@Test func oneWriteAtATimeAndFreshBufferOnReconnect() throws {
    let first = Connection()
    let second = Connection()
    let framed = try #require(NearbyWire.frame("a"))
    #expect(first.receive(framed.prefix(2)).isEmpty)
    #expect(second.receive(framed) == ["a"])
    #expect(first.id != second.id)
    #expect(first.receive(framed.dropFirst(2)) == ["a"])
    #expect(first.queue("a"))
    #expect(first.nextWrite(limit: 3) == framed.prefix(3))
    #expect(first.queue("b"))
    #expect(first.nextWrite(limit: 3) == nil)
    first.written()
    #expect(first.nextWrite(limit: 2) == framed.suffix(2))
    first.written()
    let b = try #require(NearbyWire.frame("b"))
    #expect(first.nextWrite(limit: 20) == b)
    first.written()
    #expect(first.nextWrite(limit: 1) == nil)
}

@Test func busyNotificationQueuePreservesEachLineAndSharesTurns() throws {
    let a = Connection(), b = Connection()
    #expect(a.queue("a") && b.queue("b"))
    var queue = Notifications()
    queue.schedule(a)
    queue.schedule(b)
    queue.schedule(a)
    var order: [UUID] = []
    var received: [UUID: Data] = [:]
    queue.drain(limit: { _ in 1 }) { _, _ in false }
    for _ in 0..<10 {
        var ready = true
        queue.drain(limit: { _ in 1 }) { id, part in
            guard ready else { return false }
            ready = false
            order.append(id)
            received[id, default: Data()].append(part)
            return true
        }
    }
    try #require(order.count == 10)
    #expect(order[0] != order[1])
    #expect(received[a.id] == NearbyWire.frame("a"))
    #expect(received[b.id] == NearbyWire.frame("b"))
}

@Test @MainActor func coachKeepsTheFirstSeatAndWaitsForBothLinesToGo() throws {
    let air = MemoryAir()
    let host = MemoryLine(air)
    let desk = try CoachDesk(line: host)
    defer { desk.end() }
    let invite = try SeatInvite.parse(NearbyWire.read(desk.codes[0]))
    let file = repo.appending(path: "contracts/fixtures/nearby/join.json")
    let fixture = try #require(JSONSerialization.jsonObject(with: Data(contentsOf: file)) as? Fields)
    try #require(fixture["madeUp"] as? Bool == true)
    var join = try #require(fixture["msg"] as? Fields)
    join["seatCode"] = invite.seatCode
    func phone(_ fields: Fields) throws -> MemoryLine {
        let line = MemoryLine(air)
        let request = try json(["msg": json(fields)])
        line.open(service: NearbyWire.service(invite.room), role: .player) { [weak line] event in
            if case .up(let id) = event { line?.send(request, to: id) }
        }
        line.connect(host)
        air.run()
        return line
    }
    let first = try phone(join)
    let returned = try phone(join)
    #expect(desk.state.phonesIn == 1 && desk.state.fault == nil)
    join["keyHash"] = String(repeating: "a", count: 64)
    let duplicate = try phone(join)
    #expect(desk.state.fault == "That seat code was used already.")
    duplicate.close()
    first.close()
    #expect(desk.state.phonesIn == 1)
    returned.close()
    #expect(desk.state.phonesIn == 0 && desk.state.missing == [1])
}
