import DuckCore
import DuckKit
import Foundation
import Testing
@testable import NearbyKit

@MainActor private final class Practice {
    let air = MemoryAir()
    let host: MemoryLine
    let desk: CoachDesk
    let example: NearbyExample
    let folder = repo.appending(path: "apps/ios/Packages/NearbyKit/.build/\(UUID())")
    var players: [PlayerRoom] = []
    var lines: [MemoryLine] = []

    init(_ count: Int, beforeClosing: (Practice) -> Void = { _ in }) throws {
        let files = repo.appending(path: "content/made-up")
        let content = try Content(folder: files, constants: repo.appending(path: "contracts/constants.json"))
        example = try NearbyExample(content: content, scenes: Data(contentsOf: files.appending(path: "scenes.json")))
        host = MemoryLine(air)
        desk = try CoachDesk(line: host)
        #expect(desk.state.page == .codes)
        for i in 0..<count {
            let line = MemoryLine(air)
            let phone = PlayerRoom(line: line, folder: folder)
            phone.tools = MemoryKeys()
            phone.join(desk.codes[i])
            #expect(phone.state.radio == .searching)
            line.connect(host)
            players.append(phone)
            lines.append(line)
        }
        air.run()
        #expect(desk.state.phonesIn == count)
        beforeClosing(self)
        desk.closeJoining()
        #expect(desk.state.page == .digits && desk.state.digits == nil)
        air.run()
        try #require(desk.state.digits?.count == 6)
        #expect(players.allSatisfy { $0.state.page == .digits && $0.state.digits == desk.state.digits })
    }

    func finish() {
        players.forEach { $0.leave() }
        desk.end()
        try? FileManager.default.removeItem(at: folder)
    }

    func start() throws {
        desk.match()
        #expect(desk.state.page == .writing)
        for words in [" ", String(repeating: "a", count: 141)] {
            #expect(throws: Refusal.self) { try example.start(desk, sentence: words, goals: [.ignore]) }
        }
        #expect(throws: Refusal.self) { try example.start(desk, sentence: "Wait.", goals: []) }
        try example.start(desk, sentence: "Stay here.", goals: [.ignore])
        air.run()
        try #require(desk.state.page == .waiting)
        for player in players {
            #expect(player.state.page == .digits)
            player.sameDigits()
            #expect(player.state.page == .draw)
        }
    }

    func lockAll() throws {
        for phone in players {
            let round = try #require(phone.state.round?.round)
            let seat = try #require(phone.state.seat)
            let draft = Draft.staying(at: round.scene.start(of: seat))
            phone.draw(draft)
            #expect(phone.state.drawing == draft)
            phone.lock(draft)
            #expect(phone.state.page == .reason)
            phone.reason(Reason(word: "stay", basis: .chose))
            #expect(phone.state.page == .waiting)
        }
        air.run()
    }
}

@Test @MainActor func earlyJoinWaitsSeventyFiveSecondsAndPlays() throws {
    let t = try Practice(3) { table in
        let player = table.players[0]
        player.checkCoach(at: .now + .seconds(75))
        #expect(player.state.radio == .ready)
        #expect(table.desk.state.phonesIn == 3)
    }
    defer { t.finish() }
    try t.start()
    try t.lockAll()
    #expect(t.players[0].state.page == .reveal && t.desk.state.answers.count == 3)
}

@Test @MainActor func failedLockKeepsTheKeyAndDoesNotSend() throws {
    let t = try Practice(1)
    defer { t.finish() }
    try t.start()
    let player = t.players[0], line = t.lines[0]
    let id = try #require(player.savedID)
    let before = line.sent
    let blocked = t.folder.appending(path: id + ".new")
    try FileManager.default.createDirectory(at: blocked, withIntermediateDirectories: false)
    let round = try #require(player.state.round?.round)
    player.lock(.staying(at: round.scene.start(of: .one)))
    t.air.run()
    #expect(player.state.fault == RoomFault.notSaved.rawValue)
    #expect(line.sent == before && t.desk.state.lockedCount == 0)
    try #require((player.tools as? MemoryKeys)?.hasKey == true)
    try FileManager.default.removeItem(at: blocked)
    player.join(t.desk.codes[0])
    #expect(player.state.digits == t.desk.state.digits && !player.state.locked)
    line.connect(t.host)
    t.air.run()
    #expect(player.state.radio == .ready && player.state.fault == nil)
}

@Test @MainActor func screensUseTheSignedExampleForBothRounds() throws {
    let t = try Practice(5)
    defer { t.finish() }
    try t.start()
    t.desk.closeRound()
    #expect(t.desk.state.closedAt == nil && t.desk.state.fault != nil)
    try t.lockAll()
    let first = try #require(t.desk.state.round?.round)
    #expect(t.desk.state.page == .reveal && t.desk.state.reasons.count == 5)
    #expect(t.example.read(t.desk.state)?.result == .met)
    for player in t.players {
        #expect(player.state.page == .reveal)
        #expect(t.example.read(player.state)?.result == .met)
        var changed = player.state
        changed.roundJson = changed.roundJson?.replacingOccurrences(of: "5hz", with: "changed")
        #expect(t.example.read(changed) == nil)
    }
    t.desk.changeWords()
    #expect(t.desk.state.page == .writing)
    try t.example.start(t.desk, sentence: "Wait here.", goals: [.goAround, .oneClears])
    t.air.run()
    let second = try #require(t.desk.state.round?.round)
    #expect(first.id != second.id && first.scene.id != second.scene.id)
    #expect(t.players.allSatisfy { $0.state.page == .draw && $0.state.drawing == nil })
    try t.lockAll()
    #expect(t.example.read(t.desk.state)?.result == .missed)
    t.desk.finish()
    #expect(t.desk.state.page == .finished && t.desk.state.lastLine == "Wait here.")
}

