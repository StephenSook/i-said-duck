import Foundation
import Testing
@testable import DuckKit

private func fixture(_ path: String) throws -> Data {
    let url = repo.appending(path: "contracts/fixtures/\(path).json")
    let row = try #require(JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any])
    #expect(row["madeUp"] as? Bool == true)
    return try JSONSerialization.data(withJSONObject: row["msg"] as Any)
}

private func reply(_ name: String) throws -> ServerMsg {
    try JSONDecoder().decode(ServerMsg.self, from: fixture("server/\(name)"))
}

@Test func liveWordButtons() throws {
    struct Samples: Decodable {
        struct Row: Decodable {
            let sentence: String
            let flexible: Bool
            let keys, words: [String]
        }
        let madeUp: Bool
        let cases: [Row]
    }
    let data = try Data(contentsOf: madeUpFolder.appending(path: "reason-words.json"))
    let samples = try JSONDecoder().decode(Samples.self, from: data)
    try #require(samples.madeUp && !samples.cases.isEmpty)
    let message = try JSONSerialization.jsonObject(with: fixture("server/view-drawing")) as? [String: Any]
    let view = try #require(message?["view"] as? [String: Any])
    var round = try #require(view["round"] as? [String: Any])
    for row in samples.cases {
        round["wording"] = row.sentence
        let raw = try JSONSerialization.data(withJSONObject: round)
        let keys = try JSONDecoder().decode(LiveRound.self, from: raw).choices
        #expect(words(row.sentence) == row.words)
        if row.flexible {
            #expect(!keys.isEmpty && Set(keys).count == keys.count)
            for key in keys { #expect(!key.isEmpty && row.sentence.contains(key)) }
        } else {
            #expect(keys == row.keys)
        }
    }
}

@Test func playerMessagesMatchTheWebsite() throws {
    let id = "made-up-round-1"
    let dot = Point(x: 2, y: 6)
    var walk = Draft(path: [dot, Point(x: 23, y: 3)], leaveAt: 1.5, stamp: Stamp(ability: "drone", at: 0.9))
    walk.strokeMs = [0, 640]
    let messages: [String: ClientMsg] = [
        "hello-seat": .seat("made-up-code-3"), "hello-token": .key("made-up-token-3"),
        "lock": .lock(id, walk), "lock-hold": .lock(id, .staying(at: dot)),
        "reason": .reason(id, Reason(word: "Someone", basis: .took)),
        "reason-feel": .reason(id, Reason(word: "Someone", basis: .took, feel: .guessing)),
        "guess": .guess(id, .two, Draft(path: [Point(x: 2, y: 4), Point(x: 2, y: 30)])),
        "skip-guess": .skipGuess(id)
    ]
    let folder = repo.appending(path: "contracts/fixtures/client")
    let files = try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)
    let coach = ["pick", "seal", "reveal", "next", "finish", "coach-reading", "coach-reading-nobody", "coach-reading-undo", "coach-reading-unsure"]
    let names = files.filter { $0.pathExtension == "json" }.map { $0.deletingPathExtension().lastPathComponent }
    #expect(Set(names).subtracting(coach) == Set(messages.keys))
    for (name, message) in messages {
        let sent = try JSONSerialization.jsonObject(with: JSONEncoder().encode(message)) as? NSDictionary
        let expected = try #require(JSONSerialization.jsonObject(with: fixture("client/\(name)")) as? NSDictionary)
        #expect(sent == expected, "\(name)")
    }
}

@Test func playerViewsOnly() throws {
    let folder = repo.appending(path: "contracts/fixtures/server")
    let files = try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)
    let coach = ["view-lobby-coach", "view-writing", "view-writing-again", "view-coach-waiting"]
    var seen = Set<String>()
    for file in files where file.pathExtension == "json" {
        let name = file.deletingPathExtension().lastPathComponent
        if coach.contains(name) {
            #expect(throws: (any Error).self) { try reply(name) }
            continue
        }
        let message = try reply(name)
        seen.insert(name)
        switch message {
        case .welcome(.three, "made-up-token-3"): #expect(name == "welcome")
        case .refused(let fault): #expect(fault.field == "roundId")
        case .view(.lobby(let seats)): #expect(seats.count == 5)
        case .view(.waiting): #expect(name == "view-waiting-for-coach")
        case .view(.drawing(let round, let mine, let reason)):
            #expect(round.roundEndsAt == 19)
            #expect((mine?.seat == .three) == (name == "view-drawing-locked"))
            #expect(reason?.word == (mine == nil ? nil : "Someone"))
        case .view(.guessing(_, .two, nil)): #expect(name == "view-guessing")
        case .view(.revealed(let now, let before, _)):
            #expect((before != nil) == (name == "view-revealed-compare"))
            if before == nil {
                #expect(now.answers.map(\.seat) == [.one, .two, .three, .four])
                #expect(now.missing == [.five])
                #expect(now.reading.goalsMet == [true, false])
                let clear = try #require(now.reading.arrivals.first { $0.cleared == true })
                let facts = now.reveal(in: try madeUp())
                #expect(clear.seat == .one)
                #expect(facts.title == (name == "view-revealed-corrected" ? "Seat 2 cleared it." : "Seat 1 has the job."))
                #expect(facts.countLine == "4 arrows, \(now.reading.groups.count) plans.")
            }
        case .view(.finished(let line, _, _)): #expect(line.contains("kettle"))
        default: Issue.record("Unexpected reply in \(name)")
        }
    }
    #expect(seen.count >= 10)
}

@Test func dashedGuessIsOnlyForTheOwnerAndThisReveal() throws {
    let world = try madeUp().world
    guard case .view(.guessing(let round, let about, _)) = try reply("view-guessing")
    else { Issue.record("Missing guess page"); return }
    let draft = Draft.staying(at: round.round.scene.start(of: about))
    func joined(_ seat: Seat) -> LiveSeat {
        var player = LiveSeat(code: "made-up")
        _ = player.step(.start, at: 0)
        _ = player.step(.message(.welcome(seat, "made-up")), at: 0)
        return player
    }
    var owner = joined(.one)
    var other = joined(.three)
    let end = try #require(world.places.first).at
    let move = Draft(path: [round.round.scene.start(of: about), end])
    let moving = LiveSeat.Guess(round: round.round.id, about: about, draft: move)
    #expect(moving.spoken(in: world) == "Your guess for seat 2 ends \(world.location(end)). It does not count toward the result.")
    _ = owner.step(.message(.view(.guessing(round, about, draft))), at: 1)
    #expect(owner.revealGuess == nil)
    for name in ["view-revealed", "view-revealed-corrected"] {
        let reveal = try reply(name)
        _ = owner.step(.message(reveal), at: 2)
        _ = other.step(.message(reveal), at: 2)
        #expect(owner.revealGuess?.draft == draft)
        #expect(owner.revealGuess?.about == about)
        #expect(owner.revealGuess?.spoken(in: world) == "Your guess for seat 2 stays put. It does not count toward the result.")
        #expect(other.revealGuess == nil)
    }
    _ = owner.step(.message(try reply("view-revealed-compare")), at: 3)
    #expect(owner.revealGuess == nil)
    _ = owner.step(.message(try reply("view-revealed")), at: 4)
    #expect(owner.revealGuess == nil)
    var missing = joined(.four)
    _ = missing.step(.message(.view(.guessing(round, .five, draft))), at: 1)
    _ = missing.step(.message(try reply("view-revealed")), at: 2)
    #expect(missing.revealGuess == nil)
}

