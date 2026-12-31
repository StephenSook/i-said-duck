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
    let content: Content
    let folder = repo.appending(path: "apps/ios/Packages/NearbyKit/.build/\(UUID())")
    var players: [PlayerRoom] = []
    var lines: [MemoryLine] = []

    init(_ count: Int, beforeClosing: (Practice) -> Void = { _ in }) throws {
        let files = repo.appending(path: "content/made-up")
        content = try Content(folder: files, constants: repo.appending(path: "contracts/constants.json"))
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

    func lockAll(feel: Reason.Feel? = nil) throws {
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
            phone.confirm(Reason(word: word, basis: .chose, feel: feel))
            #expect(phone.state.page == .waiting)
        }
        air.run()
    }
}

@Test @MainActor func roundAlertComesFromTheLineAndEndsOnLock() throws {
    let t = try Practice(3)
    defer { t.finish() }
    try t.start()
    let player = t.players[0]
    var changes: [Bool] = []
    player.roundAlerts.show = { changes.append($0) }
    player.roundAlerts.away = true
    try t.lockAll()
    #expect(changes.isEmpty)
    t.desk.changeWords(t.example)
    try t.example.start(t.desk, sentence: "Wait here.", goals: [.goAround])
    t.air.run()
    #expect(changes == [true])
    try t.lockAll()
    #expect(changes == [true, false])
}

