import Foundation
import Testing
@testable import DuckKit

@Suite struct LastLineTests {
    @Test func liveLines() throws {
        let content = try madeUp()
        let url = repo.appending(path: "apps/android/room/src/test/resources/last-line.json")
        let table = try #require(JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any])
        let rows = try #require(table["live"] as? [[String: Any]])
        try #require(table["madeUp"] as? Bool == true && rows.count >= 9)
        for row in rows {
            let number = try #require(row["seat"] as? Int)
            let seat = try #require(Seat(rawValue: number))
            var player = LiveSeat(code: "made-up")
            _ = player.step(.start, at: 0)
            _ = player.step(.message(.welcome(seat, "made-up")), at: 0)
            if row["reload"] == nil {
                var now = try #require(table["now"] as? [String: Any])
                var habit = try #require(now["habit"] as? [String: Any])
                if row["alive"] != nil { habit["state"] = "alive" }
                now["habit"] = habit
                if let map = row["map"] {
                    var scene = try #require(now["scene"] as? [String: Any])
                    scene["map"] = map
                    now["scene"] = scene
                }
                let shown = try JSONDecoder().decode(LiveShown.self, from: JSONSerialization.data(withJSONObject: now))
                _ = player.step(.message(.view(.revealed(shown, nil, nil))), at: 1)
            }
            if row["gap"] != nil {
                _ = player.step(.lost(0), at: 1)
                _ = player.step(.tick, at: 2)
                _ = player.step(.message(.welcome(seat, "made-up")), at: 2)
            }
            var fields = try #require(table["card"] as? [String: Any])
            fields["leftOpen"] = row["leftOpen"] != nil
            let data = try JSONSerialization.data(withJSONObject: fields)
            let card = try JSONDecoder().decode(ServerMsg.LastCard.self, from: data)
            let sent = try JSONDecoder().decode(LastLine.self, from: data).text
            _ = player.step(.message(.view(.finished(sent, card, row["sent"] as? String))), at: 2)
            guard case .finished(let line, _, let mine) = player.display(in: content) else { Issue.record("Expected finish"); return }
            #expect(line == sent)
            #expect(mine == row["mine"] as? String)
        }
    }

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

    @Test func nearbyUsesOnlyOpenedSeats() throws {
        let room = try revealed("Wait here.")
        guard case .revealed(let now, _) = room.view else { Issue.record("Expected reveal"); return }
        var plan = now.suggestedLine
        plan.who = "Seat 2"
        #expect(throws: Refusal.self) { try now.nearbyCard(plan) }
        plan.who = "Seat 1"
        let card = try now.nearbyCard(plan)
        #expect(card.text.contains("The coach chose Seat 1."))
        let lines = card.personalLines(in: room.content.world)
        #expect(lines.count == 5 && lines[0].hasPrefix("This is your job."))
        #expect(lines[1].contains("No arrow from you in this one."))
        let refused = card.personalLines(in: room.content.world, refused: [.two])
        #expect(refused[1].contains("Your arrow was refused."))
        #expect(refused[2].contains("No arrow from you in this one."))
        plan.skipIf = "now"
        #expect(throws: Refusal.self) { try now.nearbyCard(plan) }
        let left = try now.nearbyCard(LastLine(leftOpen: true))
        #expect(left.text.contains("Still open: nobody has this job."))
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
