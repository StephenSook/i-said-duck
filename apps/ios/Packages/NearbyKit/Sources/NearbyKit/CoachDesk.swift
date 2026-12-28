import DuckCore
import DuckKit
import Foundation
import Observation

@Observable @MainActor public final class CoachDesk {
    public private(set) var state = DeskState()
    public let codes: [String]
    private var room: CoachRoom?
    private let line: any NearbyLine
    private let service: UUID
    private var nextNumber: Int64 = 0
    private var numbers: [UUID: Int64] = [:]

    public init(line: any NearbyLine = BluetoothLine()) throws {
        self.line = line
        guard let room = try? newCoachRoom(), let first = room.invites().first,
              let invite = try? SeatInvite.parse(first) else { throw RoomFault.tools }
        self.room = room
        codes = room.invites().map(NearbyWire.code)
        service = NearbyWire.service(invite.room)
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

    public func end() {
        line.close()
        numbers.removeAll()
        room = nil
        state = DeskState()
    }

    public func closeJoining() {
        guard room != nil else { return }
        apply { try $0.closeJoining() }
        if state.fault == nil { state.joining = false }
    }

    /// Give each round a new ID, including the next round after a reveal.
    public func startRound(_ json: String, goals: String) {
        guard room != nil else { return }
        guard let round: LiveRound = try? decode(json) else { state.fault = RoomFault.unreadable.rawValue; return }
        apply { try $0.startRound(roundJson: json, goalsJson: goals) }
        if state.fault == nil { state.round = round }
    }

    public func closeRound() { apply { try $0.closeRound() } }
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
            apply { try $0.got(line: number, text: text) }
        case .gone(let id):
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
