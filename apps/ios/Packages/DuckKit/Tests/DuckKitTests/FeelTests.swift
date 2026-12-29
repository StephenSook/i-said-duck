import Foundation
import Testing
@testable import DuckKit

@Suite struct FeelTests {
    @Test func reasonKeepsOnlyKnownChoices() throws {
        for value in ["\"sure\"", "\"guessing\"", "\"maybe\"", "null", "42", ""] {
            let field = value.isEmpty ? "" : ",\"feel\":\(value)"
            let json = #"{"word":"now","basis":"took-it-this-way"\#(field)}"#
            let reason = try JSONDecoder().decode(Reason.self, from: Data(json.utf8))
            let bytes = try JSONEncoder().encode(ClientMsg.reason("made-up-round", reason))
            let message = try #require(JSONSerialization.jsonObject(with: bytes) as? [String: Any])
            let sent = try #require(message["reason"] as? [String: String])
            var expected = ["word": "now", "basis": "took-it-this-way"]
            if value == "\"sure\"" || value == "\"guessing\"" { expected["feel"] = String(value.dropFirst().dropLast()) }
            #expect(sent == expected)
        }
    }

    @Test func nearbyKeepsTheWordWithoutTheChoice() throws {
        #expect(!Reason.nearbySupportsFeel)
        for feel in [Reason.Feel.sure, .guessing] {
            let reason = Reason(word: "now", basis: .chose, feel: feel)
            #expect(reason.feel == feel)
            #expect(reason.forNearby == Reason(word: "now", basis: .chose))
            let data = try JSONEncoder().encode(reason.forNearby)
            let fields = try #require(JSONSerialization.jsonObject(with: data) as? [String: String])
            #expect(fields == ["word": "now", "basis": "chose-it"])
        }
    }

    @Test func savedChoicesWaitForTheRevealAndStayWithTheirRound() throws {
        let content = try madeUp()
        var room = Room(content: content)
        try room.send("Go now.", goals: [.oneClears])
        for seat in [Seat.three, .one] {
            let reason = Reason(word: "now", basis: .took, feel: seat == .one ? .guessing : .sure)
            try room.lock(.staying(at: room.scene.start(of: seat)), seat: seat, round: room.roundID, reason: reason)
        }
        func restore(_ room: Room, replacing choice: String = "guessing") throws -> Room {
            let bytes = try JSONEncoder().encode(Room.Snapshot(room))
            let json = String(decoding: bytes, as: UTF8.self).replacing("guessing", with: choice)
            return try JSONDecoder().decode(Room.Snapshot.self, from: Data(json.utf8)).restore(content)
        }
        var future = try restore(room, replacing: "maybe")
        try future.reveal()
        guard case .revealed(let partial, _) = future.view else { Issue.record("Missing round"); return }
        #expect(partial.reveal.feelLine == "1 of 2 was sure. 1 did not say.")
        room = try restore(room)
        #expect(!String(reflecting: room.view).contains("guessing"))
        #expect(room.bigScreen == .waiting(nil, locked: 2, total: 5))
        try room.reveal()
        let first = try restore(room)
        let json = String(decoding: try JSONEncoder().encode(Room.Snapshot(first)), as: UTF8.self)
        #expect(json.contains(#""feelCount":"#))
        #expect(!json.contains(#""feel":"#))
        try room.finish(LastLine(leftOpen: true))
        guard case .finished(let card) = room.view else { Issue.record("Missing card"); return }
        let line = "1 of 2 was guessing."
        #expect(card.shareText.contains(line))
        #expect(!card.text.contains(line))
        guard case .open(let map) = first.bigScreen else { Issue.record("Missing map"); return }
        #expect(map.count.contains(line))
        #expect(room.bigScreen.finishedLine?.text.contains(line) == true)
        room = first
        try room.next()
        try room.send("Wait.")
        try room.lock(.staying(at: room.scene.start(of: .one)), seat: .one, round: room.roundID)
        try room.reveal()
        guard case .revealed(let now, let before?) = room.view else { Issue.record("Missing comparison"); return }
        #expect(before.reveal.feelLine == line)
        #expect(TableModel(content: content, shown: before).feelLine == line)
        #expect(TableModel(content: content, shown: now).feelLine == nil)
        #expect(before.spoken.contains(line))
        #expect(!before.spoken.contains("Seat 3 was sure."))
        #expect(now.reveal.feelLine == nil)
        #expect(!now.spoken.contains("did not say"))
    }

