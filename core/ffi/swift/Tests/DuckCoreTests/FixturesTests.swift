import DuckCore
import Foundation
import Testing

/// The text of each `"draft": {...}` as the file has it. JSONSerialization would write a number like 0.1 in another way.
private func drafts(in file: String) throws -> [String] {
    let whole = try String(contentsOf: repo.appending(path: file), encoding: .utf8)
    return whole.components(separatedBy: "\"draft\": ").dropFirst().map { rest in
        var depth = 0
        var end = rest.startIndex
        for at in rest.indices {
            if rest[at] == "{" { depth += 1 }
            if rest[at] == "}" { depth -= 1 }
            if depth == 0 { end = at; break }
        }
        return String(rest[...end])
    }
}

@Test func aFingerprintIsTheSameBytesAsEverywhereElse() throws {
    let cases = try #require(try example("commit.json")["cases"] as? [Fields])
    let drafts = try drafts(in: "contracts/fixtures/commit.json")
    #expect(cases.count >= 3 && drafts.count == cases.count)
    for (c, draft) in zip(cases, drafts) {
        func word(_ name: String) throws -> String { try #require(c[name] as? String) }
        let seat = Int32(try #require(c["seat"] as? Int))
        let made = try commitBytes(room: word("room"), round: word("round"), wording: word("wording"), seat: seat, key: word("key"), draftJson: draft, secret: word("secret"))
        let (hex, about) = (try word("hex"), try word("about"))
        #expect(made.map { String(format: "%02x", $0) }.joined() == hex, "\(about)")
    }
    #expect(throws: DuckError.self) { try commitBytes(room: "r", round: "r", wording: "w", seat: 6, key: "k", draftJson: drafts[0], secret: "s") }
}

@Test func everyExampleMessageReadsBackTheSameAndAnExtraFieldIsRefused() throws {
    let kinds: [(String, (String) throws -> String)] = [
        ("server", { try parseServerMsg(json: $0) }), ("client", { try encodeClientMsg(json: $0) }), ("nearby", { try parseNearbyMsg(json: $0) }),
    ]
    for (folder, read) in kinds {
        let files = try FileManager.default.contentsOfDirectory(atPath: repo.appending(path: "contracts/fixtures/\(folder)").path())
        #expect(files.count > 10)
        for file in files {
            var msg = try #require(try example("\(folder)/\(file)")["msg"] as? Fields)
            #expect(try parsed(read(text(msg))) == parsed(text(msg)), "\(file)")
            msg["isCoach"] = true
            let more = try text(msg)
            #expect(throws: DuckError.self, "\(file)") { try read(more) }
        }
    }
}

@Test func aServerRoomSaysHelloByItselfAndShowsWhatTheRoomSays() throws {
    let room = ServerRoom(seatCode: "code-1", token: nil)
    #expect(try room.opened().send == [#"{"type":"hello","seatCode":"code-1"}"#])
    let welcome = try room.heard(json: text(try #require(try example("server/welcome.json")["msg"])))
    #expect(welcome.at == .open && welcome.token != nil)
    let msg = try #require(try example("server/view-drawing.json")["msg"] as? Fields)
    let view = try #require(try room.heard(json: text(msg)).viewJson)
    #expect(try parsed(view) == parsed(text(try #require(msg["view"]))))
    #expect(try room.dropped().at == .left)
    #expect(try room.act(clientMsgJson: text(try #require(try example("client/lock.json")["msg"]))).held)
    #expect(throws: DuckError.self) { try room.act(clientMsgJson: #"{"type":"hello","token":"x"}"#) }
}

@Test func theReaderGivesTheAnswersInTheExamples() throws {
    let msg = try #require(try example("server/view-revealed.json")["msg"] as? Fields)
    let shown = try #require((msg["view"] as? Fields)?["now"] as? Fields)
    let asked: Fields = [
        "answers": try #require(shown["answers"]), "spot": try #require((shown["notes"] as? Fields)?["spot"]),
        "goals": try #require(shown["goals"]), "deadline": try #require(shown["entryAt"]),
    ]
    let wanted = try #require(shown["reading"] as? Fields)
    let got = try #require(try parsed(readArrows(json: text(asked))) as? Fields)
    for part in ["owner", "seats", "usedAbility", "groups", "goalsMet", "sure"] {
        #expect(try #require(wanted[part] as? NSObject) == #require(got[part] as? NSObject), "\(part)")
    }
    let constants = try read("contracts/constants.json")
    let topSpeed = try #require(constants["topSpeed"] as? Double)
    let limits = #"{"topSpeed":\#(topSpeed),"roundEndsAt":30}"#
    func word(_ path: String) -> String { checkDraft(draftJson: #"{"path":\#(path),"leaveAt":0,"stamp":null,"endLevel":0}"#, limitsJson: limits) }
    #expect(word(#"[{"x":0,"y":0},{"x":50,"y":0}]"#) == "ok")
    #expect(word(#"[{"x":0,"y":0}]"#) == "too-short")
    #expect(word("[]") == "empty")
    let ring = try #require(try parsed(reachRing(startJson: #"{"x":3,"y":4}"#, leaveAt: 0, limitsJson: limits)) as? [Fields])
    #expect(ring.count == constants["ringPoints"] as? Int)
    #expect(abs(try #require(ring[0]["x"] as? Double) - (3 + 30 * topSpeed)) < 1e-9)
}
