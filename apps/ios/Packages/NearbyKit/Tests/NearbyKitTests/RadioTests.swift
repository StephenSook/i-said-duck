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

@Test @MainActor func aStalledSubscriberCannotTakeEveryTurn() {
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

@Test @MainActor func oneWriteAtATimeAndFreshBufferOnReconnect() throws {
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

@Test @MainActor func busyNotificationQueuePreservesEachLineAndSharesTurns() throws {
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
    #expect(desk.taken.isEmpty)
    let first = try phone(join)
    #expect(desk.taken == [1])
    let returned = try phone(join)
    #expect(desk.state.phonesIn == 1 && desk.state.fault == nil)
    join["keyHash"] = String(repeating: "a", count: 64)
    let duplicate = try phone(join)
    #expect(desk.state.codeNotice == "Another phone tried a seat code that was used already. If a player lost their place, start a new room.")
    duplicate.close()
    #expect(desk.state.codeNotice != nil && desk.state.fault == nil)
    let again = try phone(join)
    #expect(desk.state.codeNotice != nil && desk.state.fault == nil)
    again.close()
    first.close()
    #expect(desk.state.phonesIn == 1)
    returned.drop()
    #expect(desk.state.phonesIn == 0 && desk.state.missing == [1])
    #expect(desk.taken == [1])
    returned.connect(host)
    air.run()
    desk.closeJoining()
    #expect(desk.state.page == .digits && desk.state.codeNotice == nil)
    let last = try phone(join)
    #expect(desk.state.codeNotice == nil && desk.state.fault == nil)
    last.close()
    returned.close()
}

@Test(arguments: [true, false]) @MainActor func overflowOrStallDropsOnlyItsLine(overflow: Bool) async throws {
    let air = MemoryAir(), service = UUID()
    let host = MemoryLine(air), slow = MemoryLine(air), fast = MemoryLine(air)
    var connected = Set<UUID>()
    host.open(service: service, role: .coach) {
        if case .up(let id) = $0 { connected.insert(id) }
        if case .gone(let id) = $0 { connected.remove(id) }
    }
    slow.open(service: service, role: .player) { _ in }
    fast.open(service: service, role: .player) { _ in }
    slow.connect(host)
    fast.connect(host)
    defer { host.close() }
    let line = Connection(now: { slow.now }, onStall: { slow.drop() })
    if overflow {
        let message = String(repeating: "a", count: 262_144)
        for _ in 0..<4 { #expect(line.queue(message)) }
        #expect(!line.queue("x"))
        #expect(connected.count == 2)
        await Task { @MainActor in }.value
    } else {
        #expect(line.queue("first"))
        #expect(line.nextWrite(limit: 1) != nil)
        slow.now += .seconds(9)
        line.written()
        #expect(line.nextWrite(limit: 1) != nil)
        slow.now += .seconds(9)
        #expect(line.queue("second"))
        line.checkProgress()
        #expect(connected.count == 2)
        slow.now += .seconds(1)
        line.checkProgress()
    }
    #expect(connected.count == 1)
    slow.connect(host)
    #expect(connected.count == 2)
    withExtendedLifetime(line) {}
}

@Test @MainActor func aStalledCoachLineEndsOnlyItsOwnStream() throws {
    for split in 0...10 {
        let slow = Connection(), fast = Connection()
        var slowPhone = MessageBuffer(), fastPhone = MessageBuffer()
        var queue = Notifications()
        #expect(slow.queue("first") && slow.queue("next"))
        queue.schedule(slow)
        var canSend = true
        if split > 0 {
            queue.drain(limit: { _ in split }) { _, part in
                guard canSend else { return false }
                canSend = false
                _ = slowPhone.take(part)
                return true
            }
        }
        slow.endNotifications()
        #expect(!slow.queue("after"))
        #expect(fast.queue("still here"))
        queue.schedule(fast)
        var received: [String] = []
        queue.drain(limit: { _ in 2 }) { id, data in
            if id == fast.id { received += fastPhone.take(data) }
            else { _ = slowPhone.take(data) }
            return true
        }
        #expect(slowPhone.ended)
        #expect(!fastPhone.ended && received == ["still here"])
    }
}

@Test @MainActor func coachStallRetiresJustOneSubscription() {
    var gone: [UUID] = []
    let radio = CoachRadio(UUID()) {
        if case .gone(let id) = $0 { gone.append(id) }
    }
    let clock = MemoryLine(MemoryAir())
    let device = UUID()
    let slow = radio.subscribe(device, now: { clock.now })
    let fast = radio.subscribe(UUID())
    #expect(slow.queue("held"))
    clock.now += .seconds(10)
    slow.checkProgress()
    #expect(slow.closing && !fast.closing)
    #expect(gone == [slow.id])
    let back = radio.subscribe(device)
    #expect(back.id != slow.id && back.queue("back"))
    #expect(fast.queue("still here"))
    #expect(gone == [slow.id])
    radio.stop()
}
