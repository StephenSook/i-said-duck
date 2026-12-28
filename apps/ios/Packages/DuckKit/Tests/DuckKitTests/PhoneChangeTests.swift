import Foundation
import Testing
@testable import DuckKit

private struct Changes: Decodable {
    struct Attempt: Decodable {
        let moves: [String]
        let goals: [String]?
        let close: String?
    }
    struct Change: Decodable {
        let before, after, line: String
        let control: String?
    }
    let madeUp: Bool
    let scene: String
    let moves: [String: Draft]
    let rounds: [String: Attempt]
    let changes: [Change]
}

@Test func phoneChanges() throws {
    let data = try Data(contentsOf: madeUpFolder.appending(path: "phone-change.json"))
    let sample = try JSONDecoder().decode(Changes.self, from: data)
    try #require(sample.madeUp && !sample.changes.isEmpty && sample.rounds.values.contains { $0.close != nil })
    let content = try madeUp()
    let record = content.record(sample.scene)
    let notes = Notes(habit: content.habit(record.habitId), spot: record.spot)
    var rounds: [String: RevealFacts] = [:]
    let choices: [String: Goal] = ["ignore": .ignore, "go-around": .goAround, "clear-with-ability": .oneClears]
    for (name, row) in sample.rounds {
        let round = Round(id: name, scene: record.scene, notes: notes, wording: "Check it.")
        let answers = try row.moves.enumerated().compactMap { index, move -> Answer? in
            if move == "empty" { return nil }
            return Answer(seat: Seat.allCases[index], draft: try #require(sample.moves[move]))
        }
        let goals = try (row.goals ?? ["clear-with-ability"]).map { key in try #require(choices[key]) }
        let shown = Shown(round: round, kind: .first, answers: answers, goals: goals, content: content)
        rounds[name] = shown.reveal
        #expect(shown.reveal.closeCall == row.close, "\(name)")
        if let close = row.close { #expect(shown.goalLine == close + " So we do not score it.") }
    }
    for row in sample.changes {
        let before = try #require(rounds[row.before])
        let after = try #require(rounds[row.after])
        let control = try row.control.map { try #require(rounds[$0]) }
        #expect(jobChange(before, after, control: control) == row.line)
    }
}
