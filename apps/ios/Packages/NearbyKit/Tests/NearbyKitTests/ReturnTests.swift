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
    let old = try JSONEncoder().encode(["invite": invites[0], "state": "damaged"])
    try old.write(to: folder.appending(path: first.id + ".json"))
    let legacy = try RoomFile.read(first.id, in: folder)
    #expect(legacy.state == "damaged" && legacy.packet == nil)
    try second.save(state: "damaged")
    let player = PlayerRoom(line: MemoryLine(MemoryAir()), folder: folder)
    player.tools = MemoryKeys()
    #expect(PlayerRoom.savedSeat(second.id, in: folder) == .two)
    player.comeBack(first.id)
    #expect(player.state.fault == RoomFault.damaged.rawValue)
    player.leave()
    #expect(try PlayerRoom.savedRooms(in: folder) == [second.id])
    try Data().write(to: folder.appending(path: second.id + ".json"))
    player.comeBack(second.id)
    player.leave()
    #expect(try PlayerRoom.savedRooms(in: folder).isEmpty)
    try Data().write(to: folder.appending(path: second.id + ".new"))
    player.comeBack(second.id)
    player.leave()
    #expect(try FileManager.default.contentsOfDirectory(atPath: folder.path).isEmpty)
}

@Test @MainActor func lookAgainFindsTheCoachAndASavedListStillTimesOut() throws {
    let air = MemoryAir(), keys = MemoryKeys()
    let host = MemoryLine(air), fake = MemoryLine(air), line = MemoryLine(air)
    let desk = try CoachDesk(line: host)
    let folder = repo.appending(path: "apps/ios/Packages/NearbyKit/.build/\(UUID())")
    var player = PlayerRoom(line: line, folder: folder)
    player.tools = keys
    defer { player.leave(); desk.end(); try? FileManager.default.removeItem(at: folder) }
    player.join(desk.codes[0])
    let id = try #require(player.savedID)
    let invite = try SeatInvite.parse(NearbyWire.read(desk.codes[0]))
    var echo = false
    fake.open(service: NearbyWire.service(invite.room), role: .coach) { event in
        if echo, case let .got(id, text) = event { fake.send(text, to: id) }
    }
    line.connect(fake)
    air.run()
    player.checkCoach(at: .now + .seconds(6))
    #expect(player.state.canLookAgain && player.state.radio == .ready)
    player.lookAgain()
    #expect(!player.state.canLookAgain && player.state.radio == .retrying)
    line.connect(fake)
    #expect(player.state.radio == .retrying)
    line.connect(host)
    air.run()
    #expect(desk.state.phonesIn == 1)
    desk.closeJoining()
    air.run()
    try #require(player.state.digits != nil)
    player.setActive(false)
    player = PlayerRoom(line: line, folder: folder)
    player.tools = keys
    player.comeBack(id)
    try #require(player.state.phonesIn == 1)
    line.now += .seconds(10)
    for unsigned in [false, true] {
        echo = unsigned
        let start = ContinuousClock.now
        line.connect(fake)
        air.run()
        player.checkCoach(at: start + .seconds(6) - .nanoseconds(1))
        #expect(player.state.radio == .ready)
        player.checkCoach(at: .now + .seconds(6))
        #expect(player.state.radio == .retrying && !player.state.canLookAgain)
        line.now += .seconds(59)
        line.connect(fake)
        #expect(player.state.radio == .retrying)
        line.connect(host)
        air.run()
        player.checkCoach(at: .now + .seconds(70))
        #expect(player.state.radio == .ready)
        line.drop()
        line.now += .seconds(1)
    }
}

@Test @MainActor func questionAtSixSecondsAndLoneCoachReturnsAfterTen() throws {
    let air = MemoryAir(), folder = repo.appending(path: "apps/ios/Packages/NearbyKit/.build/\(UUID())")
    let host = MemoryLine(air), line = MemoryLine(air)
    let desk = try CoachDesk(line: host)
    let player = PlayerRoom(line: line, folder: folder)
    player.tools = MemoryKeys()
    defer { player.leave(); desk.end(); try? FileManager.default.removeItem(at: folder) }
    player.join(desk.codes[0])
    let start = ContinuousClock.now
    line.connect(host)
    air.run()
    #expect(desk.state.phonesIn == 1)
    player.checkCoach(at: start + .seconds(6) - .nanoseconds(1))
    #expect(!player.state.canLookAgain)
    player.lookAgain()
    #expect(player.state.radio == .ready)
    player.checkCoach(at: .now + .seconds(6))
    #expect(player.state.canLookAgain && player.state.radio == .ready)
    player.lookAgain()
    player.lookAgain()
    #expect(!player.state.canLookAgain && player.state.radio == .retrying)
    line.now += .seconds(10) - .nanoseconds(1)
    line.connect(host)
    air.run()
    #expect(desk.state.phonesIn == 0)
    line.now += .nanoseconds(1)
    line.connect(host)
    air.run()
    #expect(desk.state.phonesIn == 1 && player.state.seat == .one)
    player.checkCoach(at: .now + .seconds(6))
    #expect(player.state.canLookAgain)
    line.drop()
    #expect(!player.state.canLookAgain)
    line.connect(host)
    air.run()
    player.checkCoach(at: .now + .seconds(6))
    #expect(player.state.canLookAgain)
    desk.closeJoining()
    air.run()
    #expect(!player.state.canLookAgain && player.state.digits != nil)
    player.lookAgain()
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
    wait.skip(first, for: .seconds(60), at: start)
    wait.skip(second, for: .seconds(60), at: start + .seconds(10))
    #expect(wait.until(second, at: start + .seconds(11)) == start + .seconds(60))
    #expect(wait.until(first, at: start + .seconds(60)) == nil)
    #expect(wait.until(second, at: start + .seconds(60)) == start + .seconds(70))
}

@Test @MainActor func backReleasesThePhoneAndKeepsTheSeat() throws {
    let folder = repo.appending(path: "apps/ios/Packages/NearbyKit/.build/\(UUID())")
    defer { try? FileManager.default.removeItem(at: folder) }
    let air = MemoryAir(), keys = MemoryKeys()
    let desk = try CoachDesk(line: MemoryLine(air))
    defer { desk.end() }
    let player = PlayerRoom(line: MemoryLine(air), folder: folder)
    player.tools = keys
    player.join(desk.codes[0])
    let id = try #require(player.savedID)
    player.back()
    #expect(player.state.radio == .closed)
    let next = PlayerRoom(line: MemoryLine(air), folder: folder)
    next.tools = keys
    next.comeBack(id, active: false)
    #expect(next.state.seat == .one)
    next.leave()
    #expect(try PlayerRoom.savedRooms(in: folder).isEmpty)
}
