import Foundation
import Testing
@testable import DuckKit

@Suite struct RecordingTests {
    let index = """
    [{"madeUp":true,"group":"Group 1","people":5,"consent":"2030-01-02","scene":0,"kind":"first",
      "wording":"Somebody clear the alarm box before we go in.","recordedOn":"2030-01-02","sawRoundBefore":false}]
    """
    func rows() throws -> String {
        let file = madeUpFolder.appending(path: "recorded-session.json")
        return try "[" + String(contentsOf: file, encoding: .utf8) + "]"
    }

    @Test func missingReleaseKeepsOriginalAnswerIndex() throws {
        let content = try madeUp()
        let extra = index.replacing(#""scene":0"#, with: #""scene":\#(content.scenes.count)"#)
        let headers = Data((extra.replacing("Group 1", with: "Group 2").dropLast() + "," + index.dropFirst()).utf8)
        let original = try rows()
        let answers = Data((original.replacing("Group 1", with: "Group 2").dropLast() + "," + original.dropFirst()).utf8)
        let runs = try Recording.list(content, headers)
        #expect(runs.map(\.id) == [1])
        let run = try #require(runs.first)
        #expect(try run.play(answers, mine: nil).rounds.count == 2)
    }

    @Test func releasedRecording() throws {
        let content = try madeUp()
        let record = content.scenes[0]
        let walks = try #require(content.places[record.scene.id])
        func json(_ value: some Encodable) throws -> String {
            String(decoding: try JSONEncoder().encode(value), as: UTF8.self)
        }
        let scene = try json(record).replacing(record.scene.id, with: "released").replacing(record.similarId, with: "released")
        let file = try """
        {"madeUp":true,"scenes":[\(scene)],"habits":[\(json(content.habit(record.habitId)))],"places":{"released":\(json(walks))}}
        """.replacing(record.habitId, with: "released-habit")
        let position = content.scenes.count
        let later = #""later":[{"madeUp":true,"scene":\#(position),"kind":"new-words","wording":"Clear the box now.","recordedOn":"2030-01-03","sawRoundBefore":true}]"#
        let header = index.replacing(#""scene":0"#, with: #""scene":\#(position),\#(later)"#)
        let answers = try rows().replacing(#""scene": 0"#, with: #""scene": \#(position)"#)
        let runs = try Recording.list(content, Data(header.utf8), released: Data(file.utf8))
        let run = try #require(runs.first)
        #expect(run.places == walks)
        let result = try run.play(Data(answers.utf8), mine: nil)
        #expect(result.rounds.map(\.shown.round.scene.id) == ["released", "released"])
        let retryOnly = index.replacing(#""scene":0"#, with: #""scene":0,\#(later)"#)
        let mixed = Data((retryOnly.dropLast() + "," + index.dropFirst()).utf8)
        let original = try rows()
        let retry = answers.replacing(#""scene": \#(position)"#, with: #""scene": 0"#, maxReplacements: 1)
        let both = Data((retry.dropLast() + "," + original.dropFirst()).utf8)
        let full = try Recording.list(content, mixed, released: Data(file.utf8))
        let first = try #require(full.first)
        #expect(try first.play(both, mine: nil).rounds.map(\.shown.round.scene.id) == [record.scene.id, "released"])
        for bad in ["[", file.replacing("true", with: "false"), file.replacing("players", with: "missing")] {
            let remaining = try Recording.list(content, mixed, released: Data(bad.utf8))
            #expect(remaining.map(\.id) == [1])
            let other = try #require(remaining.first)
            #expect(try other.play(both, mine: nil).rounds.count == 2)
        }
    }

    @Test func sharedSession() throws {
        let content = try madeUp()
        let shipped = try Data(contentsOf: repo.appending(path: "web/src/source/recordings.json"))
        #expect(try Recording.list(content, shipped).isEmpty)
        let list = try Recording.list(content, Data(index.utf8))
        let run = try #require(list.first)
        let data = Data(try rows().utf8)
        let skip = try run.play(data, mine: nil)
        let draft = try content.walk(.one, to: "Long gate", in: run.round.scene.id)
        let result = try run.play(data, mine: draft)
        #expect(skip.mine == nil && result.mine == draft)
        #expect(result.heading == "Group 1. 5 people. 2 rounds.")
        #expect(result.rounds.map(\.label) == ["Recorded run, 5 people, Jan 2, 2030.", "Recorded run, 5 people, Jan 3, 2030."])
        #expect(result.rounds.map(\.shown.kind) == [.first, .newWords])
        #expect(result.rounds.map(\.shown.result) == [.met, .missed])
        #expect(result.rounds.last?.seen == true)
        #expect(result.rounds.last?.title == "New words: now")
        #expect(result.rounds.last?.reasons.first?.reason == Reason(word: "now", basis: .took))
        #expect(result.rounds.map(\.shown.answers) == skip.rounds.map(\.shown.answers))
        #expect(result.rounds.allSatisfy { $0.shown.answers.map(\.seat) == Seat.allCases })
        #expect(result.rounds.last?.shown.goalLine.contains(Sentences.leftOpen) == true)
    }

    @Test func comparisonIncludesRepeat() throws {
        let list = try Recording.list(madeUp(), Data(index.utf8))
        let run = try #require(list.first)
        let json = try JSONSerialization.jsonObject(with: Data(rows().utf8))
        var session = try #require((json as? [[String: Any]])?.first)
        var rounds = try #require(session["rounds"] as? [[String: Any]])
        var retry = rounds[0]
        retry["kind"] = "same-words"
        rounds.insert(retry, at: 1)
        session["rounds"] = rounds
        let result = try run.play(JSONSerialization.data(withJSONObject: [session]), mine: nil)
        #expect(result.comparison?.contains(" Same words again: nobody spent anything here. After:") == true)
    }

    @Test func sameWordsThenMissingSeat() throws {
        let list = try Recording.list(madeUp(), Data(index.utf8))
        let run = try #require(list.first)
        let json = try JSONSerialization.jsonObject(with: Data(rows().utf8))
        var session = try #require((json as? [[String: Any]])?.first)
        var rounds = try #require(session["rounds"] as? [[String: Any]])
        var retry = try #require(rounds.last)
        retry["kind"] = "same-words"
        rounds.append(retry)
        session["rounds"] = rounds
        let data = try JSONSerialization.data(withJSONObject: [session])
        let result = try run.play(data, mine: nil)
        #expect(result.rounds.map(\.title) == ["First words", "New words: now", "Same words again"])
        #expect(result.comparison?.contains("Same words again:") == false)
        var answers = try #require(retry["answers"] as? [[String: Any]])
        answers.removeLast()
        rounds[2]["answers"] = answers
        session["rounds"] = rounds
        let partial = try JSONSerialization.data(withJSONObject: [session])
        #expect(throws: (any Error).self) { try run.play(partial, mine: nil) }
    }

    @Test func brokenSession() throws {
        let content = try madeUp()
        let list = try Recording.list(content, Data(index.utf8))
        let run = try #require(list.first)
        let text = try rows()
        for bad in [index.replacing("Group 1", with: ""), index.replacing("2030-01-02", with: "2030-04-31"),
                    index.replacing("\"people\":5", with: "\"people\":4")] {
            #expect(throws: (any Error).self) { try Recording.list(content, Data(bad.utf8)) }
        }
        for bad in ["[", "[]", text.replacing("2030-01-03", with: "2030-02-30"),
                    text.replacing("new-words", with: "same-words"), text.replacing("Clear the box now.", with: "Go."),
                    text.replacing("\"x\": 6,", with: "\"x\": 99,"),
                    text.replacing("Group 1", with: "Group 2"), text.replacing("\"seat\": 5", with: "\"seat\": 4"),
                    text.replacing("\"madeUp\": true", with: "\"madeUp\": false"),
                    text.replacing("\"scene\": 0", with: "\"scene\": 99"),
                    text.replacing("clear-with-ability", with: "other")] {
            #expect(throws: (any Error).self) { try run.play(Data(bad.utf8), mine: nil) }
        }
    }
}
