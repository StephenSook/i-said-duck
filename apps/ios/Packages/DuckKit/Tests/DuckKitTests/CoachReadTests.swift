import Foundation
import Testing
@testable import DuckKit

@Suite struct CoachReadTests {
    private struct Sample: Decodable {
        struct Row: Decodable {
            let count: Int
            let drone, ignore, assign: Bool
            let seats: [Seat]?
            let title, spot, goal, walkers, ours, line: String
        }
        let madeUp: Bool
        let words, credit: String
        let cases: [Row]
    }

    @Test func sharedReadings() throws {
        let content = try madeUp()
        let data = try Data(contentsOf: madeUpFolder.appending(path: "coach-reads.json"))
        let sample = try JSONDecoder().decode(Sample.self, from: data)
        try #require(sample.madeUp && sample.cases.count >= 4)
        func reopen(_ room: Room) throws -> Room {
            let bytes = try JSONEncoder().encode(Room.Snapshot(room))
            return try JSONDecoder().decode(Room.Snapshot.self, from: bytes).restore(content)
        }
        for row in sample.cases {
            var room = Room(content: content)
            try room.send(sample.words, goals: [row.ignore ? .ignore : .oneClears])
            for seat in Seat.allCases.prefix(row.count) {
                var draft = Draft.staying(at: room.scene.start(of: seat))
                if seat == .one {
                    draft = try content.walk(seat, to: "The corner", in: room.scene.id)
                    if row.drone { draft.stamp = Stamp(ability: "Drone") }
                }
                try room.lock(draft, seat: seat, round: room.roundID)
            }
            try room.reveal()
            guard case .revealed(let old, _) = try reopen(room).view else { Issue.record("Missing old round"); return }
            #expect(throws: Refusal.self) { try room.readRound(old.id, .seats([.one, .one])) }
            if row.count < 5 { #expect(throws: Refusal.self) { try room.readRound(old.id, .seats([.five])) } }
            try room.readRound(old.id, row.seats.map(CoachReading.seats) ?? .unsure)
            room = try reopen(room)
            guard case .revealed(let shown, _) = room.view else { Issue.record("Missing round"); return }
            let facts = shown.reveal
            #expect(old.arrows == shown.arrows && old.answers == shown.answers && old.goals == shown.goals)
            #expect(facts.title == row.title && facts.spotWord == row.spot)
            #expect(facts.spotLine == row.title && facts.requestLine(alone: true) == row.title)
            #expect(facts.goalLine == row.goal && facts.headline(alone: true) == row.walkers)
            #expect(facts.spoken.contains(row.title) && facts.spoken.contains(row.ours))
            #expect(shown.canAssign == row.assign)
            let table = TableModel(content: content, shown: shown)
            #expect(TableWords.spoken(table, at: table.start, following: nil).contains(row.spot))
            #expect(!TableWords.window(table).contains("attacker"))
            var undo = room
            try undo.readRound(old.id, nil)
            guard case .revealed(let restored, _) = try reopen(undo).view else { Issue.record("Missing undo"); return }
            #expect(restored.reveal == old.reveal)
            let reopened = try reopen(undo)
            #expect(reopened.coachReads == 1)
            try undo.next()
            #expect(throws: Refusal.self) { try undo.readRound(old.id, .unsure) }
            var line = shown.suggestedLine.cardJob(shown.team, pick: false)
            if !row.assign {
                #expect(throws: Refusal.self) { try room.finish(line) }
                line.leftOpen = true
            }
            try room.finish(line)
            #expect(throws: Refusal.self) { try room.readRound(old.id, nil) }
            guard case .finished(let card) = try reopen(room).view else { Issue.record("Missing card"); return }
            #expect(card.text == row.line)
            #expect(card.shareText.contains(sample.credit + " " + row.title + "\n" + row.ours))
        }
    }
}
