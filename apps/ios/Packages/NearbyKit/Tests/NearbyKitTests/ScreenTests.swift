import DuckCore
import DuckKit
import Foundation
import Observation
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
        try example.start(desk, sentence: Sentences.first, goals: [.ignore])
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
            phone.askReason(draft)
            air.run()
            #expect(phone.state.page == .reason && !phone.state.locked)
            #expect(desk.state.lockedCount == seat.rawValue - 1)
            let word = try #require(phone.state.round?.choices.first)
            phone.confirm(Reason(word: word, basis: .chose))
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
    let round = try #require(player.state.round?.round)
    let draft = Draft.staying(at: round.scene.start(of: .one))
    player.askReason(draft)
    try #require(player.state.page == .reason)
    let blocked = t.folder.appending(path: id + ".new")
    try FileManager.default.createDirectory(at: blocked, withIntermediateDirectories: false)
    player.confirm(nil)
    t.air.run()
    #expect(player.state.fault == RoomFault.notSaved.rawValue)
    #expect(player.state.page == .reopen)
    player.askReason(draft)
    player.confirm(nil)
    #expect(player.state.page == .reopen)
    #expect(line.sent == before && t.desk.state.lockedCount == 0)
    try #require((player.tools as? MemoryKeys)?.hasKey == true)
    try FileManager.default.removeItem(at: blocked)
    player.comeBack(id)
    #expect(player.state.page == .digits && player.state.drawing == draft)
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
    #expect(t.desk.state.reasons[.five] == Reason(word: "somebody", basis: .chose))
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
    returned.askReason(draft)
    returned.backToArrow()
    #expect(returned.state.page == .draw && returned.state.drawing == draft)
    returned.askReason(draft)
    returned.confirm(nil)
    t.air.run()
    #expect(returned.state.page == .ask)
    t.desk.goOn()
    t.air.run()
    #expect(t.desk.state.rows.first == "Seat 1. Locked but not opened.")
    #expect(t.example.read(t.desk.state) == nil)
    returned.openAnyway()
    t.air.run()
    #expect(t.desk.state.rows.first == "Seat 1. Opened late. Stays put.")
    #expect(t.desk.state.reasons.isEmpty)
}

@Test @MainActor func noAnswerShowsNoVerdict() async throws {
    let t = try Practice(3)
    defer { t.finish() }
    try t.start()
    let round = try #require(t.players[0].state.round?.round)
    t.players[0].askReason(.staying(at: round.scene.start(of: .one)))
    #expect(t.players[0].state.page == .reason)
    try await Task.sleep(for: .seconds(31))
    t.desk.closeRound()
    t.air.run()
    let closed = try #require(t.desk.state.closedAt)
    #expect(t.desk.state.page == .waiting && !t.desk.state.canGoOn(at: closed))
    #expect(t.desk.state.canGoOn(at: closed + .seconds(30)))
    #expect(t.players.allSatisfy { $0.state.page == .waiting })
    t.desk.goOn()
    t.air.run(until: { t.players[0].state.page == .reveal })
    #expect(t.players[0].state.goals == .notOpened)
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

@Test @MainActor func startWaitsForAConnectedPhone() throws {
    let t = try Practice(1)
    defer { t.finish() }
    t.desk.match()
    t.lines[0].drop()
    func start() throws { try t.example.start(t.desk, sentence: "Stay here.", goals: [.ignore]) }
    try start()
    #expect(t.desk.state.fault == "No phone is connected. Wait for one to come back.")
    try #require(t.desk.state.page == .writing && t.desk.state.round == nil)
    t.lines[0].connect(t.host)
    try start()
    #expect(t.desk.state.page == .writing)
    t.air.run()
    try start()
    t.air.run()
    #expect(t.desk.state.signedRound != nil && t.desk.state.page == .waiting)
}

@Test @MainActor func checkedDigitsStayAvailableUntilFinish() throws {
    let t = try Practice(3)
    defer { t.finish() }
    let digits = try #require(t.desk.state.digits)
    #expect(t.desk.state.checkedDigits == nil)
    t.desk.match()
    #expect(t.desk.state.checkedDigits == digits)
    try t.start()
    #expect(t.desk.state.checkedDigits == digits)
    try t.lockAll()
    #expect(t.desk.state.checkedDigits == digits)
    t.desk.finish()
    #expect(t.desk.state.checkedDigits == nil)
}

@Test @MainActor func coachNamesOnlyMissingSeats() throws {
    let t = try Practice(4) { t in
        t.lines[1].drop()
        #expect(t.desk.state.missingText == "Seat 2 left. Their phone can come back until everyone is in.")
        t.lines[3].drop()
        #expect(t.desk.state.missingText == "Seats 2 and 4 left. Their phones can come back until everyone is in.")
        for i in [1, 3] { t.lines[i].connect(t.host) }
        t.air.run()
        #expect(t.desk.state.missingText == nil)
    }
    defer { t.finish() }
    var waiting = t.desk.state
    waiting.digits = nil
    waiting.missing = [2]
    #expect(waiting.missingText == "Waiting for seat 2.")
    waiting.missing = [2, 4]
    #expect(waiting.missingText == "Waiting for seats 2 and 4.")
}

@Test func smallRoomAsksOnlyForAnArrowThatWasLocked() {
    var state = PlayerState()
    #expect(state.openLabel == "Show the arrows")
    #expect(state.openQuestion == "Show arrows before three phones sign?")
    state.locked = true
    #expect(state.openLabel == "Open mine now")
    #expect(state.openQuestion == "Open your arrow before three phones sign?")
}

/// An open menu loses the finger when the page behind it is drawn again.
@MainActor @Test func aQuietSecondDoesNotRedrawThePage() async throws {
    let practice = try Practice(5)
    defer { practice.finish() }
    try practice.start()
    let phone = practice.players[0]
    let changed = Changed()
    withObservationTracking { _ = phone.state } onChange: { changed.yes = true }
    try await Task.sleep(for: .seconds(2.5))
    #expect(!changed.yes)
    let seat = try #require(phone.state.seat)
    let round = try #require(phone.state.round?.round)
    phone.draw(.staying(at: round.scene.start(of: seat)))
    #expect(changed.yes)
}

private final class Changed: @unchecked Sendable { var yes = false }