    @Test func oldRevealedSaveLosesChoicesOnRead() throws {
        let content = try madeUp()
        var room = Room(content: content)
        try room.send("Go now.", goals: [.oneClears])
        for seat in Seat.allCases {
            let feel: Reason.Feel? = seat == .five ? nil : seat == .four ? .sure : .guessing
            try room.lock(.staying(at: room.scene.start(of: seat)), seat: seat, round: room.roundID,
                          reason: Reason(word: "now", basis: .took, feel: feel))
        }
        let raw = try JSONEncoder().encode(Room.Snapshot(room))
        var old = try #require(JSONSerialization.jsonObject(with: raw) as? [String: Any])
        old["revealed"] = [old.removeValue(forKey: "drawing")!]
        let data = try JSONSerialization.data(withJSONObject: old)
        let files = MemoryStore()
        let play = SavedPlay(store: files)
        play.saveSolo(room, page: .arrows, line: LastLine(leftOpen: true))
        let original = try #require(files.read(.solo))
        var save = try #require(JSONSerialization.jsonObject(with: original) as? [String: Any])
        save["room"] = try JSONSerialization.jsonObject(with: data)
        try files.write(JSONSerialization.data(withJSONObject: save), to: .solo)
        let back = try #require(play.solo(content)).room
        let cleaned = String(decoding: try #require(files.read(.solo)), as: UTF8.self)
        #expect(cleaned.contains(#""feelCount":"#))
        #expect(!cleaned.contains(#""feel":"#))
        guard case .revealed(let now, _) = back.view else { Issue.record("Missing reveal"); return }
        #expect(now.reveal.feelLine == "3 of 5 were guessing. 1 did not say.")
        #expect(now.reasons.count == 5)
        #expect(now.reasons.allSatisfy { $0.reason.feel == nil })
        let saved = try JSONEncoder().encode(Room.Snapshot(back))
        #expect(!String(decoding: saved, as: UTF8.self).contains(#""feel":"#))
    }

    @Test func recordedRetryAndCardCountOnlyWhatPlayersSaid() throws {
        let sample = RecordingTests()
        let content = try madeUp()
        let run = try #require(Recording.list(content, Data(sample.index.utf8)).first)
        let guesses = [4, 1, 2].map { seat in
            #"{"seat":\#(seat),"reason":{"word":"now","basis":"chose-it","feel":"guessing"}}"#
        }
        let old = #"{ "seat": 2, "reason": { "word": "now", "basis": "took-it-this-way" } }"#
        let unsaid = old.replacing(#""seat": 2"#, with: #""seat": 3"#)
        let rows = try sample.rows().replacing(old, with: ([unsaid] + guesses).joined(separator: ","))
        let result = try run.play(Data(rows.utf8), mine: nil)
        let retry = try #require(result.rounds.last)
        #expect(retry.reasons.map(\.seat) == [.three, .four, .one, .two])
        let shown = retry.shown
        let line = "3 of 5 were guessing. 2 did not say."
        #expect(shown.reveal.feelLine == line)
        let counted = try sample.rows().replacing(#""reasons":"#, with: #""feelCount":{"sure":0,"guessing":3},"reasons":"#)
        let replay = try run.play(Data(counted.utf8), mine: nil)
        #expect(replay.rounds.last?.shown.reveal.feelLine == line)
        #expect(!result.rounds[0].shown.spoken.contains("did not say"))
        #expect(shown.spoken.contains(line))
        #expect(!shown.spoken.contains("did not say if"))
        #expect(!shown.spoken.contains("Seat 1 was guessing."))
        #expect(retry.reasons.allSatisfy { $0.reason.feel == nil })
        let card = Card(line: LastLine(leftOpen: true), habit: shown.habit, result: shown.result, shown: shown)
        #expect(card.caption.contains(line))
        #expect(card.shareText.components(separatedBy: "\n").filter { $0 == line }.count == 1)
    }
}