@Test func liveCountsOnAllThreeRounds() throws {
    let content = try madeUp()
    let raw = try JSONSerialization.jsonObject(with: fixture("server/view-revealed-feel")) as? [String: Any]
    var view = try #require(raw?["view"] as? [String: Any])
    var previous = try #require(view["now"] as? [String: Any])
    previous["feelCount"] = ["sure": 2, "guessing": 0]
    view["before"] = previous
    previous["feelCount"] = ["sure": 1, "guessing": 3]
    view["control"] = previous
    let data = try JSONSerialization.data(withJSONObject: view)
    guard case .revealed(let now, let before?, let control?) = try JSONDecoder().decode(ServerMsg.View.self, from: data)
    else { Issue.record("Missing comparison"); return }
    #expect(now.reveal(in: content).feelLine == "1 of 4 was guessing. 3 did not say. The arrows match, but not everyone was sure.")
    #expect(TableModel(content: content, live: now).feelLine == now.reveal(in: content).feelLine)
    #expect(before.reveal(in: content).feelLine == "2 of 4 were sure. 2 did not say.")
    #expect(control.reveal(in: content).feelLine == "3 of 4 were guessing. The arrows match, but not everyone was sure.")
}

@Test func liveFeelWaitsForRevealedArrows() throws {
    let content = try madeUp()
    let guess = ["word": "Someone", "basis": "chose-it", "feel": "guessing"]
    let drawing = try JSONSerialization.jsonObject(with: fixture("server/view-drawing-locked")) as? [String: Any]
    var waiting = try #require(drawing?["view"] as? [String: Any])
    waiting["myReason"] = guess
    let data = try JSONSerialization.data(withJSONObject: waiting)
    guard case .drawing(_, _, let reason?) = try JSONDecoder().decode(ServerMsg.View.self, from: data)
    else { Issue.record("Missing word"); return }
    #expect(reason == Reason(word: "Someone", basis: .chose))

    let raw = try JSONSerialization.jsonObject(with: fixture("server/view-revealed")) as? [String: Any]
    let view = try #require(raw?["view"] as? [String: Any])
    var now = try #require(view["now"] as? [String: Any])
    let answers = try #require(now["answers"] as? [[String: Any]])
    now["answers"] = [answers[0]]
    func facts(_ choice: String?) throws -> RevealFacts {
        var first = guess
        first["feel"] = choice
        now["reasons"] = [["seat": 5, "reason": guess], ["seat": 1, "reason": first]]
        let data = try JSONSerialization.data(withJSONObject: now)
        return try JSONDecoder().decode(LiveShown.self, from: data).reveal(in: content)
    }
    #expect(try facts(nil).feelLine == nil)
    #expect(try facts("maybe").feelLine == nil)
    #expect(try facts("sure").feelLine == "1 of 1 was sure.")
    let line = "1 of 1 was guessing."
    let match = line + " The arrows match, but not everyone was sure."
    let revealed = try facts("guessing")
    #expect(revealed.feelLine == match)
    #expect(!revealed.spoken.contains("Seat 5 was guessing."))
    var reading = try #require(now["reading"] as? [String: Any])
    reading["sure"] = false
    now["reading"] = reading
    #expect(try facts("guessing").feelLine == line)
    now["coachReading"] = [1]
    #expect(try facts("guessing").feelLine == match)
    now["coachReading"] = "unsure"
    #expect(try facts("guessing").feelLine == line)
}

@Test func liveCorrectionAndUndo() throws {
    let content = try madeUp()
    var player = LiveSeat(code: "made-up")
    _ = player.step(.start, at: 0)
    _ = player.step(.message(.welcome(.three, "made-up")), at: 0)
    var shapes: [TableModel.Shapes] = []
    for name in ["view-revealed", "view-revealed-corrected", "view-revealed-corrected", "view-revealed"] {
        let effects = player.step(.message(try reply(name)), at: 1)
        #expect(effects.isEmpty)
        guard case .revealed(let now, _, _) = player.view else { Issue.record("Missing reveal"); return }
        let facts = now.reveal(in: content)
        shapes.append(TableModel(content: content, live: now).shapes)
        let corrected = name == "view-revealed-corrected"
        #expect(facts.spotWord == (corrected ? "Seat 2" : "Seat 1"))
        #expect(facts.missingLine == "Seat 5: no answer.")
        if corrected {
            #expect(facts.clears == [.two])
            #expect(facts.spoken.contains("The coach read it this way. Seat 2 cleared it. Our reading was that Seat 1 cleared it."))
            #expect(facts.headline(alone: false) == "Seat 1 went there without clearing it.")
            let table = TableModel(content: content, live: now)
            #expect(table.playback(at: table.start).status.rawValue == "Seat 2")
            #expect(TableWords.window(table) == "Times follow the drawn paths.")
        } else {
            #expect(facts.ourLine == nil)
        }
    }
    // The camera view draws again when these change, and only then.
    #expect(shapes.count == 4 && shapes[0] != shapes[1] && shapes[1] == shapes[2] && shapes[3] == shapes[0])
}

@Test func liveCompareAndBadChoices() throws {
    let raw = try JSONSerialization.jsonObject(with: fixture("server/view-revealed-compare")) as? [String: Any]
    var view = try #require(raw?["view"] as? [String: Any])
    let first = try #require(view["before"] as? [String: Any])
    var now = try #require(view["now"] as? [String: Any])
    now["coachReading"] = [2, 3]
    view["now"] = now
    view["before"] = first.merging(["coachReading": [Int]()]) { _, new in new }
    view["control"] = first.merging(["coachReading": "unsure"]) { _, new in new }
    func frame() throws -> LiveSeat.Event? {
        let bytes = try JSONSerialization.data(withJSONObject: ["type": "view", "view": view])
        return LiveSeat.frame(String(decoding: bytes, as: UTF8.self))
    }
    guard case .message(.view(.revealed(let after, let before?, let control?))) = try frame() else {
        Issue.record("Missing comparison"); return
    }
    let content = try madeUp()
    let same = control.reveal(in: content)
    #expect(same.result == .uncertain && same.spotWord == "Not sure")
    #expect(before.reveal(in: content).spotWord == "No clear")
    #expect(after.reveal(in: content).spotWord == "2 cleared")
    let change = jobChange(before.reveal(in: content), after.reveal(in: content), control: same)
    #expect(change == "Before: the coach says nobody cleared it. Same words again: the coach cannot tell. After: the coach says Seats 2 and 3 cleared it.")
    for who in ["one", "any"] {
        now["goals"] = [["how": "clear-with-ability", "who": who]]
        view["now"] = now
        guard case .message(.view(.revealed(let round, _, _))) = try frame() else { Issue.record("Missing goal"); return }
        #expect(round.reveal(in: content).result == (who == "one" ? .missed : .met))
    }
    for field in ["now", "before", "control"] {
        let good = view[field]
        for bad: Any in [NSNull(), "maybe", 2, [0], [6], [5], [2, 2], ["2"], [true], [1.5], ["seats": [2]]] as [Any] {
            view[field] = first.merging(["coachReading": bad]) { _, new in new }
            guard case .unreadable = try frame() else { Issue.record("Accepted invalid \(field) choice"); continue }
        }
        view[field] = good
    }
}

