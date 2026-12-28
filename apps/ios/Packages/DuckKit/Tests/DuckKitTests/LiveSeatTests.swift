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
                #expect(facts.title == "Seat \(clear.seat.rawValue) has the job.")
                #expect(facts.countLine == "4 arrows, \(now.reading.groups.count) plans.")
            }
        case .view(.finished(let line, _, _)): #expect(line.contains("kettle"))
        default: Issue.record("Unexpected reply in \(name)")
        }
    }
    #expect(seen.count >= 10)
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
    let lost = scenario == "missing" || scenario == "guess"
    #expect(play.notice == (lost ? "Could not restore your drawing." : nil))
    if !lost { #expect(files[.liveDrawing] == nil) }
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
    for bad in ["/play#abcde.abcd", suffix + ".more", suffix.replacingOccurrences(of: "play", with: "screen")] {
        #expect(throws: Invite.Fault.self) { try Invite(site + bad, site: site, local: false) }
    }
    let local = "http://192.168.1.4:8787" + suffix
    #expect(throws: Invite.Fault.self) { try Invite(local, site: site, local: false) }
    #expect(try Invite(local, site: "", local: true).socket.scheme == "ws")
}
