import Foundation
import Testing
@testable import DuckKit

@Suite struct LastLineTests {
    private struct Table: Decodable {
        let madeUp: Bool
        let wording: String
        let faults: [String: Refusal]
        let cases: [[String]]
    }

    private func revealed(_ wording: String) throws -> Room {
        var room = Room(content: try madeUp())
        try room.send(wording, goals: [.ignore])
        try room.lock(.staying(at: room.scene.start(of: .one)), seat: .one, round: room.roundID)
        try room.reveal()
        return room
    }

    @Test func websiteCases() throws {
        let url = repo.appending(path: "apps/android/room/src/test/resources/last-line.json")
        let table = try JSONDecoder().decode(Table.self, from: Data(contentsOf: url))
        try #require(table.madeUp && table.cases.count >= 40)
        let start = try revealed(table.wording)
        guard case .revealed(let now, _) = start.view else { Issue.record("Expected reveal"); return }
        #expect(now.suggestedLine.skipIf == table.cases[0][3])
        for row in table.cases {
            var room = start
            let line = LastLine(who: row[0], withWhat: row[1], when: row[2], skipIf: row[3])
            if row[4] == "ok" {
                try room.finish(line)
                guard case .finished(let card) = room.view else { Issue.record("Expected card"); return }
                #expect(card.line.text == "\(row[0]) checks it with \(row[1]), \(row[2]). Skip it if \(row[3]).")
            } else {
                let fault = try #require(table.faults[row[4]])
                #expect(throws: fault, "\(row)") { try room.finish(line) }
            }
        }
    }

    @Test func suggestionDoesNotCopyTheCoach() throws {
        var room = try revealed("You see it is NOT there!")
        guard case .revealed(let now, _) = room.view else { Issue.record("Expected reveal"); return }
        #expect(now.suggestedLine.skipIf == "their alarm box is gone")
        // One arrow is too few to name a seat, so the coach picks one.
        var line = now.suggestedLine
        if line.who.isEmpty { line.who = "Seat 2" }
        try room.finish(line)
    }
}
