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

    private func remaining(_ state: DeskState) -> [SceneRecord] {
        var available = content.scenes.filter { !state.played.contains($0.scene.id) }
        if let last = content.scenes.first(where: { $0.scene.id == state.round?.round.scene.id }),
           let index = available.firstIndex(where: { $0.scene.id == last.similarId }) {
            let partner = available.remove(at: index)
            available.insert(partner, at: 0)
        }
        return available
    }

    public func choices(_ state: DeskState) -> [Habit] {
        var offered = Set<String>()
        return remaining(state).compactMap { scene in
            guard offered.insert(scene.habitId).inserted else { return nil }
            return content.habits.first { $0.id == scene.habitId }
        }
    }

    public func scene(_ state: DeskState, habit: String?) -> SceneRecord? {
        remaining(state).first { habit == nil || $0.habitId == habit }
    }

    private func publicWords(_ round: Round, digits: String?, codes: [String]) -> String? {
        // A coach can paste a code into the sentence. Keep the signed words intact in the room.
        var words = round.wording
        var privateText = [round.id] + [digits].compactMap { $0 }
        for code in codes {
            guard let invite = try? SeatInvite.parse(NearbyWire.read(code)) else { return nil }
            privateText += [code, invite.seatCode, invite.roomKey, invite.room]
        }
        for value in privateText where !value.isEmpty {
            words = words.replacingOccurrences(of: value, with: "[removed]")
        }
        return words
    }

    func card(_ state: DeskState, codes: [String]) -> CardSheet? {
        guard let round = state.round?.round,
              let record = content.scenes.first(where: { $0.scene.id == round.scene.id }),
              let habit = content.habits.first(where: { $0.id == record.habitId }),
              let words = publicWords(round, digits: state.digits, codes: codes) else { return nil }
        return CardSheet(nearby: words, habit: habit, shown: words == round.wording ? read(state) : nil)
    }

    @MainActor public func bigScreen(_ desk: CoachDesk, visibleRound: String? = nil) -> BigScreen {
        let state = desk.state
        switch state.page {
        case .codes, .digits, .writing, .mismatch: return .ready
        // Answers can arrive before the coach's countdown ends.
        case .reveal where visibleRound == nil || visibleRound != state.round?.round.id:
            fallthrough
        case .waiting:
            let sentence = state.round.flatMap { BuiltInSentence($0.round.wording, content: content) }
            return .waiting(sentence, locked: Int(state.lockedCount), total: Int(state.phonesIn))
        case .reveal:
            guard let round = state.round?.round,
                  let words = publicWords(round, digits: state.digits, codes: desk.codes) else { return .ready }
            if let shown = read(state) { return .open(.init(shown, words: words, world: content.world)) }
            return .open(.init(state.answers, round: round, words: words, world: content.world))
        case .finished:
            return state.card.map(BigScreen.finishedCard) ?? .ready
        }
    }

    public func clock(_ shown: Shown) -> TableModel { TableModel(content: content, shown: shown) }

    @MainActor public func start(_ desk: CoachDesk, sentence: String, goals: [Goal], habit: String? = nil) throws {
        guard desk.state.page == .writing, let scene = scene(desk.state, habit: habit),
              var check = Room(content: content, sceneID: scene.scene.id) else { throw RoomFault.unreadable }
        guard desk.canStart() else { return }
        try check.send(sentence, goals: goals)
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

extension PlayerState {
    public func notice(visibleRound: String?) -> LockNotice? {
        guard seat != nil, page != .reopen, radio != .closed else { return nil }
        guard page == .reveal, let visibleRound, visibleRound == round?.round.id else { return .room }
        return radio == .retrying ? nil : .opened
    }
}