@Test @MainActor func fewerThanThreeNeedPermissionAndEmptySeatsStayEmpty() throws {
    let t = try Practice(2)
    defer { t.finish() }
    try t.start()
    try t.lockAll()
    #expect(t.players.allSatisfy { $0.state.page == .ask && $0.state.answers.isEmpty })
    let closed = try #require(t.desk.state.closedAt)
    #expect(!t.desk.state.canGoOn(at: closed + .seconds(29)))
    #expect(t.desk.state.canGoOn(at: closed + .seconds(30)))
    t.players.forEach { $0.openAnyway() }
    t.air.run()
    #expect(t.desk.state.answers.count == 2)
    #expect(t.desk.state.seats == [.answered, .answered, .noAnswer, .noAnswer, .noAnswer])
    #expect(!t.desk.state.canGoOn(at: closed + .seconds(31)))
    #expect(t.players.allSatisfy { $0.state.page == .reveal && $0.state.answers.count == 2 })
}

@Test @MainActor func mismatchEndsAndPauseKeepsTheSeat() throws {
    let t = try Practice(1)
    defer { t.finish() }
    t.players[0].setActive(false)
    #expect(t.players[0].state.radio == .paused)
    t.players[0].setActive(true)
    #expect(t.players[0].state.radio == .searching)
    t.desk.mismatch()
    #expect(t.desk.state.page == .mismatch && t.desk.state.radio == .closed)
    t.players[0].leave()
    #expect(try PlayerRoom.savedRooms(in: t.folder).isEmpty)
}

@Test func onlyAnswersGetTimes() {
    var desk = DeskState()
    desk.seats = [.noAnswer, .lockedNotOpened, .openedLate, .didNotMatch, .refused]
    #expect(desk.rows == ["Seat 1. Did not lock.", "Seat 2. Locked but not opened.", "Seat 3. Opened late.",
                          "Seat 4. Arrow did not match the lock.", "Seat 5. Arrow refused."])
}

@Test @MainActor func returningToASavedDrawingChecksDigitsAgain() throws {
    let t = try Practice(1)
    defer { t.finish() }
    try t.start()
    let current = try #require(t.players[0].state.round)
    let draft = Draft.staying(at: current.round.scene.start(of: .one))
    t.players[0].draw(draft)
    let keys = t.players[0].tools
    let id = try #require(t.players[0].savedID)
    t.players[0].setActive(false)
    let returned = PlayerRoom(line: t.lines[0], folder: t.folder)
    t.players[0] = returned
    returned.tools = keys
    returned.comeBack(id)
    #expect(returned.state.page == .digits)
    t.lines[0].connect(t.host)
    t.air.run()
    returned.sameDigits()
    #expect(returned.state.page == .draw && returned.state.drawing == draft)
    returned.lock(draft)
    t.air.run()
    #expect(returned.state.page == .ask)
    t.desk.goOn()
    t.air.run()
    #expect(t.desk.state.rows.first == "Seat 1. Locked but not opened.")
    #expect(t.example.read(t.desk.state) == nil)
    returned.openAnyway()
    t.air.run()
    #expect(t.desk.state.rows.first == "Seat 1. Opened late. Stays put.")
}

@Test @MainActor func noAnswerShowsNoVerdict() async throws {
    let t = try Practice(3)
    defer { t.finish() }
    try t.start()
    try await Task.sleep(for: .seconds(31))
    t.desk.closeRound()
    t.air.run()
    let closed = try #require(t.desk.state.closedAt)
    #expect(t.desk.state.page == .waiting && !t.desk.state.canGoOn(at: closed))
    #expect(t.desk.state.canGoOn(at: closed + .seconds(30)))
    t.desk.goOn()
    t.air.run()
    #expect(t.desk.state.page == .reveal)
    #expect(t.desk.state.answers.isEmpty && t.desk.state.seats == Array(repeating: .noAnswer, count: 5))
    #expect(t.example.read(t.desk.state) == nil)
    #expect(t.players.allSatisfy { $0.state.page == .reveal && $0.state.answers.isEmpty })
}

@Test @MainActor func changingRadioStateKeepsTheDigitsPage() throws {
    let t = try Practice(1)
    defer { t.finish() }
    for status in [RadioState.off, .denied, .unsupported, .retrying, .searching, .ready] {
        t.lines[0].status(status)
        t.host.status(status)
        #expect(t.players[0].state.radio == status && t.desk.state.radio == status)
        #expect((status.message == nil) == (status == .ready))
        #expect(t.players[0].state.page == .digits && t.desk.state.page == .digits)
    }
}
