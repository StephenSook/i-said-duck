import Foundation
import Testing
@testable import DuckKit

@Suite struct ChatTests {
    @Test func sharedEndings() throws {
        struct Sample: Decodable {
            struct Row: Decodable {
                let scene, words: String
                let solo: Bool
                let ending: [String]
            }
            let madeUp: Bool
            let cases: [Row]
        }
        let file = madeUpFolder.appending(path: "chat-cases.json")
        let sample = try JSONDecoder().decode(Sample.self, from: Data(contentsOf: file))
        try #require(sample.madeUp && sample.cases.count >= 3)
        let maps = try madeUp().examples
        for row in sample.cases {
            var room = try #require(maps.compactMap { Room(content: $0, sceneID: row.scene) }.first)
            try room.send(row.words)
            try room.lock(.staying(at: room.scene.start(of: .one)), seat: .one, round: room.roundID)
            try room.reveal()
            guard case .revealed(let shown, _) = room.view else { Issue.record("No reveal"); return }
            let habit = room.content.habit(room.content.scenes.first { $0.scene.id == row.scene }!.habitId)
            let card = Card(line: LastLine(leftOpen: true), habit: habit, result: shown.result, shown: shown)
            let sheet = row.solo ? CardSheet(card, world: room.content.world) : CardSheet(nearby: "Wait.", habit: habit, shown: shown)
            #expect(sheet.shareText.hasSuffix(([Sentences.madeUp] + row.ending).joined(separator: "\n")))
        }
    }
}
