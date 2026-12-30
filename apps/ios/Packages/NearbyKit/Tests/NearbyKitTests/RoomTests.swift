import DuckCore
import DuckKit
import Foundation
import Testing
@testable import NearbyKit

@MainActor private final class Table {
    let air = MemoryAir()
    let host: MemoryLine
    let desk: CoachDesk
    let folder = repo.appending(path: "apps/ios/Packages/NearbyKit/.build/\(UUID())")
    var lines: [MemoryLine] = []
    var players: [PlayerRoom] = []
    let goals = #"[{"who":"any","how":"ignore","grade":"best"}]"#

    init() throws {
        host = MemoryLine(air)
        desk = try CoachDesk(line: host)
    }

    func finish() {
        for player in players { player.leave() }
        desk.end()
        try? FileManager.default.removeItem(at: folder)
    }

    func start(_ count: Int = 5) throws {
        for i in 0..<count {
            let line = MemoryLine(air)
            lines.append(line)
            let player = PlayerRoom(line: line, folder: folder)
            players.append(player)
            player.join(desk.codes[i])
            try #require(player.state.fault == nil)
            line.connect(host)
        }
        air.run()
        try #require(desk.state.phonesIn == count)
        desk.closeJoining()
        air.run()
        let agree = desk.state.digits?.count == 6 && players.allSatisfy { $0.state.digits == desk.state.digits }
        try #require(agree)
        players.forEach { $0.sameDigits() }
        try play(1)
    }

    func play(_ number: Int) throws {
        var round = try roundFields()
        round["id"] = "made-up-round-\(number)"
        desk.startRound(try json(round), goals: goals)
        air.run()
        try #require(desk.state.fault == nil)
        let ready = players.allSatisfy { $0.state.round?.round.id == round["id"] as? String && !$0.state.locked }
        try #require(ready)
    }

    func draft(_ index: Int) -> Draft {
        Draft(path: [Point(x: 2, y: Double(2 * (index + 1))), Point(x: 21, y: 3)], leaveAt: 1)
    }

    func lock(_ index: Int) {
        players[index].lock(draft(index))
    }

    func restart(_ index: Int) throws {
        players[index].setActive(false)
        let id = try #require(players[index].savedID)
        players[index] = PlayerRoom(line: lines[index], folder: folder)
        players[index].comeBack(id)
        lines[index].connect(host)
        air.run()
    }
}

@Test @MainActor func twoWholeRoundsInSingleBytes() throws {
    let t = try Table()
    defer { t.finish() }
    t.air.pieceSize = 1
    try t.start()
    for number in 1...2 {
        if number == 2 { try t.play(number) }
        t.players[0].lock(t.draft(0), reason: Reason(word: "kettle", basis: .chose))
        for i in 1..<4 { t.lock(i) }
        t.air.run()
        #expect(t.desk.state.lockedCount == 4)
        #expect(t.desk.state.answers.isEmpty && t.desk.state.reasons.isEmpty)
        #expect(t.players.allSatisfy { $0.state.answers.isEmpty && $0.state.seats == nil })
        t.lock(4)
        t.air.run()
        let complete = t.desk.state.answers.count == 5 && t.desk.state.reasons.count == 1 &&
            t.players.allSatisfy { player in
                player.state.seats == Array(repeating: .answered, count: 5) &&
                player.state.answers.count == 5 && player.state.answers.allSatisfy { $0.draft.leaveAt == 1 } &&
                player.state.goals == .opened(goalsJson: t.goals) && player.state.warnings.isEmpty
            }
        #expect(complete)
    }
}

