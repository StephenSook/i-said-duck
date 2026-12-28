import Foundation

/// Only the website's made-up answers go through the result reader. There is no room to save.
public struct PlayExample: Sendable {
    public let before: RevealFacts
    public let after: RevealFacts

    public init(content: Content, data: Data) throws {
        struct Move: Decodable { let seat: Seat; let draft: Draft }
        struct Part: Decodable { let id, sceneId, wording: String; let answers: [Move] }
        struct Story: Decodable { let madeUp: Bool; let rounds: [Part] }
        let story = try JSONDecoder().decode(Story.self, from: data)
        guard story.madeUp else { throw ContentFault.notMadeUp("example.json") }
        guard story.rounds.count == 2 else { throw ContentFault.notComplete("example.json") }

        func read(_ part: Part, _ kind: Shown.Kind) throws -> RevealFacts {
            guard let record = content.scenes.first(where: { $0.scene.id == part.sceneId }),
                  part.answers.map(\.seat) == Seat.allCases else { throw ContentFault.notComplete("example.json") }
            let notes = Notes(habit: content.habit(record.habitId), spot: record.spot)
            let round = Round(id: part.id, scene: record.scene, notes: notes, wording: part.wording)
            let answers = part.answers.map { Answer(seat: $0.seat, draft: $0.draft) }
            return Shown(round: round, kind: kind, answers: answers, goals: [.oneClears], content: content).reveal
        }
        before = try read(story.rounds[0], .first)
        after = try read(story.rounds[1], .newWords)
    }
}

/// Milliseconds from the start, following exampleAt in IdleDemo.tsx.
public struct ExampleFrame: Sendable {
    private let time: Int
    public let second: Bool
    public var changing: Bool { second && time < 1500 }
    public var settled: Bool { time >= 5800 }
    public var done: Bool { second && settled }

    public init(_ milliseconds: Int) {
        second = milliseconds >= 8000
        time = second ? milliseconds - 8000 : milliseconds
    }

    public func share(_ seat: Seat) -> Double {
        min(1, max(0, Double(time - 1500 - (seat.rawValue - 1) * 800) / 800))
    }

    public var playback: TableModel.Playback? {
        settled ? nil : .init(shares: Dictionary(uniqueKeysWithValues: Seat.allCases.map { ($0, share($0)) }), status: .before)
    }
}
