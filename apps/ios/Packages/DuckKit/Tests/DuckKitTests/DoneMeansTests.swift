import Foundation
import Testing
@testable import DuckKit

@Test func sharedDoneMeans() throws {
    struct Cases: Decodable {
        struct Row: Decodable {
            let scene, line: String
            let goals, moves: [String]
            let map: String?
        }
        let madeUp: Bool
        let cases: [Row]
    }
    let file = repo.appending(path: "web/src/reveal/doneMeans.cases.json")
    let table = try JSONDecoder().decode(Cases.self, from: Data(contentsOf: file))
    try #require(table.madeUp && !table.cases.isEmpty)
    let maps = try madeUp().examples
    let choices: [String: Goal] = ["clear-with-ability": .oneClears, "any": .oneClears, "ignore": .ignore, "go-around": .goAround]
    for row in table.cases {
        let content = try #require(maps.first { $0.places[row.scene] != nil })
        let record = content.record(row.scene)
        let habit = content.habit(record.habitId)
        let notes = Notes(habit: habit, spot: record.spot)
        let round = Round(id: "practice", scene: record.scene, notes: notes, wording: "Check it.")
        let goals = try row.goals.map { try #require(choices[$0]) }
        let answers = try zip(Seat.allCases, row.moves).map { seat, move in
            var draft = record.scene.staying(seat)
            if move != "stay" {
                draft = try content.walk(seat, to: move == "clear" ? "The corner" : "Back yard", in: row.scene)
                if move == "clear" { draft.stamp = Stamp(ability: "Drone") }
            }
            return Answer(seat: seat, draft: draft)
        }
        let shown = Shown(round: round, kind: .first, answers: answers, goals: goals, content: content)
        let floor = content.world
        let world = World(madeUp: true, name: row.map == "Other" ? "Other" : floor.name, size: floor.size,
                          walls: floor.walls, places: row.map == "empty" ? [] : floor.places)
        var facts = shown.reveal
        facts.clearOne = row.goals.map { $0 != "any" }
        #expect((facts.doneMeans(in: world, habitID: habit.id) ?? "") == row.line)
        if row.map == nil && !row.goals.contains("any") {
            let card = Card(line: LastLine(leftOpen: true), habit: habit, result: shown.result, shown: shown)
            let lines = CardSheet(card, world: world).caption
            #expect(lines.filter { $0.hasPrefix("Done means") } == (row.line.isEmpty ? [] : [row.line]))
            #expect(card.shareText.hasPrefix(([card.text] + lines).joined(separator: "\n")))
        }
    }
}