@Test func sharedFinishLines() throws {
    let content = try madeUp()
    let data = try Data(contentsOf: madeUpFolder.appending(path: "finish-lines.json"))
    let table = try #require(JSONSerialization.jsonObject(with: data) as? [String: Any])
    let cases = try #require(table["cases"] as? [[String: String]])
    let rounds = try #require(table["rounds"] as? [String: [String: Any]])
    let cards = try #require(table["cards"] as? [String: [String: Any]])
    try #require(table["madeUp"] as? Bool == true && !cases.isEmpty)
    let message = try JSONSerialization.jsonObject(with: fixture("server/view-revealed")) as? [String: Any]
    let view = try #require(message?["view"] as? [String: Any])
    let base = try #require(view["now"] as? [String: Any])
    let habit = try #require(base["habit"] as? [String: Any])
    for row in cases {
        let changes = try #require(rounds[row["round"] ?? ""])
        var fields = try #require(cards[row["card"] ?? ""])
        for key in ["early", "later", "others"] { fields[key] = habit[key] }
        let card = try JSONDecoder().decode(ServerMsg.LastCard.self, from: JSONSerialization.data(withJSONObject: fields))
        let now = base.merging(changes) { _, new in new }
        let shown = try JSONDecoder().decode(LiveShown.self, from: JSONSerialization.data(withJSONObject: now))
        let raw = try #require(row["line"])
        let expected = try #require(row["expected"])
        for sent in [raw, expected] {
            for gap in [false, true] {
                var line = FakeLine()
                try line.join()
                line.give(.message(.view(.revealed(shown, nil, nil))))
                if gap {
                    line.give(.lost(1006))
                    line.advance(1)
                    line.give(.message(try reply("welcome")))
                }
                line.give(.message(.view(.finished(sent, card, nil))))
                guard case .finished(let text, let end, _) = line.seat.display(in: content) else { Issue.record("Missing card"); return }
                #expect(text == (gap ? sent : expected))
                if row["round"] == "team" {
                    #expect((end.doneMeans != nil) == (!gap && row["card"] == "ignore"))
                }
            }
        }
    }
}

@Test func openJobUsesTheRevealOnce() throws {
    struct Example: Decodable {
        let madeUp: Bool
        let reveal, finish: ServerMsg.View
        let expected: String
    }
    let data = try Data(contentsOf: madeUpFolder.appending(path: "open-job.json"))
    let row = try JSONDecoder().decode(Example.self, from: data)
    try #require(row.madeUp)
    guard case .finished(let raw, let card, _) = row.finish else { Issue.record("Missing finish"); return }
    for sent in [raw, row.expected] {
        var line = FakeLine()
        try line.join()
        line.give(.message(.view(row.reveal)))
        line.give(.message(.view(.finished(sent, card, nil))))
        guard case .finished(let text, _, let mine) = line.seat.display(in: try madeUp()) else {
            Issue.record("Missing card"); return
        }
        #expect(text == row.expected)
        #expect(mine == "No arrow from you in this one.")
    }
}

@Test func finishedRoomKeepsTheWholeLineOnce() throws {
    guard case .view(.finished(let end, let card, _)) = try reply("view-finished") else { Issue.record("Missing finish"); return }
    let all = "The coach read it this way. Seat 2 cleared it. Our reading was that Seat 1 cleared it. " + end
    for reconnect in [false, true] {
        var player = LiveSeat(code: "made-up")
        _ = player.step(.start, at: 0)
        _ = player.step(.message(.welcome(.three, "made-up")), at: 0)
        if !reconnect { _ = player.step(.message(try reply("view-revealed-corrected")), at: 1) }
        _ = player.step(.message(.view(.finished(all, card, all))), at: 2)
        guard case .finished(let line, _, let mine) = player.display(in: try madeUp()) else { Issue.record("Missing finish"); return }
        #expect(line == all)
        #expect(mine == nil)
    }
    // An app that was opened again has no round and so no map.
    for own in [all, "Wait here."] {
        var player = LiveSeat(code: "made-up")
        _ = player.step(.start, at: 0)
        _ = player.step(.message(.welcome(.three, "made-up")), at: 0)
        _ = player.step(.message(.view(.finished(all, card, own))), at: 1)
        player.finishDisplay(on: nil)
        guard case .finished(let line, _, let mine) = player.view else { Issue.record("Missing finish"); return }
        #expect(line == all)
        #expect(mine == (own == all ? nil : own))
    }
}

@Test func lastInstructionsSurviveWithoutASeatAndCanBeRemoved() throws {
    let files = MemoryStore()
    var line = FakeLine()
    try line.join()
    guard case .view(.finished(let all, let card, _)) = try reply("view-finished") else { Issue.record("Expected finish"); return }
    line.give(.message(.view(.finished(all, card, "Wait here."))))
    SavedPlay(store: files).finish(line.seat, content: try madeUp())
    let opened = SavedPlay(store: files)
    #expect(opened.instructions()?.line == all)
    #expect(opened.instructions()?.mine == "Wait here.")
    #expect(opened.instructions()?.seat == .three)
    #expect(opened.instructions(at: Date().addingTimeInterval(86401)) == nil)
    #expect(files.files.isEmpty)
    opened.finish(line.seat, content: try madeUp())
    opened.removeInstructions()
    #expect(SavedPlay(store: files).instructions() == nil)
}

@MainActor @Test func failedSeatSaveRetriesAndCannotRestoreAForgottenKey() {
    let writes = SeatWrites()
    let room = URL(string: "https://example.org/room")!
    var tries = 0
    var links = [URL]()
    writes.save(room) { latest in
        tries += 1
        if tries == 2 && latest { links.append(room) }
        return tries == 2
    }
    #expect(tries == 1)
    let other = room.appending(path: "other")
    writes.save(other) { latest in
        if latest { links.append(other) }
        return true
    }
    writes.retry()
    #expect(links == [other])
    writes.retry()
    #expect(tries == 2)
    writes.save(room) { _ in tries += 1; return false }
    writes.forget(room)
    writes.retry()
    #expect(tries == 3)
}

@MainActor @Test func forgottenRoomStaysGoneAfterSavingAnotherRoom() {
    let writes = SeatWrites()
    let a = URL(string: "https://duck.example/a")!
    let b = URL(string: "https://duck.example/b")!
    var keys = [a: "made-up-a"]
    var failing = true
    writes.save(a) { _ in
        if failing { return false }
        keys[a] = "made-up-a"
        return true
    }
    writes.forget(a)
    keys[a] = nil
    failing = false
    writes.save(b) { _ in keys[b] = "made-up-b"; return true }
    writes.retry()
    #expect(keys == [b: "made-up-b"])
}

