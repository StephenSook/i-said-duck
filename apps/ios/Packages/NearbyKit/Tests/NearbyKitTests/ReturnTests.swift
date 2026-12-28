import DuckCore
import DuckKit
import Foundation
import Testing
@testable import NearbyKit

@Test @MainActor func aBrokenSaveCanBeLeftWithoutRemovingAnotherSeat() throws {
    let folder = repo.appending(path: "apps/ios/Packages/NearbyKit/.build/\(UUID())")
    defer { try? FileManager.default.removeItem(at: folder) }
    let invites = try newCoachRoom().invites()
    let first = try RoomFile(folder: folder, invite: invites[0])
    let second = try RoomFile(folder: folder, invite: invites[1])
    try first.save(state: "damaged")
    try second.save(state: "damaged")
    let player = PlayerRoom(line: MemoryLine(MemoryAir()), folder: folder)
    #expect(PlayerRoom.savedSeat(second.id, in: folder) == .two)
    player.comeBack(first.id)
    #expect(player.state.fault == RoomFault.damaged.rawValue)
    player.leave()
    #expect(try PlayerRoom.savedRooms(in: folder) == [second.id])
    try Data().write(to: folder.appending(path: second.id + ".json"))
    player.comeBack(second.id)
    player.leave()
    #expect(try PlayerRoom.savedRooms(in: folder).isEmpty)
}

@Test @MainActor func aSilentOrUnsignedDeviceCannotKeepTheLine() throws {
    let air = MemoryAir()
    let host = MemoryLine(air), fake = MemoryLine(air), line = MemoryLine(air)
    let desk = try CoachDesk(line: host)
    let folder = repo.appending(path: "apps/ios/Packages/NearbyKit/.build/\(UUID())")
    let player = PlayerRoom(line: line, folder: folder)
    player.tools = MemoryKeys()
    defer { player.leave(); desk.end(); try? FileManager.default.removeItem(at: folder) }
    player.join(desk.codes[0])
    try #require(player.state.fault == nil)
    let invite = try SeatInvite.parse(NearbyWire.read(desk.codes[0]))
    var unsigned = false
    fake.open(service: NearbyWire.service(invite.room), role: .coach) { event in
        if unsigned, case let .got(id, text) = event { fake.send(text, to: id) }
    }
    for attempt in 0...1 {
        unsigned = attempt == 1
        line.connect(fake)
        air.run()
        player.checkCoach(at: .now + .seconds(5))
        #expect(player.state.radio == .ready)
        line.now += .seconds(7)
        player.checkCoach(at: line.now)
        #expect(player.state.radio == .retrying)
        line.now += .seconds(59)
        line.connect(fake)
        #expect(player.state.radio == .retrying)
        line.connect(host)
        air.run()
        if attempt == 0 { desk.closeJoining(); air.run() }
        try #require(player.state.digits != nil)
        player.checkCoach(at: line.now + .seconds(70))
        #expect(player.state.radio == .ready)
        line.drop()
        line.now += .seconds(1)
    }
}

@Test @MainActor func aLoneCoachCanReturnAfterOneMinute() throws {
    let air = MemoryAir(), folder = repo.appending(path: "apps/ios/Packages/NearbyKit/.build/\(UUID())")
    let host = MemoryLine(air), line = MemoryLine(air)
    let desk = try CoachDesk(line: host)
    let player = PlayerRoom(line: line, folder: folder)
    player.tools = MemoryKeys()
    defer { player.leave(); desk.end(); try? FileManager.default.removeItem(at: folder) }
    player.join(desk.codes[0])
    try #require(player.state.fault == nil)
    line.connect(host)
    air.run()
    #expect(desk.state.phonesIn == 1)
    line.now += .seconds(7)
    player.checkCoach(at: line.now)
    line.now += .seconds(59)
    line.connect(host)
    air.run()
    #expect(desk.state.phonesIn == 0)
    line.now += .seconds(1)
    line.connect(host)
    air.run()
    desk.closeJoining()
    air.run()
    #expect(player.state.digits != nil)
    player.checkCoach(at: line.now + .seconds(70))
    #expect(player.state.radio == .ready)
}

@Test @MainActor func aSlowSignedReplyCancelsTheRealTimeout() async throws {
    let air = MemoryAir(), folder = repo.appending(path: "apps/ios/Packages/NearbyKit/.build/\(UUID())")
    let host = MemoryLine(air), line = MemoryLine(air)
    let desk = try CoachDesk(line: host)
    let player = PlayerRoom(line: line, folder: folder)
    player.tools = MemoryKeys()
    defer { player.leave(); desk.end(); try? FileManager.default.removeItem(at: folder) }
    player.join(desk.codes[0])
    line.connect(host)
    air.run()
    try await Task.sleep(for: .seconds(4))
    desk.closeJoining()
    air.run()
    try #require(player.state.digits != nil)
    try await Task.sleep(for: .seconds(3))
    #expect(player.state.radio == .ready)
    line.drop()
    line.connect(host)
    air.run()
    player.checkCoach(at: .now + .seconds(7))
    #expect(player.state.radio == .ready)
}

@Test @MainActor func rescanWhenTheFirstDeviceIsDueEvenIfTheOtherAppearsFirst() {
    let wait = DeviceWait(), first = UUID(), second = UUID(), start = ContinuousClock.now
    wait.skip(first, at: start)
    wait.skip(second, at: start + .seconds(10))
    #expect(wait.until(second, at: start + .seconds(11)) == start + .seconds(60))
    #expect(wait.until(first, at: start + .seconds(60)) == nil)
    #expect(wait.until(second, at: start + .seconds(60)) == start + .seconds(70))
}