@Test @MainActor func dropsBeforeLockAfterLockAndDuringOpening() throws {
    let t = try Table()
    defer { t.finish() }
    try t.start()
    t.players[0].draw(t.draft(0), choice: ToolChoice(at: 0.65))
    try t.restart(0)
    #expect(t.players[0].toolChoice?.at == 0.65)
    let restored = t.players[0].state.drawing == t.draft(0)
    #expect(restored)
    t.lock(0)
    t.air.run()
    t.lines[0].drop(keepAtCoach: true)
    #expect(t.players[0].state.radio == .retrying)
    t.lines[0].connect(t.host)
    t.air.run()
    t.lines[0].finishOldDrop()
    #expect(t.players[0].state.locked && t.desk.state.lockedCount == 1)
    for i in 1..<5 { t.lock(i) }
    t.air.run(until: { t.players[0].state.seats != nil })
    try #require(t.players[0].state.seats != nil && t.desk.state.seats == nil)
    t.lines[0].drop()
    t.air.run()
    #expect(t.desk.state.seats?.first == .lockedNotOpened)
    t.lines[0].connect(t.host)
    t.air.run()
    #expect(t.desk.state.seats?.first == .openedLate)
    #expect(t.players.allSatisfy { $0.state.answers.count == 5 })
}

@Test @MainActor func silentPhoneDoesNotHoldUpOthers() async throws {
    let t = try Table()
    defer { t.finish() }
    try t.start()
    t.lines[4].silent = true
    for i in 0..<4 { t.lock(i) }
    t.air.run()
    t.desk.closeRound()
    #expect(t.desk.state.fault != nil)
    // Both sides use the real core's clock. A missing lock needs 30 seconds on each.
    try await Task.sleep(for: .seconds(31))
    t.desk.closeRound()
    t.air.run()
    t.desk.goOn()
    t.air.run()
    #expect(t.desk.state.seats?.last == .noAnswer)
    #expect(t.desk.state.answers.count == 4)
    #expect(t.players.prefix(4).allSatisfy { $0.state.answers.count == 4 })
}

@Test @MainActor func twoPhonesNeedATap() throws {
    let t = try Table()
    defer { t.finish() }
    try t.start(2)
    t.lock(0)
    t.lock(1)
    t.air.run()
    #expect(t.players.allSatisfy { $0.state.missing != nil && $0.state.answers.isEmpty })
    t.players.forEach { $0.openAnyway() }
    t.air.run()
    #expect(t.desk.state.answers.count == 2)
}

@Test @MainActor func cannotSaveSendsNothing() throws {
    let t = try Table()
    defer { t.finish() }
    try t.start(1)
    let before = t.lines[0].sent
    let id = try #require(t.players[0].savedID)
    let next = t.folder.appending(path: id + ".new")
    try FileManager.default.createDirectory(at: next, withIntermediateDirectories: false)
    t.lock(0)
    t.air.run()
    #expect(t.lines[0].sent == before && t.desk.state.lockedCount == 0)
    #expect(t.players[0].state.fault == "Not saved. Make space on this phone, then reopen the room.")
    try FileManager.default.removeItem(at: next)
    try t.restart(0)
    #expect(!t.players[0].state.locked)
    t.lock(0)
    t.air.run()
    #expect(t.desk.state.lockedCount == 1)
}

@Test @MainActor func separateRoomsAndLeaveErasesOnlyOneKey() throws {
    let t = try Table()
    defer { t.finish() }
    try t.start(1)
    let other = try CoachDesk(line: MemoryLine(t.air))
    defer { other.end() }
    let player = PlayerRoom(line: MemoryLine(t.air), folder: t.folder)
    defer { player.leave() }
    player.join(other.codes[0])
    let first = try #require(t.players[0].savedID)
    let second = try #require(player.savedID)
    #expect(first != second)
    let ids = try PlayerRoom.savedRooms(in: t.folder)
    #expect(ids.count == 2)
    let copy = try Data(contentsOf: t.folder.appending(path: first + ".json"))
    t.players[0].leave()
    let left = try PlayerRoom.savedRooms(in: t.folder)
    #expect(left == [second])
    try copy.write(to: t.folder.appending(path: first + ".json"))
    t.players[0].comeBack(first)
    #expect(t.players[0].state.fault == "This phone lost its key. Start a new room.")
    player.leave()
    try FileManager.default.removeItem(at: t.folder.appending(path: first + ".json"))
    #expect(try FileManager.default.contentsOfDirectory(atPath: t.folder.path).isEmpty)
}