private struct FakeLine {
    var seat = LiveSeat(code: "made-up-code-3")
    var now = 0.0
    var effects: [LiveSeat.Effect] = []
    mutating func give(_ event: LiveSeat.Event) { effects = seat.step(event, at: now) }
    mutating func advance(_ seconds: Double) { now += seconds; give(.tick) }
    mutating func join() throws {
        give(.start)
        #expect(effects == [.connect])
        give(.opened)
        #expect(effects == [.send(.seat("made-up-code-3"))])
        give(.message(try reply("welcome")))
        #expect(effects == [.save("made-up-token-3"), .send(.key("made-up-token-3"))])
        give(.message(try reply("view-drawing")))
        #expect(seat.status == .online)
    }
}

@Test func liveCountdownOnceEvenWhenTheReadingChanges() throws {
    var line = FakeLine()
    try line.join()
    line.give(.message(try reply("view-guessing")))
    line.give(.message(try reply("view-revealed")))
    #expect(line.seat.wakeAt == 0.6)
    #expect(line.seat.countdown == 3)
    line.advance(0.7)
    line.give(.message(try reply("view-revealed-corrected")))
    #expect(line.seat.wakeAt == 1.2)
    #expect(line.seat.countdown == 2)
    line.advance(0.6)
    #expect(line.seat.countdown == 1)
    line.advance(0.6)
    #expect(line.seat.countdown == nil)
    line.give(.message(try reply("view-revealed")))
    #expect(line.seat.wakeAt == 15)
}

@Test func liveCountdownLostLineAndReturn() throws {
    var line = FakeLine()
    try line.join()
    line.give(.message(try reply("view-revealed")))
    #expect(line.seat.wakeAt == 0.6)
    line.give(.lost(0))
    #expect(line.seat.wakeAt == 1)
    line.advance(1)
    line.give(.message(try reply("welcome")))
    line.give(.message(try reply("view-revealed")))
    #expect(line.seat.wakeAt == 16)
    #expect(line.seat.countdown == nil)
    line = FakeLine()
    try line.join()
    line.now = 1
    line.give(.pause)
    line.give(.start)
    line.give(.message(try reply("welcome")))
    line.give(.message(try reply("view-revealed")))
    #expect(line.seat.wakeAt == 16)
    #expect(line.seat.countdown == nil)
}

