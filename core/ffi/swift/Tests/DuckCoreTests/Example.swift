import DuckCore

// How to join, lock and open. Copy this. RoundTests plays whole rounds with these two classes, so it cannot go stale.
// Call everything on one thread. `send` is the app's own Bluetooth code. It may not call back in before it returns.

/// One player's phone.
final class Player {
    private let room: PhoneRoom
    private let send: (String) -> Void
    private let show: (PhoneState) -> Void

    /// `invite` is the text of the scanned code.
    init(invite: String, send: @escaping (String) -> Void, show: @escaping (PhoneState) -> Void) throws {
        room = try joinRoom(invite: invite)
        self.send = send
        self.show = show
    }

    // Join. Call it each time the line to the coach's device is up, also after a drop.
    func lineIsUp() throws { then(try room.connected()) }
    func lineSays(_ text: String) throws { then(try room.got(text: text)) }

    // The player compares `digits` on the screen with the ones read aloud, and taps "They match".
    func digitsMatch() throws { then(try room.sameDigits()) }

    // Lock. If `fault` says something, the arrow is not locked and the player draws again.
    func lock(_ draftJson: String) throws { then(try room.lock(draftJson: draftJson)) }
    func because(_ reasonJson: String) throws { then(try room.reason(reasonJson: reasonJson)) }

    // Open. There is nothing to call: the arrow leaves by itself once enough phones signed the same list.
    // Only when `missing` names seats, show them, and let the player tap.
    func everySecond() throws { then(try room.tick()) }
    func openAnyway() throws { then(try room.openAnyway()) }

    private func then(_ state: PhoneState) {
        state.send.forEach(send)
        show(state)
    }
}

/// The coach's device. A line is one connection, and each new one gets a new number.
final class CoachDesk {
    private let room: CoachRoom
    private let send: (Int64, String) -> Void
    private let show: (CoachState) -> Void
    /// One code for each seat, seat 1 first.
    let invites: [String]

    init(send: @escaping (Int64, String) -> Void, show: @escaping (CoachState) -> Void) throws {
        room = try newCoachRoom()
        invites = room.invites()
        self.send = send
        self.show = show
    }

    func lineSays(_ line: Int64, _ text: String) throws { then(try room.got(line: line, text: text)) }
    func lineIsGone(_ line: Int64) throws { then(try room.lost(line: line)) }
    func closeJoining() throws { then(try room.closeJoining()) }
    func startRound(_ roundJson: String, goals: String) throws { then(try room.startRound(roundJson: roundJson, goalsJson: goals)) }
    func closeRound() throws { then(try room.closeRound()) }
    func goOn() throws { then(try room.goOn()) }

    private func then(_ state: CoachState) {
        state.send.forEach { send($0.line, $0.text) }
        show(state)
    }
}
