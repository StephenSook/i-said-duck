import DuckCore
import DuckKit
import Foundation
import Observation

@Observable @MainActor public final class CoachDesk {
    public private(set) var state = DeskState()
    public let codes: [String]
    public private(set) var taken: Set<Int> = []
    private let seatCodes: [String]
    private var room: CoachRoom?
    private let line: any NearbyLine
    private let service: UUID
    private var nextNumber: Int64 = 0
    private var numbers: [UUID: Int64] = [:]
    private var cardKey: CardKey?
    private var cardLines: Set<UUID> = []
    private var given: [Int: (line: UUID, at: ContinuousClock.Instant)] = [:]
    var settling = Duration.seconds(3)
    private var packet: String?
    private var readyLines: [UUID: Int] = [:]

    public init(line: any NearbyLine = BluetoothLine()) throws {
        self.line = line
        guard let room = try? newCoachRoom() else { throw RoomFault.tools }
        let invites = room.invites()
        guard let seats = try? invites.map(SeatInvite.parse), let first = seats.first else { throw RoomFault.tools }
        self.room = room
        codes = invites.map(NearbyWire.code)
        seatCodes = seats.map(\.seatCode)
        service = NearbyWire.service(first.room)
        setActive(true)
    }

    public func setActive(_ active: Bool) {
        guard room != nil else { return }
        if active {
            guard state.radio == .paused || state.radio == .closed else { return }
            state.radio = .searching
            line.open(service: service, role: .coach) { [weak self] in self?.event($0) }
        } else {
            line.close()
            for id in Array(numbers.keys) { event(.gone(id)) }
            state.radio = .paused
        }
    }

    // No phone says that its copy arrived. One that stays three seconds after the send has it, and may then hang up for good.
    // One phone can have two lines for a while, so count seats and not lines.
    public var shouldConfirmClose: Bool {
        state.page == .finished && given.values.count { $0.at.duration(to: .now) >= settling } < state.phonesIn
    }

    public func end() {
        line.close()
        numbers.removeAll()
        readyLines.removeAll()
        cardLines.removeAll()
        given.removeAll()
        packet = nil
        cardKey = nil
        room = nil
        state = DeskState()
    }

    public func closeJoining() {
        guard room != nil else { return }
        apply { try $0.closeJoining() }
        if state.fault == nil {
            state.page = .digits
            state.waitingSince = .now
        }
    }

    public func match() {
        if state.page == .digits, state.digits != nil { state.page = .writing }
    }

    public func mismatch() {
        end()
        state.page = .mismatch
    }

    public func cancelRewrite() {
        if state.page == .writing && state.round != nil { state.page = .reveal }
    }

    public func changeWords(_ example: NearbyExample) {
        if state.page == .reveal, !example.choices(state).isEmpty { state.page = .writing }
    }

    public func finish(_ example: NearbyExample, plan: LastLine) throws {
        guard state.page == .reveal, let cardKey, cardKey.id == state.round?.round.id else { throw RoomFault.unreadable }
        let (sheet, decision) = try example.card(state, codes: codes, plan: plan)
        let message = try cardKey.sign(decision)
        packet = message
        state.card = sheet
        state.page = .finished
        for id in cardLines { give(message, to: id) }
    }

    private func give(_ message: String, to id: UUID) {
        line.send(message, to: id)
        if let seat = readyLines[id] { given[seat] = (id, .now) }
    }

    public func startRound(_ json: String, goals: String) {
        startRound(json, goals: goals, key: nil)
    }

    func startRound(_ json: String, goals: String, key: CardKey?) {
        guard room != nil, state.page != .finished else { return }
        guard canStart() else { return }
        guard let round: LiveRound = try? decode(json) else { state.fault = RoomFault.unreadable.rawValue; return }
        apply { room in
            let result = try room.startRound(roundJson: json, goalsJson: goals)
            if result.fault == nil {
                cardLines.removeAll()
                cardKey = key
                state.round = round
                state.played.insert(round.round.scene.id)
                state.goalsJSON = goals
                state.signedRound = result.send.first.flatMap { NearbyExample.signedRound($0.text) }
                state.closedAt = nil
                state.page = .waiting
            }
            return result
        }
    }

    // A new subscription cannot receive the round until the phone sends its key.
    func canStart() -> Bool {
        if !readyLines.isEmpty { return true }
        state.fault = "No phone is connected. Wait for one to come back."
        return false
    }

    public func closeRound() {
        guard state.page == .waiting, state.closedAt == nil else { return }
        apply { try $0.closeRound() }
        if state.fault == nil { state.closedAt = .now }
    }
    public func goOn() { apply { try $0.goOn() } }

    private func event(_ event: LineEvent) {
        switch event {
        case .status(let status): state.radio = status
        case .up(let id):
            guard numbers[id] == nil else { return }
            nextNumber += 1
            numbers[id] = nextNumber
        case let .got(id, text):
            guard let number = numbers[id] else { return }
            if text.hasPrefix(CardKey.prefix) {
                if readyLines[id] != nil, let cardKey, text == CardKey.request(cardKey.id),
                   cardLines.insert(id).inserted, let packet { give(packet, to: id) }
                return
            }
            apply { room in
                let step = try room.got(line: number, text: text)
                // A seat stays reserved if its phone drops. Only count joins the room accepted.
                if state.joining, step.fault == nil, step.phonesIn > state.phonesIn {
                    struct Packet: Decodable { let msg: String }
                    struct Join: Decodable { let seatCode: String }
                    if let packet: Packet = try? decode(text), let join: Join = try? decode(packet.msg),
                       let index = seatCodes.firstIndex(of: join.seatCode) {
                        taken.insert(index + 1)
                    }
                }
                if step.fault == nil, let seat = PlayerRoom.keySeat(text) { readyLines[id] = seat }
                return step
            }
        case .gone(let id):
            given = given.filter { $1.line != id || $1.at.duration(to: .now) >= settling }
            cardLines.remove(id)
            readyLines[id] = nil
            guard let number = numbers.removeValue(forKey: id) else { return }
            apply { try $0.lost(line: number) }
        }
    }

    private func apply(_ action: (CoachRoom) throws -> CoachState) {
        guard let room else { return }
        do {
            let step = try action(room)
            try state.show(step)
            for message in step.send {
                if let id = numbers.first(where: { $0.value == message.line })?.key {
                    line.send(message.text, to: id)
                }
            }
        } catch DuckError.Unreadable {
            state.fault = RoomFault.unreadable.rawValue
        } catch {
            end()
            state.fault = RoomFault.tools.rawValue
        }
    }
}
