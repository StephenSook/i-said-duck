import DuckKit
import Foundation

private typealias Fields = [String: Any]

private func json(_ value: Any) throws -> String {
    String(decoding: try JSONSerialization.data(withJSONObject: value), as: UTF8.self)
}

private func object(_ value: some Encodable) throws -> Any {
    try JSONSerialization.jsonObject(with: JSONEncoder().encode(value))
}

private extension Goal {
    var fields: [String: String] {
        let how = switch self {
        case .oneClears: "clear-with-ability"
        case .goAround: "go-around"
        case .ignore: "ignore"
        }
        return ["how": how, "who": self == .oneClears ? "one" : "any", "grade": "best"]
    }
}

/// Keep the complete local scene. The display types omit fields like floor and quality.
public struct NearbyExample {
    private let content: Content
    private let rounds: [String: Fields]

    public init(content: Content, scenes: Data) throws {
        self.content = content
        guard let records = try JSONSerialization.jsonObject(with: scenes) as? [Fields] else { throw RoomFault.unreadable }
        var rounds: [String: Fields] = [:]
        for record in content.scenes {
            let id = record.scene.id
            guard let scene = records.compactMap({ $0["scene"] as? Fields }).first(where: { $0["id"] as? String == id }),
                  let room = Room(content: content, sceneID: id), case .writing(let form) = room.view,
                  scene["madeUp"] as? Bool == true else { throw RoomFault.unreadable }
            let notes: Fields = ["text": form.notes.text, "early": try object(form.notes.early),
                                 "habitId": record.habitId, "spot": try object(record.spot), "spotLevel": record.spotLevel]
            rounds[id] = ["scene": scene, "notes": notes, "roundEndsAt": record.roundEndsAt]
        }
        self.rounds = rounds
    }

    public func scene(after previous: LiveRound?) -> SceneRecord {
        guard let previous, let first = content.scenes.first(where: { $0.scene.id == previous.round.scene.id }),
              let next = content.scenes.first(where: { $0.scene.id == first.similarId }) else { return content.scenes[0] }
        return next
    }

    @MainActor public func start(_ desk: CoachDesk, sentence: String, goals: [Goal]) throws {
        guard desk.state.page == .writing else { throw RoomFault.unreadable }
        guard desk.canStart() else { return }
        var check = Room(content: content)
        try check.send(sentence, goals: goals)
        let scene = scene(after: desk.state.round)
        guard case .drawing(let draw) = check.view, var round = rounds[scene.scene.id] else { throw RoomFault.unreadable }
        round["id"] = UUID().uuidString
        round["wording"] = draw.round.wording
        round["sealedAt"] = Date().ISO8601Format(.iso8601(timeZone: .gmt, includingFractionalSeconds: true))
        round["sealHash"] = String(repeating: "0", count: 64)
        desk.startRound(try json(round), goals: try json(goals.map(\.fields)))
    }

    // The coach compares the actual outbound round, after the core makes the seal.
    static func signedRound(_ packet: String) -> String? {
        struct Envelope: Decodable { let msg, signature: String }
        guard let envelope: Envelope = try? decode(packet), !envelope.signature.isEmpty,
              let message = try? JSONSerialization.jsonObject(with: Data(envelope.msg.utf8)) as? Fields,
              let round = message["round"] as? Fields else { return nil }
        return try? json(round)
    }

    public func read(_ state: DeskState) -> Shown? {
        guard state.page == .reveal else { return nil }
        return read(state.round, signed: state.signedRound, goals: state.goalsJSON, answers: state.answers)
    }

    public func read(_ state: PlayerState) -> Shown? {
        guard state.page == .reveal, case .opened(let goals) = state.goals else { return nil }
        return read(state.round, signed: state.roundJson, goals: goals, answers: state.answers)
    }

    private func read(_ live: LiveRound?, signed: String?, goals: String?, answers: [LiveAnswer]) -> Shown? {
        guard let round = live?.round, let fields = rounds[round.scene.id],
              allowsVerdict(stored: try? json(fields), signed: signed), !answers.isEmpty,
              let goals, let marks: [[String: String]] = try? decode(goals),
              var room = Room(content: content, sceneID: round.scene.id) else { return nil }
        let choices = marks.compactMap { mark in Goal.allCases.first { $0.fields == mark } }
        guard choices.count == marks.count else { return nil }
        do {
            try room.send(round.wording, goals: choices)
            for answer in answers {
                guard answer.roundId == round.id else { return nil }
                try room.lock(answer.draft, seat: answer.seat, round: room.roundID)
            }
            try room.reveal()
            if case .revealed(let shown, _) = room.view { return shown }
        } catch { return nil }
        return nil
    }
}
