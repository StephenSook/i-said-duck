import DuckKit
import Foundation

private typealias Fields = [String: Any]

private func json(_ value: Any) throws -> String {
    String(decoding: try JSONSerialization.data(withJSONObject: value), as: UTF8.self)
}

private func object(_ value: some Encodable) throws -> Any {
    try JSONSerialization.jsonObject(with: JSONEncoder().encode(value))
}

/// Keep the complete local scene. The display types omit fields like floor and quality.
public struct NearbyExample {
    private let content: Content
    private let rounds: [String: Fields]

    public init(content: Content, scenes: Data) throws {
        self.content = content
        let file = try JSONSerialization.jsonObject(with: scenes)
        guard let records = (file as? [Fields]) ?? ((file as? Fields)?["scenes"] as? [Fields]) else { throw RoomFault.unreadable }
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

    public func choices(_ state: DeskState) -> [SceneRecord] {
        content.choices(played: state.played, after: state.round?.round.scene.id)
    }

    private func privateValues(_ round: Round, digits: String?, codes: [String]) -> [String]? {
        // A coach can paste a code into the sentence. Keep the signed words intact in the room.
        var privateText = [round.id] + [digits].compactMap { $0 }
        for code in codes {
            guard let invite = try? SeatInvite.parse(NearbyWire.read(code)) else { return nil }
            privateText += [code, invite.seatCode, invite.roomKey, invite.room]
        }
        return privateText.filter { !$0.isEmpty }
    }

    func card(_ state: DeskState, codes: [String], plan: LastLine) throws -> (CardSheet, NearbyCard) {
        guard let round = state.round?.round,
              let record = content.scenes.first(where: { $0.scene.id == round.scene.id }),
              let habit = content.habits.first(where: { $0.id == record.habitId }),
              let values = privateValues(round, digits: state.digits, codes: codes) else { throw RoomFault.unreadable }
        let shown = read(state)
        let refused = Set(state.refused.compactMap { Seat(rawValue: Int($0.seat)) })
        let text: String
        let done: String?
        var personal: [String]
        if let shown {
            let decision = try shown.nearbyCard(plan)
            text = decision.text
            done = shown.doneMeans(for: decision.line)
            personal = decision.personalLines(in: content.world, refused: refused)
        } else {
            guard plan.leftOpen else { throw Refusal.leaveOpen }
            text = LastLine(leftOpen: true).text
            done = unscored(round, signed: state.signedRound, goals: state.goalsJSON, text: text)
            personal = Seat.allCases.map { seat in
                if refused.contains(seat) { return "Your arrow was refused." }
                return state.answers.contains { $0.seat == seat } ? "" : "No arrow from you in this one."
            }
        }
        // A late opening can change the reveal after the card has been signed.
        for (index, status) in zip(personal.indices, state.seats ?? []) where status == .lockedNotOpened {
            personal[index] = NearbyCard.late(personal[index])
        }
        let card = NearbyCard(text: text, personal: personal)
        for text in [card.text] + card.personal {
            let compact = text.filter { !$0.isWhitespace }
            if text.contains("isaidduck-nearby:") || values.contains(where: { compact.contains($0) }) {
                throw Refusal(field: "phase", why: "Keep the room code off the card.", fix: "Take it out of your sentence.")
            }
        }
        let safe = !values.contains { round.wording.contains($0) }
        return (CardSheet(nearby: card.text, habit: habit, shown: safe ? shown : nil, doneMeans: done), card)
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
            return .waiting(sentence)
        case .reveal:
            guard let round = state.round?.round,
                  let values = privateValues(round, digits: state.digits, codes: desk.codes) else { return .ready }
            let words = values.reduce(round.wording) { $0.replacingOccurrences(of: $1, with: "[removed]") }
            if let shown = read(state) { return .open(.init(shown, words: words, world: content.world)) }
            return .open(.init(state.answers, round: round, words: words, world: content.world, emptyTitle: state.emptyTitle))
        case .finished:
            return state.card.map(BigScreen.finishedCard) ?? .ready
        }
    }

    public func clock(_ shown: Shown) -> TableModel { TableModel(content: content, shown: shown) }

    @MainActor public func start(_ desk: CoachDesk, sentence: String, goals: [Goal], sceneID: String? = nil) throws {
        guard desk.state.page == .writing, let scene = choices(desk.state).first(where: { sceneID == nil || $0.scene.id == sceneID }),
              var check = Room(content: content, sceneID: scene.scene.id) else { throw RoomFault.unreadable }
        guard desk.canStart() else { return }
        try check.send(sentence, goals: goals)
        guard case .drawing(let draw) = check.view, var round = rounds[scene.scene.id] else { throw RoomFault.unreadable }
        let key = CardKey()
        round["id"] = key.id
        round["wording"] = draw.round.wording
        round["sealedAt"] = Date().ISO8601Format(.iso8601(timeZone: .gmt, includingFractionalSeconds: true))
        round["sealHash"] = String(repeating: "0", count: 64)
        desk.startRound(try json(round), goals: try json(goals.map(\.fields)), key: key)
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

    public func cardGoal(_ state: PlayerState) -> String? {
        guard state.page == .reveal, case .opened(let goals) = state.goals, let round = state.round?.round else { return nil }
        guard let card = state.card else { return nil }
        if let shown = read(state) { return shown.nearbyDoneMeans(card.text) }
        return unscored(round, signed: state.roundJson, goals: goals, text: card.text)
    }

    private func unscored(_ round: Round, signed: String?, goals: String?, text: String) -> String? {
        guard let choices = marks(round, signed: signed, goals: goals),
              let record = content.scenes.first(where: { $0.scene.id == round.scene.id }) else { return nil }
        return round.nearbyDoneMeans(text, in: content.world, goals: choices, habitID: record.habitId)
    }

    private func marks(_ round: Round, signed: String?, goals: String?) -> [Goal]? {
        guard let fields = rounds[round.scene.id], allowsVerdict(stored: try? json(fields), signed: signed),
              let goals, let marks: [[String: String]] = try? decode(goals) else { return nil }
        let choices = marks.compactMap { mark in Goal.allCases.first { $0.fields == mark } }
        return choices.count == marks.count ? choices : nil
    }

    private func read(_ live: LiveRound?, signed: String?, goals: String?, answers: [LiveAnswer]) -> Shown? {
        guard let round = live?.round, !answers.isEmpty, let choices = marks(round, signed: signed, goals: goals),
              var room = Room(content: content, sceneID: round.scene.id) else { return nil }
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

extension NearbyCard {
    static let lateArrow = "Your arrow did not reach the coach in time."

    // An older coach sends the unanswered line even when this phone locked.
    public func line(for seat: Seat, locked: Bool) -> String {
        let line = personal[seat.rawValue - 1]
        return locked ? Self.late(line) : line
    }

    // Only these words change. The job in the plan stays.
    static func late(_ line: String) -> String {
        line.replacingOccurrences(of: "No arrow from you in this one.", with: lateArrow)
    }
}

extension PlayerState {
    public func notice(visibleRound: String?) -> LockNotice? {
        guard card == nil, seat != nil, page != .reopen, radio != .closed else { return nil }
        guard page == .reveal, let visibleRound, visibleRound == round?.round.id else { return .room }
        return radio == .retrying ? nil : .opened
    }
}