@Test func liveCountdownNewRoundAfterLateJoin() throws {
    var line = FakeLine()
    line.give(.start)
    line.give(.message(try reply("welcome")))
    line.give(.message(try reply("view-revealed")))
    #expect(line.seat.wakeAt == 15)
    let second = String(decoding: try fixture("server/view-drawing"), as: UTF8.self)
        .replacingOccurrences(of: "made-up-round-1", with: "made-up-round-2")
    line.give(try #require(LiveSeat.frame(second)))
    line.give(.message(try reply("view-revealed-compare")))
    #expect(line.seat.wakeAt == 0.6)
    #expect(line.seat.countdown == 3)
    line.give(.message(try reply("view-finished")))
    #expect(line.seat.wakeAt == nil)
}

@Test func liveCountdownRefusalIsImmediate() throws {
    var line = FakeLine()
    try line.join()
    line.give(.message(try reply("view-revealed")))
    #expect(line.seat.wakeAt == 0.6)
    line.give(.message(try reply("refused")))
    #expect(line.seat.fault?.field == "roundId")
    #expect(line.seat.countdown == nil)
    #expect(line.seat.wakeAt == 15)
}

@Test @MainActor func roundAlertOnlyForANewDrawingWhileAway() throws {
    var line = FakeLine()
    try line.join()
    let first = try #require(line.seat.drawingID)
    let alerts = RoundAlerts()
    var changes: [Bool] = []
    alerts.show = { changes.append($0) }
    alerts.update(first)
    alerts.away = true
    alerts.update(first)
    #expect(changes.isEmpty)
    alerts.update("made-up-next")
    alerts.update("made-up-next")
    #expect(changes == [true])
    alerts.away = false
    alerts.away = true
    alerts.update("made-up-next")
    alerts.update(first)
    #expect(changes == [true, false])
    alerts.update("made-up-last")
    alerts.update(nil)
    #expect(changes == [true, false, true, false])
}

@Test @MainActor func roundAlertSurvivesReconnectAndClearsAtClose() throws {
    var line = FakeLine()
    let alerts = RoundAlerts()
    var changes: [Bool] = []
    alerts.show = { changes.append($0) }
    alerts.away = true
    try line.join()
    alerts.update(line.seat.drawingID)
    line.give(.lost(0))
    alerts.update(line.seat.drawingID)
    line.advance(1)
    line.give(.opened)
    line.give(.message(try reply("welcome")))
    line.give(.message(try reply("view-drawing")))
    alerts.update(line.seat.drawingID)
    #expect(changes == [true])
    line.give(.lost(4004))
    alerts.update(line.seat.drawingID)
    #expect(changes == [true, false])
}

@Test(arguments: ["pending", "answered", "missing", "guess"])
func drawingNoticeAtReveal(_ scenario: String) throws {
    let invite = try Invite("http://localhost/play#abcdefghijklmnopqrstuv.abcdefghijklmnopqrstuw", site: "", local: true)
    let files = MemoryStore()
    let play = SavedPlay(store: files)
    var line = FakeLine()
    if scenario == "pending" || scenario == "missing" {
        line.give(.start)
        line.give(.message(.welcome(.five, "made-up")))
        line.give(.message(try reply("view-drawing")))
    } else { try line.join() }
    if scenario == "guess" { line.give(.message(try reply("view-guessing"))) }
    let id = try #require(line.seat.drawingID(in: invite))
    guard case .view(.drawing(let current, _, _)) = try reply("view-drawing") else { Issue.record("Expected drawing"); return }
    let seat = try #require(line.seat.seat)
    let draft = Draft.staying(at: current.round.scene.start(of: scenario == "guess" ? .two : seat))
    play.save(draft, for: id)
    if scenario == "pending" {
        line.give(.submit(.lock(current.round.id, draft)))
        #expect(line.seat.waiting)
        line.give(.pause)
        line.give(.start)
        line.give(.message(.welcome(seat, "made-up")))
    }
    line.give(.message(try reply("view-revealed")))
    play.sync(line.seat, in: invite)
    if scenario == "pending" {
        #expect(line.seat.fault?.field == "phase")
        #expect(line.effects.isEmpty)
    }
    let lost = scenario == "missing" || scenario == "guess"
    #expect(play.notice == (lost ? "Could not restore your drawing." : nil))
    if !lost { #expect(files[.liveDrawing] == nil) }
}

@Test @MainActor func newRoundRetiresThePreviousDrawing() throws {
    let invite = try CoachSessionTests().ticket().invite
    let files = MemoryStore()
    let saved = SavedPlay(store: files)
    var line = FakeLine()
    line.give(.start)
    line.give(.message(.welcome(.one, "made-up")))
    line.give(.message(try reply("view-drawing")))
    guard case .drawing(let round, _, _) = line.seat.view else { Issue.record("Missing drawing"); return }
    let old = DrawingID(round: "made-up-earlier", seat: .one, invite: invite)
    saved.save(.staying(at: round.round.scene.start(of: .one)), for: old)
    saved.sync(line.seat, in: invite)
    #expect(files[.liveDrawing] == nil)
}

@Test(arguments: [false, true]) func nextDrawingClearsTheMissedRevealWarning(_ waiting: Bool) throws {
    var line = FakeLine()
    line.give(.start)
    line.give(.message(.welcome(.five, "made-up")))
    let drawing = try reply("view-drawing")
    line.give(.message(drawing))
    guard case .drawing(let round, _, _) = line.seat.view else { Issue.record("Missing drawing"); return }
    line.give(.lost(1006))
    line.give(.submit(.lock(round.round.id, .staying(at: round.round.scene.start(of: .five)))))
    line.advance(1)
    line.give(.message(.welcome(.five, "made-up")))
    for _ in 1...2 {
        line.give(.message(try reply("view-revealed")))
        #expect(line.seat.fault?.field == "phase")
    }
    if waiting { line.give(.message(.view(.waiting))) }
    let raw = String(decoding: try fixture("server/view-drawing"), as: UTF8.self)
    let next = raw.replacingOccurrences(of: round.round.id, with: "made-up-round-2")
    line.give(.message(try JSONDecoder().decode(ServerMsg.self, from: Data(next.utf8))))
    #expect(line.seat.fault == nil)
}

@Test(arguments: [false, true]) func waitingArrowBelongsToOneSeat(_ taken: Bool) throws {
    let first = try Invite("http://localhost/play#abcdefghijklmnopqrstuv.abcdefghijklmnopqrstuw", site: "", local: true)
    let second = try Invite("http://localhost/play#abcdefghijklmnopqrstuv.abcdefghijklmnopqrstux", site: "", local: true)
    let files = MemoryStore()
    let saved = SavedPlay(store: files)
    let drawing = try reply("view-drawing")
    guard case .view(.drawing(let round, _, _)) = drawing else { Issue.record("Missing drawing"); return }
    var line = FakeLine()
    for (invite, seat) in [(first, Seat.one), (second, Seat.two)] {
        line.seat = saved.resume(invite, token: nil)
        line.give(.start)
        if seat == .two && taken {
            line.give(.message(.refused(Refusal(field: "seatCode", why: "This seat is taken.", fix: "Try another seat."))))
        } else {
            line.give(.message(.welcome(seat, "made-up")))
            line.give(.message(drawing))
            line.give(.lost(1006))
            line.give(.submit(.lock(round.round.id, .staying(at: round.round.scene.start(of: seat)))))
        }
        saved.sync(line.seat, in: invite)
        saved.leave(invite)
    }
    for (invite, seat) in [(second, Seat.two), (first, Seat.one)] where !taken || seat == .one {
        line.seat = SavedPlay(store: files).resume(invite, token: "made-up")
        line.give(.start)
        line.give(.message(.welcome(seat, "made-up")))
        line.give(.message(drawing))
        #expect(line.effects == [.send(.lock(round.round.id, .staying(at: round.round.scene.start(of: seat))))])
        if seat == .two { saved.forgetLock(second) }
    }
}

@Test(arguments: [false, true]) func finishCannotConfirmAPendingLock(_ sent: Bool) throws {
    var line = FakeLine()
    try line.join()
    if !sent { line.give(.lost(1006)) }
    line.give(.submit(.lock("made-up-round-1", .staying(at: Point(x: 2, y: 6)))))
    if sent { line.give(.lost(1006)) }
    try #require(line.seat.held)
    line.advance(1)
    line.give(.message(try reply("welcome")))
    line.give(.message(try reply("view-finished")))
    #expect(line.seat.status == .finished)
    #expect(line.seat.fault?.why == "We could not confirm your arrow.")
    #expect(line.seat.pending == nil)
}

@Test func startingAgainClearsPracticeRecovery() throws {
    let files = MemoryStore()
    files[.solo] = Data("broken".utf8)
    files[.soloDrawing] = Data("broken".utf8)
    let saved = SavedPlay(store: files)
    let content = try madeUp()
    #expect(saved.solo(content) == nil)
    try #require(files[.damagedSolo] != nil && files[.damagedRoundDrawing] != nil)
    saved.saveSolo(Room(content: content), page: .arrows, line: LastLine())
    #expect(files[.damagedSolo] == nil && files[.damagedRoundDrawing] == nil)
}

@Test func unreadableLiveFilesCannotStayForever() {
    let files = MemoryStore()
    files[.locks] = Data("broken".utf8)
    files[.instructions] = Data("broken".utf8)
    let saved = SavedPlay(store: files)
    #expect(saved.notice != nil)
    #expect(files.files.isEmpty)
}

@Test func liveRecoveryExpiresWithoutDismissingTheNotice() throws {
    let invite = try Invite("http://localhost/play#abcdefghijklmnopqrstuv.abcdefghijklmnopqrstuw", site: "", local: true)
    let files = MemoryStore()
    let play = SavedPlay(store: files)
    var line = FakeLine()
    line.seat = LiveSeat(code: "made-up")
    line.give(.start)
    line.give(.message(.welcome(.five, "made-up")))
    line.give(.message(try reply("view-drawing")))
    let id = try #require(line.seat.drawingID(in: invite))
    play.save(.staying(at: Point(x: 2, y: 6)), for: id)
    line.give(.message(try reply("view-revealed")))
    play.sync(line.seat, in: invite)
    let bytes = try #require(files[.damagedLiveDrawing])
    #expect(SavedPlay(store: files).notice == "Could not restore your drawing.")
    var row = try #require(JSONSerialization.jsonObject(with: bytes) as? [String: Any])
    row["savedAt"] = Date().timeIntervalSinceReferenceDate - 86_401
    row["uptime"] = nil
    files[.damagedLiveDrawing] = try JSONSerialization.data(withJSONObject: row)
    #expect(SavedPlay(store: files).notice == nil)
    #expect(files[.damagedLiveDrawing] == nil)
}

@Test func restartBetweenNewSeatsWelcomeAndFirstView() throws {
    let first = try Invite("http://localhost/play#abcdefghijklmnopqrstuv.abcdefghijklmnopqrstuw", site: "", local: true)
    let second = try Invite("http://localhost/play#abcdefghijklmnopqrstuv.abcdefghijklmnopqrstux", site: "", local: true)
    let files = MemoryStore()
    let saved = SavedPlay(store: files)
    var line = FakeLine()
    line.seat = saved.resume(first, token: nil)
    line.give(.start)
    line.give(.message(.welcome(.one, "made-up-1")))
    line.give(.message(try reply("view-drawing")))
    guard case .drawing(let round, _, _) = line.seat.view else { Issue.record("Missing drawing"); return }
    line.give(.lost(1006))
    line.give(.submit(.lock(round.round.id, .staying(at: round.round.scene.start(of: .one)))))
    saved.sync(line.seat, in: first)
    saved.leave(first)
    #expect(saved.resume(first, token: "made-up-1").held)
    line.seat = saved.resume(second, token: nil)
    line.give(.start)
    line.give(.message(.welcome(.two, "made-up-2")))
    #expect(line.effects.contains(.save("made-up-2")))
    let reopened = SavedPlay(store: files)
    line.seat = reopened.resume(second, token: "made-up-2")
    line.give(.start)
    line.give(.opened)
    #expect(line.effects == [.send(.key("made-up-2"))])
    line.give(.message(.welcome(.two, "made-up-2")))
    line.give(.message(try reply("view-drawing")))
    #expect(line.seat.status == .online)
    #expect(line.seat.seat == .two)
    #expect(line.seat.pending == nil)
    #expect(line.effects.isEmpty)
    reopened.sync(line.seat, in: second)
    #expect(!SavedPlay(store: files).resume(second, token: "made-up-2").held)
}

@Test(arguments: [false, true]) func restartAfterLock(_ accepted: Bool) throws {
    let invite = try Invite("http://localhost/play#abcdefghijklmnopqrstuv.abcdefghijklmnopqrstuw", site: "", local: true)
    let other = try Invite("http://localhost/play#zyxwvutsrqponmlkjihgfe.abcdefghijklmnopqrstuw", site: "", local: true)
    let files = MemoryStore()
    let play = SavedPlay(store: files)
    var line = FakeLine()
    try line.join()
    let lock = ClientMsg.lock("made-up-round-1", .staying(at: Point(x: 2, y: 6)))
    line.give(.lost(1006))
    line.give(.submit(lock))
    play.sync(line.seat, in: invite)
    #expect(line.seat.held)
    let opened = SavedPlay(store: files)
    #expect(!opened.resume(other, token: "made-up").held)
    #expect(!opened.resume(invite, token: nil).held)
    line.seat = opened.resume(invite, token: "made-up-token-3")
    line.give(.start)
    for delay in [1.0, 2, 4, 8, 10, 10] {
        line.give(.lost(1006))
        line.advance(delay)
        try #require(line.seat.held && line.effects == [.connect])
    }
    line.give(.message(try reply("welcome")))
    #expect(!line.effects.contains(.send(lock)))
    line.give(.message(try reply(accepted ? "view-drawing-locked" : "view-drawing")))
    #expect(line.effects == (accepted ? [] : [.send(lock)]))
    line.give(.message(try reply("view-drawing-locked")))
    opened.sync(line.seat, in: invite)
    #expect(line.effects.isEmpty)
    #expect(!SavedPlay(store: files).resume(invite, token: "made-up-token-3").held)
}

@Test func aLateReasonIsNotSentToTheNextPhase() throws {
    var line = FakeLine()
    try line.join()
    line.give(.lost(1006))
    line.give(.submit(.reason("made-up-round-1", Reason(word: "Someone", basis: .took))))
    line.advance(1)
    line.give(.message(try reply("welcome")))
    line.give(.message(try reply("view-revealed")))
    #expect(line.effects.isEmpty)
    #expect(line.seat.fault?.field == "phase")
}

@Test func silenceAndPong() throws {
    var line = FakeLine()
    try line.join()
    line.advance(14)
    #expect(line.effects.isEmpty)
    line.advance(1)
    #expect(line.effects == [.ping])
    line.advance(4)
    line.give(.pong)
    line.advance(11)
    #expect(line.effects == [.ping])
    let future = Data(#"{"type":"view","view":{"phase":"future"}}"#.utf8)
    #expect(throws: DecodingError.self) { try JSONDecoder().decode(ServerMsg.self, from: future) }
    line.advance(5)
    #expect(line.effects == [.disconnect])
    line.advance(1)
    #expect(line.effects == [.connect])
    line.give(.opened)
    #expect(line.effects == [.send(.key("made-up-token-3"))])
}

@Test func sixSilentAttemptsBeforeWelcome() {
    var line = FakeLine()
    line.give(.start)
    for wait in [1.0, 2, 4, 8, 10] {
        line.advance(5)
        #expect(line.effects == [.disconnect])
        line.advance(wait - 0.1)
        #expect(line.effects.isEmpty)
        line.advance(0.1)
        #expect(line.effects == [.connect])
    }
    line.advance(5)
    #expect(line.seat.status == .stopped)
    #expect(line.seat.fault != nil)
    line.advance(60)
    #expect(line.effects.isEmpty)
}

@Test func lostLockWaitsForTheGreetingOnce() throws {
    var line = FakeLine()
    try line.join()
    line.give(.lost(1006))
    let lock = ClientMsg.lock("made-up-round-1", .staying(at: Point(x: 2, y: 6)))
    line.give(.submit(lock))
    line.give(.submit(lock))
    #expect(line.effects.isEmpty && line.seat.held)
    let delays = [1.0, 2, 4, 8, 10, 10, 10]
    for (index, delay) in delays.enumerated() {
        line.advance(delay)
        #expect(line.effects == [.connect])
        if index + 1 < delays.count { line.give(.lost(1006)) }
    }
    line.give(.opened)
    line.give(.message(try reply("welcome")))
    #expect(!line.effects.contains(.send(lock)))
    line.give(.message(try reply("view-drawing")))
    #expect(line.effects == [.send(lock)])
    line.give(.message(try reply("view-drawing-locked")))
    #expect(line.effects.isEmpty && !line.seat.held)
    line.give(.message(try reply("view-finished")))
    #expect(line.effects.contains(.forget))
    #expect(line.seat.status == .finished)
}

@Test func lockJustBeforeADropChecksWhetherItArrived() throws {
    for received in [false, true] {
        var line = FakeLine()
        try line.join()
        let lock = ClientMsg.lock("made-up-round-1", .staying(at: Point(x: 2, y: 6)))
        line.give(.submit(lock))
        #expect(line.effects == [.send(lock)])
        line.advance(5)
        #expect(line.seat.held)
        line.advance(1)
        line.give(.opened)
        line.give(.message(try reply("welcome")))
        line.give(.message(try reply(received ? "view-drawing-locked" : "view-drawing")))
        #expect(line.effects == (received ? [] : [.send(lock)]))
    }
}

@Test func newerOfflineLockWins() throws {
    var line = FakeLine()
    try line.join()
    let dot = Point(x: 2, y: 6)
    let newer = ClientMsg.lock("made-up-round-1", Draft(path: [dot, Point(x: 3, y: 6)]))
    line.give(.submit(.lock("made-up-round-1", .staying(at: dot))))
    line.give(.lost(1006))
    line.give(.submit(newer))
    line.advance(1)
    line.give(.opened)
    line.give(.message(try reply("welcome")))
    line.give(.message(try reply("view-drawing")))
    #expect(line.effects == [.send(newer)])
}

// madeUp: true
@Test(arguments: [false, true]) func inviteOwnsTheDrawing(_ guessing: Bool) throws {
    let site = "https://duck.example"
    let link = site + "/play#abcdefghijklmnopqrstuv."
    let old = try Invite(link + String(repeating: "a", count: 22), site: site, local: false)
    let new = try Invite(link + String(repeating: "b", count: 22), site: site, local: false)
    let content = try madeUp()
    let room = Room(content: content)
    let draft = Draft.staying(at: room.scene.start(of: guessing ? .two : .one))
    let files = MemoryStore()
    func id(_ invite: Invite) -> DrawingID {
        DrawingID(round: room.roundID, seat: .one, invite: invite, guessingAbout: guessing ? .two : nil)
    }
    func read(_ invite: Invite) -> Draft? {
        SavedPlay(store: files).drawing(id(invite), scene: room.scene, endsAt: room.endsAt, content: content)
    }
    SavedPlay(store: files).save(draft, for: id(old))
    let bytes = try #require(files[.liveDrawing])
    #expect(!String(decoding: bytes, as: UTF8.self).contains(old.code))
    #expect(read(old) == draft)
    #expect(read(new) == nil)

    var row = try #require(JSONSerialization.jsonObject(with: bytes) as? [String: Any])
    var legacy = try #require(row["id"] as? [String: Any])
    legacy["inviteTag"] = nil
    row["id"] = legacy
    files[.liveDrawing] = try JSONSerialization.data(withJSONObject: row)
    let play = SavedPlay(store: files)
    #expect(play.drawing(id(old), scene: room.scene, endsAt: room.endsAt, content: content) == nil)
    #expect(play.notice == "Could not restore your drawing.")
    #expect(files[.liveDrawing] == nil)
}

@Test(arguments: [false, true]) func exhaustedLockKeepsTheDrawing(_ reconnectAgain: Bool) throws {
    let invite = try Invite("https://duck.example/play#abcdefghijklmnopqrstuv.abcdefghijklmnopqrstuw",
                            site: "https://duck.example", local: false)
    var line = FakeLine()
    try line.join()
    guard case .drawing(let round, _, _) = line.seat.view else { Issue.record("Missing drawing"); return }
    let files = MemoryStore()
    let saved = SavedPlay(store: files)
    let id = try #require(line.seat.drawingID(in: invite))
    let draft = Draft.staying(at: round.round.scene.start(of: .three))
    let lock = ClientMsg.lock(round.round.id, draft)
    saved.save(draft, for: id)
    line.give(.submit(lock))
    for attempt in 1...2 {
        #expect(line.effects == [.send(lock)])
        saved.sync(line.seat, in: invite)
        if attempt == 1 || reconnectAgain {
            line.give(.lost(1006))
            line.advance(1)
            line.give(.opened)
            line.give(.message(try reply("welcome")))
        }
        line.give(.message(try reply("view-drawing")))
        if attempt == 1 { #expect(line.seat.fault == nil) }
    }
    saved.sync(line.seat, in: invite)
    #expect(line.effects.isEmpty && !line.seat.waiting && !line.seat.held)
    #expect(line.seat.fault?.why == "Your arrow did not lock.")
    #expect(line.seat.fault?.fix == "Tap Lock again.")
    #expect(files[.locks] == nil)
    line.give(.lost(1006))
    line.advance(1)
    line.give(.opened)
    line.give(.message(try reply("welcome")))
    line.give(.message(try reply("view-drawing")))
    #expect(line.seat.fault?.fix == "Tap Lock again.")
    let content = try madeUp()
    #expect(saved.drawing(id, scene: round.round.scene, endsAt: round.roundEndsAt, content: content) == draft)
    if reconnectAgain {
        line.give(.submit(lock))
        #expect(line.effects == [.send(lock)] && line.seat.fault == nil)
    } else {
        line.give(.message(try reply("view-drawing-locked")))
        #expect(line.seat.fault == nil)
    }
}

@Test func sentLockOnlyRetriesOnceOnTheSameDrawing() throws {
    let lock = ClientMsg.lock("made-up-round-1", .staying(at: Point(x: 2, y: 6)))
    let raw = String(decoding: try fixture("server/view-drawing"), as: UTF8.self)
    let changed = raw.replacingOccurrences(of: "made-up-round-1", with: "made-up-round-2")
    let other = try JSONDecoder().decode(ServerMsg.self, from: Data(changed.utf8))
    for scenario in ["lost", "refused", "answered", "new round", "moved on", "other seat"] {
        var line = FakeLine()
        try line.join()
        line.give(.submit(lock))
        if scenario == "refused" { line.give(.message(try reply("refused"))) }
        if scenario == "answered" { line.give(.message(try reply("view-drawing"))) }
        for attempt in 1...2 {
            line.give(.lost(1006))
            line.advance(1)
            line.give(.opened)
            let welcome = try reply("welcome")
            line.give(.message(scenario == "other seat" ? .welcome(.two, "made-up-2") : welcome))
            #expect(!line.effects.contains(.send(lock)))
            let page = try reply(scenario == "moved on" ? "view-waiting-for-coach" : "view-drawing")
            line.give(.message(scenario == "new round" ? other : page))
            if scenario == "new round" && attempt == 1 { #expect(line.seat.fault?.field == "roundId") }
            #expect(line.effects.contains(.send(lock)) == (scenario == "lost" && attempt == 1), "\(scenario) \(attempt)")
        }
    }
}

@Test func anotherSeatsLockNeverReplacesMyDrawing() throws {
    var line = FakeLine()
    line.give(.start)
    line.give(.opened)
    line.give(.message(.welcome(.two, "made-up-token-2")))
    line.give(.message(try reply("view-drawing")))
    line.give(.message(try reply("view-drawing-locked")))
    guard case .drawing(let current, nil, nil) = line.seat.view else {
        Issue.record("Seat three's answer got through")
        return
    }
    #expect(current.choices == ["someone", "clear", "the", "kettle", "first"])
    line.give(.pause)
    line.give(.message(try reply("view-revealed")))
    guard case .drawing = line.seat.view else { Issue.record("Old line changed the page"); return }
}

@Test func terminalCasesAndRefusals() throws {
    for code in [4004, 4009] {
        var line = FakeLine()
        try line.join()
        line.give(.lost(code))
        #expect(line.seat.status == .stopped)
        #expect(line.effects.contains(.forget) == (code == 4004))
        #expect(line.seat.fault?.why.contains(code == 4004 ? "closed" : "another") == true)
        line.advance(30)
        #expect(line.effects.isEmpty)
    }
    var line = FakeLine()
    try line.join()
    line.give(.message(try reply("refused")))
    line.give(.message(try reply("view-drawing")))
    #expect(line.seat.fault?.field == "roundId")
    line.give(.pause)
    line.give(.start)
    line.give(.opened)
    #expect(line.effects == [.send(.key("made-up-token-3"))])
    line.give(.message(try reply("refused")))
    #expect(line.seat.status == .stopped)
}

// madeUp: true
@Test @MainActor func spokenInviteIncludesBothCodes() throws {
    let sample = CoachSessionTests()
    let ticket = try sample.ticket()
    let place = try #require(ticket.available.first)
    let spoken = try #require(ticket.spokenCode(place, includeRoom: true))
    #expect(spoken.replacing(" ", with: "") == "Room\(sample.codes[0]).Seatcode\(sample.codes[2]).")
}

@Test func joinByLiveCode() throws {
    let site = "https://duck.example/"
    let room = "Abcdefghijklmnopqr_12-"
    let code = "-bcdefghijklmnopqr-123"
    let link = site + "play#" + room + "." + code
    let full = try Invite(link, site: site, local: false)
    for separator in [".", " ", "-", " - ", "\n"] {
        let pair = room + separator + code
        for input in [pair, " #\(pair) ", site + "play#" + pair] {
            let invite = try? Invite(input, site: site, local: false)
            #expect(invite?.socket == full.socket && invite?.code == code)
        }
    }
    for input in ["abcde abcd", "ABCDE-ABCD", site + "play#abcde.abcd"] {
        do { _ = try Invite(input, site: site, local: false); Issue.record("Accepted practice") }
        catch { #expect(error.rawValue == "That is a practice code. Ask the coach for a live room code.") }
    }
    for bad in [room + code, room + "--" + code, room + "." + code + ".", "other#" + room + "." + code] {
        #expect(throws: Invite.Fault.self) { try Invite(bad, site: site, local: false) }
    }
    #expect(throws: Invite.Fault.self) { try Invite(room + "." + code, site: "", local: true) }
}

@Test func onlyExactNFCMarker() throws {
    let site = RoomSite("https://duck.example", debug: false)
    let fragment = "#Abcdefghijklmnopqr_123.Zbcdefghijklmnopqr-123"
    let page = site.origin + "/play"
    let full = try Invite(page + fragment, site: site.origin, local: false)
    let marked = page + "?via=nfc" + fragment
    let paste = try? Invite(marked, site: site.origin, local: false)
    let tap = try? site.universalLink(URL(string: marked)!)
    #expect(paste?.socket == full.socket && paste?.code == full.code)
    #expect(tap?.socket == full.socket && tap?.code == full.code)
    for query in ["?", "?via=NFC", "?via=%6efc", "?v%69a=nfc", "?via=nfc&", "?via=nfc&via=nfc", "?x=nfc"] {
        #expect(throws: Invite.Fault.self) { try site.universalLink(URL(string: page + query + fragment)!) }
    }
    #expect(throws: Invite.Fault.self) { try site.universalLink(URL(string: "https://other.example/play?via=nfc" + fragment)!) }
    #expect(throws: Invite.Fault.self) { try site.universalLink(URL(string: fragment)!) }
}

@Test func onlyTrustedPlayerLinks() throws {
    let site = "https://duck.example"
    let suffix = "/play#Abcdefghijklmnopqr_123.Zbcdefghijklmnopqr-123"
    let invite = try Invite(site + suffix, site: site, local: false)
    #expect(invite.socket.absoluteString == "wss://duck.example/api/rooms/Abcdefghijklmnopqr_123/socket")
    #expect(invite.code == "Zbcdefghijklmnopqr-123")
    #expect(throws: Invite.Fault.closed) { try Invite(site + suffix, site: "", local: false) }
    for host in ["http://duck.example", "https://duck.example:8888", "https://duck.example.other", "https://duck.example@other", "https://other@duck.example", "http://192.168.1.4.evil", "http://172.32.1.2"] {
        #expect(throws: Invite.Fault.self) { try Invite(host + suffix, site: site, local: true) }
    }
    for port in ["0", "65536", String(repeating: "9", count: 26)] {
        #expect(throws: Invite.Fault.self) { _ = try Invite(site + ":" + port + suffix, site: site, local: false) }
    }
    for bad in ["/play#abcde.abcd", suffix + ".more", suffix.replacingOccurrences(of: "play", with: "screen")] {
        #expect(throws: Invite.Fault.self) { try Invite(site + bad, site: site, local: false) }
    }
    let local = "http://192.168.1.4:8787" + suffix
    #expect(throws: Invite.Fault.self) { try Invite(local, site: site, local: false) }
    #expect(try Invite(local, site: "", local: true).socket.scheme == "ws")
}

@MainActor @Test(arguments: ["waiting", "confirmed", "ended", "finished", "other arrow", "site"])
func restartAfterReason(_ state: String) throws {
    let invite = try Invite("http://localhost/play#abcdefghijklmnopqrstuv.abcdefghijklmnopqrstuw", site: "", local: true)
    let files = MemoryStore()
    let saved = SavedPlay(store: files)
    let content = try madeUp()
    let maps = LiveMaps(content: content, invite: invite)
    var line = FakeLine()
    try line.join()
    let json = String(decoding: try fixture("server/view-drawing-locked"), as: UTF8.self)
    func locked(_ map: String) throws -> ServerMsg {
        try JSONDecoder().decode(ServerMsg.self, from: Data(json.replacing("Teapot", with: map).utf8))
    }
    guard case .view(.drawing(let round, let mine?, _)) = try locked(state == "site" ? "Orchard" : content.world.name)
    else { Issue.record("Missing lock"); return }
    let waiting = ServerMsg.view(.drawing(round, mine, nil))
    line.give(.message(waiting))
    _ = maps.sync(&line.seat, saved: saved)
    line.give(.lost(1006))
    let action = ClientMsg.reason(round.round.id, Reason(word: "Someone", basis: .took, feel: .guessing))
    line.give(.submit(action))
    _ = maps.sync(&line.seat, saved: saved)
    let opened = SavedPlay(store: files)
    line.seat = opened.resume(invite, token: "made-up")
    #expect(line.seat.held == (state != "site"))
    #expect(!opened.resume(invite, token: nil).held)
    line.give(.start)
    line.give(.message(try reply("welcome")))
    #expect(!line.effects.contains(.send(action)))
    switch state {
    case "confirmed": line.give(.message(try reply("view-drawing-locked")))
    case "ended": line.give(.message(try reply("view-revealed")))
    case "finished": line.give(.message(try reply("view-finished")))
    case "other arrow":
        let bytes = try JSONEncoder().encode(Draft.staying(at: round.round.scene.start(of: mine.seat)))
        var row = try #require(JSONSerialization.jsonObject(with: bytes) as? [String: Any])
        row["seat"] = mine.seat.rawValue
        row["roundId"] = mine.roundId
        let other = try JSONDecoder().decode(LiveAnswer.self, from: JSONSerialization.data(withJSONObject: row))
        try #require(other.draft != mine.draft)
        line.give(.message(.view(.drawing(round, other, nil))))
    default: line.give(.message(waiting))
    }
    if state == "waiting" {
        #expect(line.effects == [.send(action)])
        line.give(.message(try reply("view-drawing-locked")))
    } else {
        #expect(line.effects == (state == "finished" ? [.forget, .disconnect] : []))
    }
    _ = maps.sync(&line.seat, saved: opened)
    #expect(line.seat.reasonDraft == nil)
    #expect(files[.locks] == nil)
}

@Test func oneRoomKeepsItsOldSeatAndANewOne() throws {
    // madeUp: true
    let old = ["one", "first", "1"]
    var seats = try SeatKeys(JSONEncoder().encode(old))
    seats.set("two", token: "second", packed: .two)
    let back = try SeatKeys(JSONEncoder().encode(seats.rows))
    let both = back.row("one") == old && back.row("two")?.last == "2"
    #expect(both)
    seats.remove("two")
    #expect(seats.rows.count == 1 && seats.row("one") != nil)
}
