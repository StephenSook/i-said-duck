import Foundation
import Testing
@testable import DuckKit

@Test func sharedDoneMeans() throws {
    struct Cases: Decodable {
        struct Row: Decodable {
            let scene, line: String
            let goals, moves: [String]
            let map, card: String?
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
        let seat = LastLine(who: "Seat 1", withWhat: "a drone", when: "now", skipIf: "they move it")
        let plan: LastLine = switch row.card {
        case nil: LastLine()
        case "open": LastLine(who: seat.who, leftOpen: true)
        case "seat": seat
        case "pick": seat.cardJob(.ignore, pick: true)
        case "ignore": seat.cardJob(.ignore, pick: false)
        case "go-around": seat.cardJob(.goAround, pick: false)
        default: throw CocoaError(.coderInvalidValue)
        }
        #expect((facts.doneMeans(in: world, habitID: habit.id, plan: plan) ?? "") == row.line)
        if row.map == nil && !row.goals.contains("any") {
            let card = Card(line: plan, habit: habit, result: shown.result, shown: shown, reason: shown.reason)
            let lines = CardSheet(card, world: world).caption
            #expect(lines.filter { $0.hasPrefix("Done means") } == (row.line.isEmpty ? [] : [row.line]))
            #expect(card.shareText.hasPrefix(([card.text] + card.caption).joined(separator: "\n")))
            if row.card != nil {
                let nearby = CardSheet(nearby: card.text, habit: habit, shown: shown)
                let keep = plan.leftOpen || goals.count == 1
                #expect(nearby.caption == (keep && !row.line.isEmpty ? [row.line] : []), "\(card.text)")
                #expect(shown.nearbyDoneMeans("Wait here.") == nil)
                let unscored = round.nearbyDoneMeans(plan.text, in: world, goals: goals, habitID: habit.id)
                #expect((unscored ?? "") == (keep ? row.line : ""))
            }
        }
    }
}