@Test @MainActor func nearbySendsTheWordWithoutFeel() throws {
    let t = try Practice(3)
    defer { t.finish() }
    try t.start()
    try t.lockAll(feel: .guessing)
    #expect(t.desk.state.page == .reveal)
    for seat in [Seat.one, .two, .three] {
        #expect(t.desk.state.reasons[seat] == Reason(word: "somebody", basis: .chose))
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

@Test @MainActor func everyOfflinePairKeepsItsPartner() throws {
    let files = repo.appending(path: "content/made-up")
    let content = try Content(folder: files, constants: repo.appending(path: "contracts/constants.json"))
    var played = Set<String>()
    for map in content.examples {
        let example = try NearbyExample(content: map, scenes: Data(contentsOf: files.appending(path: map.sceneFile)))
        for first in map.choices() {
            let t = try Practice(3)
            defer { t.finish() }
            t.desk.match()
            let opening = map.opening(first.scene.id)
            for id in [first.scene.id, first.similarId] {
                if id != first.scene.id {
                    t.desk.changeWords(example)
                    #expect(example.choices(t.desk.state).first?.scene.id == id)
                }
                try example.start(t.desk, sentence: opening.words, goals: [opening.goal],
                                  sceneID: id == first.scene.id ? id : nil)
                t.air.run()
                if id == first.scene.id { t.players.forEach { $0.sameDigits() } }
                for player in t.players {
                    let round = try #require(player.state.round?.round)
                    #expect(round.scene.id == id)
                    #expect(round.wording == opening.words)
                }
                try t.lockAll()
                played.insert(id)
            }
        }
    }
    #expect(played.count == 12)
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
    t.desk.changeWords(t.example)
    #expect(t.desk.state.page == .writing)
    try t.example.start(t.desk, sentence: "Wait here.", goals: [.goAround, .oneClears])
    t.air.run()
    let second = try #require(t.desk.state.round?.round)
    #expect(first.id != second.id && first.scene.id != second.scene.id)
    #expect(t.players.allSatisfy { $0.state.page == .draw && $0.state.drawing == nil })
    try t.lockAll()
    #expect(t.example.read(t.desk.state)?.result == .missed)
    #expect(throws: Refusal.self) { try t.desk.finish(t.example, plan: LastLine()) }
    try t.desk.finish(t.example, plan: LastLine(leftOpen: true))
    #expect(t.desk.state.page == .finished && t.desk.state.card?.text.contains("Still open: nobody has this job.") == true)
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

@Test func onlyAnswersGetTimes() throws {
    let map = try practiceMap()
    var desk = DeskState()
    desk.seats = [.noAnswer, .lockedNotOpened, .openedLate, .didNotMatch, .refused]
    #expect(desk.rows(in: map.world) == ["Seat 1. Did not lock.", "Seat 2. Locked but not opened.", "Seat 3. Opened late.",
                          "Seat 4. Arrow did not match the lock.", "Seat 5. Arrow refused."])
}

@Test @MainActor func returningToASavedDrawingChecksDigitsAgain() throws {
    let t = try Practice(1)
    defer { t.finish() }
    try t.start()
    let current = try #require(t.players[0].state.round)
    let draft = Draft.staying(at: current.round.scene.start(of: .one))
    let choice = ToolChoice(at: 0.65)
    t.players[0].draw(draft, choice: choice)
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
    #expect(returned.toolChoice == choice)
    returned.askReason(draft, choice: choice)
    returned.backToArrow()
    #expect(returned.state.page == .draw && returned.state.drawing == draft)
    #expect(returned.toolChoice == choice)
    returned.askReason(draft, choice: choice)
    returned.confirm(nil)
    t.air.run()
    #expect(returned.state.page == .ask)
    t.desk.goOn()
    t.air.run()
    #expect(t.desk.state.rows(in: t.content.world).first == "Seat 1. Locked but not opened.")
    #expect(t.example.read(t.desk.state) == nil)
    returned.openAnyway()
    t.air.run()
    #expect(t.desk.state.rows(in: t.content.world).first == "Seat 1. Opened late. Stays put \(t.content.world.location(draft.path[0])).")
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
    #expect(throws: Refusal.self) { try t.desk.finish(t.example, plan: LastLine(who: "Seat 1")) }
    try t.desk.finish(t.example, plan: LastLine(leftOpen: true))
    t.air.run()
    #expect(t.players.allSatisfy { $0.state.card?.text == "Still open: nobody has this job." })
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

@Test @MainActor func checkedDigitsStayAvailableAfterFinish() throws {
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
    try t.desk.finish(t.example, plan: LastLine(leftOpen: true))
    let available = t.desk.state.checkedDigits == digits
    #expect(available)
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
    let start = ContinuousClock.now
    waiting.waitingSince = start
    #expect(!waiting.canRestart(at: start + .seconds(29)))
    #expect(waiting.canRestart(at: start + .seconds(30)))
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

@Test @MainActor func changeWordsNeverReturnsToRoundOne() throws {
    let t = try Practice(3)
    defer { t.finish() }
    try t.start()
    var seen = Set<String>()
    for turn in 1...4 {
        if turn > 1 {
            t.desk.changeWords(t.example)
            try t.example.start(t.desk, sentence: "Stay here.", goals: [.ignore])
            t.air.run()
        }
        let scene = try #require(t.desk.state.round?.round.scene)
        #expect(scene.madeUp)
        let fresh = seen.insert(scene.id).inserted
        #expect(fresh, "Round \(turn) repeated a scene.")
        try t.lockAll()
        try #require(t.desk.state.page == .reveal)
        if turn == 2 { #expect(t.example.choices(t.desk.state).count == 1) }
    }
    #expect(t.example.choices(t.desk.state).isEmpty)
    t.desk.changeWords(t.example)
    #expect(t.desk.state.page == .reveal)
    #expect(throws: RoomFault.self) {
        try t.example.start(t.desk, sentence: "Go.", goals: [.ignore])
    }
}

@Test @MainActor func allFiveGetTheSecondHabitsTeamPlan() throws {
    let t = try Practice(5)
    defer { t.finish() }
    t.desk.match()
    let choices = t.example.choices(t.desk.state)
    try #require(choices.count == 2)
    let selected = choices[1]
    let other = try #require(t.content.habits.first { $0.id == selected.habitId })
    try t.example.start(t.desk, sentence: "Keep watch.", goals: [.ignore], sceneID: selected.scene.id)
    t.air.run()
    t.players.forEach { $0.sameDigits() }
    try t.lockAll()
    let round = try #require(t.desk.state.round?.round)
    #expect(round.notes.early == other.early)
    #expect(t.example.choices(t.desk.state).first?.scene.id == selected.similarId)
    let digits = try #require(t.desk.state.digits)
    let invite = try SeatInvite.parse(NearbyWire.read(t.desk.codes[0]))
    let shown = try #require(t.example.read(t.desk.state))
    try #require(shown.team == .ignore)
    try t.desk.finish(t.example, plan: shown.suggestedLine.cardJob(shown.team, pick: false))
    t.air.run()
    let card = try #require(t.desk.state.card)
    #expect(card.text == "Nobody uses an ability here when we go in unless they move it.")
    #expect(t.players.allSatisfy { $0.state.card?.text == card.text })
    #expect(t.desk.state.radio == .ready)
    #expect(card.habit == other)
    #expect(card.shareText.contains("Room with no internet"))
    #expect(card.shareText.contains(Sentences.madeUp))
    for row in other.countLines { #expect(card.shareText.contains(row)) }
    for value in [digits, round.id, invite.room, invite.roomKey, invite.seatCode] + t.desk.codes {
        #expect(!card.shareText.contains(value))
    }
}

// madeUp: true
@Test func lateArrowFromAnOlderCoach() {
    let missing = "No arrow from you in this one."
    let refused = "Your arrow was refused."
    let card = NearbyCard(text: "Wait.", personal: [missing, refused, "Wait. " + missing, "", ""])
    #expect(card.line(for: .one, locked: false) == missing)
    #expect(card.line(for: .two, locked: true) == refused)
    #expect(card.line(for: .three, locked: true) == "Wait. Your arrow did not reach the coach in time.")
}

@Test @MainActor func lateArrowOnTheFinalCard() throws {
    for count in [1, 2] {
        let t = try Practice(count)
        defer { t.finish() }
        try t.start()
        try t.lockAll()
        if count == 2 {
            t.players[1].openAnyway()
            t.air.run()
        }
        t.players[0].openAnyway()
        t.lines[0].drop()
        t.air.run()
        t.desk.goOn()
        t.air.run()
        try #require(t.desk.state.seats?.first == .lockedNotOpened)
        #expect(!t.desk.shouldConfirmClose)
        if count == 2 {
            let plan = LastLine(who: "Seat 2", withWhat: "a drone", when: "now", skipIf: "they move it")
            let late = try t.example.card(t.desk.state, codes: [], plan: plan).1.personal[0]
            #expect(late.contains(NearbyCard.lateArrow) && late != NearbyCard.lateArrow) // The job in the plan stays.
        }
        try t.desk.finish(t.example, plan: LastLine(leftOpen: true))
        #expect(t.desk.shouldConfirmClose)
        t.lines[0].connect(t.host)
        #expect(t.desk.shouldConfirmClose)
        t.air.run()
        #expect(t.desk.shouldConfirmClose) // Sent, but it may still be on its way.
        t.desk.settling = .zero
        #expect(!t.desk.shouldConfirmClose)
        let card = try #require(t.players[0].state.card)
        #expect(card.personal[0] == "Your arrow did not reach the coach in time.")
        #expect(card.personal[2] == "No arrow from you in this one.")
        if count == 2 { #expect(card.personal[1] == "Stay where you start.") }
        t.lines[0].drop()
        t.air.run()
        #expect(!t.desk.shouldConfirmClose) // It has its card, so it may hang up.
    }
}

@Test @MainActor func twoLinesFromOnePhoneCannotStandInForAnother() throws {
    let t = try Practice(3)
    defer { t.finish() }
    try t.start()
    try t.lockAll()
    t.air.run()
    t.lines[0].drop(keepAtCoach: true)
    t.lines[0].connect(t.host)
    t.air.run()
    t.lines[1].drop()
    t.air.run()
    try t.desk.finish(t.example, plan: LastLine(leftOpen: true))
    t.air.run()
    #expect(t.players[0].state.card != nil)
    #expect(t.players[1].state.card == nil)
    t.desk.settling = .zero
    #expect(t.desk.shouldConfirmClose)
    t.lines[0].finishOldDrop()
    t.lines[1].connect(t.host)
    t.air.run()
    #expect(t.players[1].state.card != nil)
    #expect(!t.desk.shouldConfirmClose)
}

@Test @MainActor func twoPlayersOpenOneAtATimeThenFinish() throws {
    let t = try Practice(2)
    defer { t.finish() }
    try t.start()
    try t.lockAll()
    try #require(t.players.allSatisfy { $0.state.page == .ask })
    #expect(t.desk.state.answers.isEmpty)
    #expect(t.players.allSatisfy { $0.state.missing?.isEmpty == true })
    t.players[0].openAnyway()
    t.air.run()
    #expect(t.players[1].state.page == .ask)
    #expect(t.desk.state.answers.allSatisfy { $0.seat == .one })
    t.players[1].openAnyway()
    t.air.run()
    for player in t.players {
        #expect(player.state.page == .reveal)
        #expect(player.state.countdown == nil)
        let clock = try #require(t.example.read(player.state).map(t.example.clock))
        #expect(clock.ribbons.map(\.id) == [.one, .two])
        #expect(clock.ribbon(of: .three) == nil)
        #expect(!clock.playback(at: clock.start).tick(playing: true, reducedMotion: false))
    }
    #expect(t.desk.state.countdown == nil)
    #expect(t.example.read(t.desk.state).map(t.example.clock)?.ribbons.count == 2)
    var plan = LastLine(who: "Seat 3", withWhat: "a drone", when: "now", skipIf: "they move it")
    #expect(throws: Refusal.self) { try t.desk.finish(t.example, plan: plan) }
    plan.who = "Seat 1"
    t.lines[1].drop()
    try t.desk.finish(t.example, plan: plan)
    t.air.run()
    let card = try #require(t.desk.state.card)
    #expect(t.players[0].state.card?.text == card.text)
    #expect(t.players[0].state.card?.personal[0].hasPrefix("This is your job.") == true)
    #expect(t.players[1].state.card == nil)
    t.lines[1].connect(t.host)
    t.air.run()
    #expect(t.players[1].state.card?.text == card.text)
    #expect(t.players[1].state.card?.personal[1].contains("as you chose") == true)
}

@Test @MainActor func countdownBelongsToTheFirstCompleteReveal() throws {
    let t = try Practice(3)
    defer { t.finish() }
    try t.start()
    #expect(t.desk.state.countdown == nil)
    try t.lockAll()
    let start = try #require(t.desk.state.countdown)
    #expect(t.players.allSatisfy { $0.state.countdown != nil })
    #expect(t.air.waiting.isEmpty)
    #expect(start.number(at: start.began, reducedMotion: true) == nil)
    for i in 0...3 {
        let number = start.number(at: start.began + .milliseconds(i * 700), reducedMotion: false)
        #expect(number == (i == 3 ? nil : 3 - i))
    }
    var partial = t.desk.state
    partial.answers.removeLast()
    #expect(!partial.canCount)
    t.desk.changeWords(t.example)
    try t.example.start(t.desk, sentence: "Wait.", goals: [.ignore])
    t.air.run()
    #expect(t.desk.state.countdown == nil)
    #expect(t.players.allSatisfy { $0.state.countdown == nil })
}

@Test func sleepOutsideAnActiveRoom() {
    for status in [LiveSeat.Status.joining, .online, .retrying, .stopped, .paused, .finished] {
        let room = RoomWake.live(status, failed: false)
        #expect(room.keepOn(active: true, visible: true) == [.joining, .online, .retrying].contains(status))
        #expect(!room.keepOn(active: false, visible: true))
        #expect(!room.keepOn(active: true, visible: false))
        #expect(!RoomWake.live(status, failed: true).keepOn(active: true, visible: true))
    }
    var state = DeskState()
    state.radio = .ready
    for page in [DeskState.Page.codes, .digits, .writing, .waiting, .reveal, .finished, .mismatch] {
        state.page = page
        #expect(state.wake.keepOn(active: true, visible: true) == (page != .finished && page != .mismatch))
    }
    var phone = PlayerState()
    phone.seat = .one
    for radio in [RadioState.searching, .ready, .retrying, .off, .denied, .unsupported, .paused, .closed] {
        phone.radio = radio
        #expect(phone.wake.keepOn(active: true, visible: true) == [.searching, .ready, .retrying].contains(radio))
    }
    phone.radio = .ready
    phone.fault = "Stopped."
    #expect(!phone.wake.keepOn(active: true, visible: true))
    #expect(!RoomWake.outside.keepOn(active: true, visible: true))
}

@Test(arguments: [3, 5]) @MainActor func replayTicksOnlyDuringCoverage(players: Int) throws {
    let t = try Practice(players)
    defer { t.finish() }
    try t.start()
    let scene = try #require(t.desk.state.round?.round.scene)
    let route = try #require(t.content.places[scene.id]?.first { $0.name == "The corner" }?.routeFrom[.two])
    for phone in t.players {
        let seat = try #require(phone.state.seat)
        phone.lock(seat == .two ? Draft(path: route, leaveAt: 6) : .staying(at: scene.start(of: seat)))
    }
    t.air.run()
    let readings = [t.example.read(t.desk.state)] + t.players.map { t.example.read($0.state) }
    for reading in readings {
        let clock = t.example.clock(try #require(reading))
        let open = clock.playback(at: clock.start)
        let covered = clock.playback(at: clock.covered)
        // The "ignore" goal needs all five answers, even when the path reaches the spot.
        if players < 5 {
            #expect(open.status == .unsure && covered.status == .unsure)
            #expect(!covered.tick(playing: true, reducedMotion: false))
            continue
        }
        #expect(open.status == .open && !open.tick(playing: true, reducedMotion: false))
        #expect(covered.status == .covered && covered.tick(playing: true, reducedMotion: false))
        #expect(!covered.tick(playing: true, reducedMotion: true))
        #expect(!covered.tick(playing: false, reducedMotion: false))
    }
}

@Test @MainActor func roomDetailsPastedIntoTheSentenceStayOffTheCard() throws {
    let t = try Practice(3)
    defer { t.finish() }
    t.desk.match()
    let digits = try #require(t.desk.state.digits)
    let invite = try SeatInvite.parse(NearbyWire.read(t.desk.codes[0]))
    let words = "Stay here. \(digits) \(invite.seatCode)"
    try t.example.start(t.desk, sentence: words, goals: [.ignore])
    #expect(t.example.bigScreen(t.desk) == .waiting(nil))
    t.air.run()
    t.players.forEach { $0.sameDigits() }
    try t.lockAll()
    let id = try #require(t.desk.state.round?.round.id)
    guard case .open(let map) = t.example.bigScreen(t.desk, visibleRound: id) else { Issue.record("Missing map"); return }
    #expect(map.arrows.count == 3)
    #expect(!map.words.contains(digits) && !map.words.contains(invite.seatCode))
    let plan = LastLine(who: "Seat 1", withWhat: digits, when: invite.seatCode, skipIf: "they move it")
    #expect(throws: Refusal.self) { try t.desk.finish(t.example, plan: plan) }
    try t.desk.finish(t.example, plan: LastLine(leftOpen: true))
    let card = try #require(t.desk.state.card)
    let safe = [card.text, card.shareText].allSatisfy { line in
        line.contains("Still open:") && !line.contains(digits) && !line.contains(invite.seatCode)
    }
    #expect(safe)
}

@Test @MainActor func nearbyExtras() throws {
    let t = try Practice(3)
    defer { t.finish() }
    #expect(t.example.bigScreen(t.desk) == .ready)
    try t.start()
    let screen = t.example.bigScreen(t.desk)
    func notice(_ page: BigScreen) -> LockNotice? {
        page.coachNotice(locked: Int(t.desk.state.lockedCount), total: Int(t.desk.state.phonesIn))
    }
    #expect(notice(screen)?.text == "Room open. 0 of 3 locked.")
    #expect(screen.finishedLine == nil)
    #expect(t.players.first?.state.notice(visibleRound: nil)?.text == "Room open.")
    try t.lockAll()
    let id = try #require(t.desk.state.round?.round.id)
    #expect(t.players.first?.state.notice(visibleRound: nil) == .room)
    #expect(t.players.first?.state.notice(visibleRound: id) == .opened)
    let waiting = t.example.bigScreen(t.desk, visibleRound: "previous")
    #expect(waiting == screen)
    #expect(notice(waiting) == .locked(3, 3))
    #expect(notice(t.example.bigScreen(t.desk, visibleRound: id)) == .opened)
    try t.desk.finish(t.example, plan: LastLine(leftOpen: true))
    let card = t.example.bigScreen(t.desk)
    #expect(notice(card) == nil)
    #expect(card.finishedLine?.text == t.desk.state.card?.text)
}

private func practiceMap() throws -> Content {
    try Content(folder: repo.appending(path: "content/made-up"), constants: repo.appending(path: "contracts/constants.json"))
}

@Test func nearbyRowsNameOnlyAcceptedStops() throws {
    let map = try practiceMap()
    let scene = map.scenes[0].scene
    let place = try #require(map.places[scene.id]?.first)
    var desk = DeskState()
    desk.seats = [.answered, .openedLate, .refused, .lockedNotOpened, .noAnswer]
    for seat in [Seat.one, .two] {
        let path = try #require(place.routeFrom[seat])
        let bytes = try JSONEncoder().encode(Draft(path: path, leaveAt: 1))
        var fields = try #require(JSONSerialization.jsonObject(with: bytes) as? [String: Any])
        fields["seat"] = seat.rawValue
        fields["roundId"] = "made-up"
        desk.answers.append(try JSONDecoder().decode(LiveAnswer.self, from: JSONSerialization.data(withJSONObject: fields)))
    }
    var player = PlayerState()
    player.seats = desk.seats
    player.answers = desk.answers
    let rows = desk.rows(in: map.world)
    #expect(player.rows(in: map.world) == rows)
    #expect(rows[0] == "Seat 1. Leaves at 1 s. Ends \(map.world.location(place.at)).")
    #expect(rows[1] == "Seat 2. Opened late. Leaves at 1 s. Ends \(map.world.location(place.at)).")
    #expect(rows.suffix(3) == ["Seat 3. Arrow refused.", "Seat 4. Locked but not opened.", "Seat 5. Did not lock."])
}

@Test(arguments: [SeatState.noAnswer, .lockedNotOpened, .refused, .didNotMatch])
func nearbyEmptyHeading(_ first: SeatState) throws {
    let map = try practiceMap()
    var room = Room(content: map)
    try room.send("Wait here.")
    guard case .drawing(let drawing) = room.view else { Issue.record("Missing round"); return }
    var desk = DeskState()
    desk.seats = [first, .noAnswer, .noAnswer, .noAnswer, .noAnswer]
    var player = PlayerState()
    player.seats = desk.seats
    let screen = BigScreen.Map(desk.answers, round: drawing.round, words: drawing.round.wording,
                               world: map.world, emptyTitle: desk.emptyTitle)
    let expected = first == .noAnswer ? "Nobody answered." : "No arrows opened."
    #expect(player.emptyTitle == expected)
    #expect(screen.count == expected)
    #expect(screen.arrows.isEmpty)
}

@Test @MainActor func oldPhoneKeepsTheSentenceAndGetsNoCardFrames() throws {
    let t = try Practice(3)
    defer { t.finish() }
    t.lines[1].legacy = true
    try t.start()
    try t.lockAll()
    try t.desk.finish(t.example, plan: LastLine(leftOpen: true))
    t.air.run()
    #expect(t.lines.map(\.cardMessages) == [1, 0, 1])
    t.desk.settling = .zero
    #expect(t.desk.shouldConfirmClose)
    #expect(t.players[1].state.round?.round.wording == Sentences.first)
    #expect(t.players[1].state.page == .reveal)
}

@Test @MainActor func olderCoachGetsNoRequestAndNewPhoneKeepsSentence() throws {
    let t = try Practice(3)
    defer { t.finish() }
    t.desk.match()
    var round = try roundFields()
    round["id"] = UUID().uuidString
    round["wording"] = "Wait here."
    t.desk.startRound(try json(round), goals: #"[{"who":"any","how":"ignore","grade":"best"}]"#)
    t.air.run()
    t.players.forEach { $0.sameDigits() }
    try t.lockAll()
    #expect(t.host.cardMessages == 0)
    #expect(t.players.allSatisfy {
        $0.state.page == .reveal && $0.state.card == nil && $0.state.round?.round.wording == "Wait here."
    })
}

@Test @MainActor func savedPhoneRequestsCardAfterCheckingDigits() throws {
    let t = try Practice(3)
    defer { t.finish() }
    try t.start()
    try t.lockAll()
    let keys = t.players[0].tools
    let id = try #require(t.players[0].savedID)
    t.players[0].setActive(false)
    try t.desk.finish(t.example, plan: LastLine(leftOpen: true))
    let phone = PlayerRoom(line: t.lines[0], folder: t.folder)
    t.players[0] = phone
    phone.tools = keys
    phone.comeBack(id)
    t.lines[0].connect(t.host)
    t.air.run()
    #expect(phone.state.page == .digits && phone.state.card == nil)
    phone.sameDigits()
    t.air.run()
    let card = try #require(phone.state.card)
    #expect(card.text == t.desk.state.card?.text)
    #expect(t.desk.state.checkedDigits != nil)
    phone.back()
    t.desk.end()
    let offline = PlayerRoom(line: t.lines[0], folder: t.folder)
    offline.tools = keys
    t.players[0] = offline
    offline.comeBack(id, active: false)
    #expect(offline.state.card == card)
}

@Test func cardsAreBoundToOneRoundAndVersion() throws {
    let key = CardKey()
    let card = NearbyCard(text: "Wait.", personal: Array(repeating: "Stay where you start.", count: 5))
    let packet = try key.sign(card)
    #expect(CardKey.request(UUID().uuidString) == nil)
    #expect(CardKey.request(key.id) != nil)
    #expect(CardKey.read(packet, round: key.id) == card)
    #expect(CardKey.read(packet, round: CardKey().id) == nil)
    #expect(CardKey.read(packet.replacingOccurrences(of: "card:1:", with: "card:2:"), round: key.id) == nil)
    #expect(CardKey.read(packet + "AA", round: key.id) == nil)
}
