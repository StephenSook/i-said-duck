import Foundation
import Testing
@testable import DuckKit

private struct GoalCases: Decodable {
    struct Row: Decodable {
        let goals: [String]
        let count: Int
        let first, result, line: String
    }
    let madeUp: Bool
    let cases: [Row]
}

@Test func sharedGoalCases() throws {
    let data = try Data(contentsOf: repo.appending(path: "web/src/local/goal-cases.json"))
    let examples = try JSONDecoder().decode(GoalCases.self, from: data)
    try #require(examples.madeUp && !examples.cases.isEmpty)
    let content = try madeUp()
    let goals: [String: Goal] = ["clear-with-ability": .oneClears, "go-around": .goAround, "ignore": .ignore]
    for row in examples.cases {
        var room = Room(content: content)
        let marked = try row.goals.map { try #require(goals[$0]) }
        try room.send(Sentences.first, goals: marked)
        for seat in Seat.allCases.prefix(row.count) {
            var draft = Draft.staying(at: room.scene.start(of: seat))
            if seat == .one && row.first != "stay" {
                draft = try content.walk(seat, to: row.first == "clear" ? "The corner" : "Back yard", in: room.scene.id)
                if row.first == "clear" { draft.stamp = Stamp(ability: "Drone") }
            }
            try room.lock(draft, seat: seat, round: room.roundID)
        }
        try room.reveal()
        guard case .revealed(let now, _) = room.view else { Issue.record("Expected reveal"); return }
        #expect(String(describing: now.result) == row.result)
        #expect(now.goalLine == row.line)
        if row.result == "uncertain" {
            #expect(now.suggestedLine.who.isEmpty)
            try room.finish(LastLine(leftOpen: true))
            guard case .finished(let card) = room.view else { Issue.record("Expected card"); return }
            #expect(card.shareText.contains(row.line))
        }
    }
}
