import DuckCore
import DuckKit
import Foundation
import Observation

@Observable @MainActor public final class PlayerRoom {
    public let roundAlerts = RoundAlerts()
    public private(set) var state = PlayerState()
    public private(set) var savedID: String?
    private static let owners = NSMapTable<NSString, PlayerRoom>.strongToWeakObjects()
    private let folder: URL
    private let line: any NearbyLine
    private var room: PhoneRoom?
    private var damagedID: String?
    private var deadline: ContinuousClock.Instant?
    private var timeout: Task<Void, Never>?
    #if DEBUG
    var tools: DeviceTools?
    #endif
    private var store: RoomFile?
    private var requested: String?
    private var peer: UUID?
    private var service: UUID?
    private var clock: Task<Void, Never>?

    public init(line: any NearbyLine = BluetoothLine(), folder: URL? = nil) {
        self.line = line
        self.folder = folder ?? RoomFile.folder
    }

    public static func savedRooms(in folder: URL? = nil) throws -> [String] {
        try RoomFile.ids(in: folder ?? RoomFile.folder)
    }

    public static func savedSeat(_ id: String, in folder: URL? = nil) -> Seat? {
        try? SeatInvite.parse(RoomFile.read(id, in: folder ?? RoomFile.folder).invite).seat
    }

    public func join(_ code: String) {
        begin { try NearbyWire.read(code) }
    }

    public func comeBack(_ id: String, active: Bool = true) {
        begin(expected: id, active: active) { try RoomFile.read(id, in: folder).invite }
    }

    private func open(_ text: String, file: RoomFile, saved: String?) throws -> PhoneRoom {
        #if DEBUG
        if let tools {
            if let saved { return try PhoneRoom.comeBack(invite: text, state: saved, tools: tools, store: file) }
            return try PhoneRoom(invite: text, tools: tools, store: file)
        }
        #endif
        if let saved { return try DuckCore.comeBack(invite: text, state: saved, store: file) }
        return try joinRoom(invite: text, store: file)
    }

    private func forget(_ file: RoomFile) throws {
        guard Self.owners.object(forKey: file.id as NSString) == nil else { throw RoomFault.busy }
        #if DEBUG
        if let tools { return try forgetRoom(invite: file.invite, tools: tools, store: file) }
        #endif
        try forgetRoom(invite: file.invite, store: file)
    }

    private func begin(expected: String? = nil, active: Bool = true, invite: () throws -> String) {
        guard room == nil || state.needsReopen else { state.fault = RoomFault.busy.rawValue; return }
        damagedID = nil
        do {
            let text = try invite()
            let info = try SeatInvite.parse(text)
            let file = try RoomFile(folder: folder, invite: text)
            guard expected == nil || expected == file.id else { throw RoomFault.damaged }
            if let owner = Self.owners.object(forKey: file.id as NSString), owner !== self { throw RoomFault.busy }
            if state.needsReopen && savedID != file.id { throw RoomFault.busy }
            let freshScan = expected == nil && !state.needsReopen
            do {
                let saved = try RoomFile.read(file.id, in: folder)
                file.tool = saved.tool
                file.packet = saved.packet
                room = try open(text, file: file, saved: saved.state)
                file.readFlags(saved.state)
            } catch CocoaError.fileReadNoSuchFile where freshScan,
                    DuckError.CannotComeBack(why: .keyGone) where freshScan {
                try forget(file)
                file.tool = nil
                file.packet = nil
                room = try open(text, file: file, saved: nil)
            }
            store = file
            Self.owners.setObject(self, forKey: file.id as NSString)
            savedID = file.id
            state = PlayerState()
            state.seat = info.seat
            service = NearbyWire.service(info.room)
            // Restore the drawing and warnings even while the radio is off.
            apply { try $0.tick() }
            if let packet = file.packet, let round = state.round?.round.id {
                state.card = CardKey.read(packet, round: round)
            }
            if active && state.card == nil { setActive(true) }
        } catch {
            if room == nil, let expected, Self.owners.object(forKey: expected as NSString) == nil {
                switch error {
                case DuckError.BadInvite, DuckError.CannotComeBack, CodeFault.invalid,
                     RoomFault.damaged, CocoaError.fileReadNoSuchFile:
                    damagedID = expected
                default:
                    state.fault = "Unlock this phone and try opening the room again."
                    return
                }
            }
            state.fault = RoomFault.message(error)
        }
    }

    public func setActive(_ active: Bool) {
        guard room != nil, let service else { return }
        if active {
            guard state.card == nil else { return }
            guard state.radio == .paused || state.radio == .closed else { return }
            state.radio = .searching
            line.open(service: service, role: .player) { [weak self] in self?.event($0) }
        } else {
            disconnect()
            state.radio = .paused
        }
    }

    public func sameDigits() {
        apply { try $0.sameDigits() }
        if state.digits != nil && state.fault == nil {
            state.confirmed = true
            updateAlert()
            requestCard()
        }
    }

    private func requestCard() {
        guard let peer, deadline == nil, state.page == .reveal, state.card == nil,
              let round = state.round?.round.id, requested != round, let request = CardKey.request(round) else { return }
        requested = round
        line.send(request, to: peer)
    }

    public var toolChoice: ToolChoice? {
        guard let tool = store?.tool, tool.round == state.round?.round.id,
              ToolChoice.steps.contains(tool.choice.at ?? 1) else { return nil }
        return tool.choice
    }

    public func draw(_ draft: Draft, choice: ToolChoice? = nil) {
        if let id = state.round?.round.id {
            store?.tool = choice.map { SavedTool(round: id, choice: $0) }
        }
        apply { try $0.draw(draftJson: encode(draft)) }
    }

    public func askReason(_ draft: Draft, choice: ToolChoice? = nil) {
        guard state.page == .draw else { return }
        if state.drawing != draft || choice != toolChoice { draw(draft, choice: choice) }
        if state.page == .draw, state.drawing == draft { state.askingReason = true }
    }

    public func backToArrow() { state.askingReason = false }

    public func confirm(_ reason: Reason?) {
        guard state.page == .reason, let draft = state.drawing else { return }
        state.askingReason = false
        lock(draft, reason: reason)
    }

    func lock(_ draft: Draft, reason: Reason? = nil) {
        apply(reason: reason) { try $0.lock(draftJson: encode(draft)) }
    }
    public func openAnyway() { apply { try $0.openAnyway() } }

    public func back() {
        disconnect()
        service = nil
        roundAlerts.update(nil)
        if let savedID { Self.owners.removeObject(forKey: savedID as NSString) }
        room = nil
        store = nil
        savedID = nil
        state = PlayerState()
    }

    public func leave() {
        guard room != nil || damagedID != nil else { return }
        disconnect()
        service = nil
        do {
            if let damagedID {
                guard Self.owners.object(forKey: damagedID as NSString) == nil else { throw RoomFault.busy }
                if let file = try RoomFile.forRemoval(damagedID, in: folder) {
                    do { try file.keepingFileOnFailure { try forget(file) } }
                    catch DuckError.BadInvite { try file.clear() }
                } else {
                    try RoomFile.remove(damagedID, in: folder)
                }
                self.damagedID = nil
            }
            if let store, let room { try store.keepingFileOnFailure { try room.end() } }
            if let savedID { Self.owners.removeObject(forKey: savedID as NSString) }
            room = nil
            store = nil
            savedID = nil
            state = PlayerState()
        } catch {
            state.fault = "Unlock this phone and try leaving again."
        }
    }

    private func disconnect() {
        cancelTimeout()
        clock?.cancel()
        clock = nil
        peer = nil
        line.close()
        state.radio = .closed
    }

    private func event(_ event: LineEvent) {
        switch event {
        case .status(let status): state.radio = status
        case .up(let id):
            guard id != peer else { return }
            cancelTimeout()
            requested = nil
            peer = id
            let limit = ContinuousClock.now + .seconds(6)
            deadline = limit
            timeout = Task { [weak self] in
                do { try await Task.sleep(until: limit, clock: .continuous) } catch { return }
                if !Task.isCancelled, self?.peer == id { self?.checkCoach(at: .now) }
            }
            state.radio = .ready
            apply { try $0.connected() }
        case let .got(id, text):
            guard id == peer else { return }
            checkCoach(at: .now)
            guard id == peer else { return }
            if text.hasPrefix(CardKey.prefix) {
                if state.page == .reveal, state.card == nil, let round = state.round?.round.id, round == requested {
                    guard let card = CardKey.read(text, round: round) else { return }
                    state.card = card
                    do { try store?.keepCard(text) }
                    catch { state.fault = "Could not save your last line." }
                }
                return
            }
            apply { room in
                let step = try room.got(text: text)
                // Joined makes the core answer with Key, even on a reconnect
                // where the saved count and digits are already on screen.
                if deadline != nil || state.canLookAgain, step.phonesIn != state.phonesIn || step.warnings != state.warnings ||
                    step.send.contains(where: { Self.keySeat($0) != nil }) {
                    cancelTimeout()
                }
                return step
            }
        case .gone(let id):
            guard id == peer else { return }
            cancelTimeout()
            peer = nil
            state.radio = .retrying
            updateClock()
        }
    }

    /// The seat in a phone's key reply. Any other message gives nil.
    static func keySeat(_ text: String) -> Int? {
        struct Packet: Decodable { let msg: String }
        struct Reply: Decodable { let type: String; let seat: Int }
        guard let packet: Packet = try? decode(text), let reply: Reply = try? decode(packet.msg), reply.type == "key" else { return nil }
        return reply.seat
    }

    func checkCoach(at now: ContinuousClock.Instant) {
        guard let deadline, now >= deadline, let peer else { return }
        cancelTimeout()
        // The coach first signs the list when joining closes.
        if state.phonesIn == nil {
            state.canLookAgain = true
        } else {
            line.skipDevice(on: peer, for: .seconds(60))
        }
    }

    public func lookAgain() {
        guard state.canLookAgain, let peer else { return }
        state.canLookAgain = false
        line.skipDevice(on: peer, for: .seconds(10))
    }

    private func cancelTimeout() {
        state.canLookAgain = false
        timeout?.cancel()
        timeout = nil
        deadline = nil
    }

    private func encode(_ value: some Encodable) throws -> String {
        String(decoding: try JSONEncoder().encode(value), as: UTF8.self)
    }

    private func updateAlert() {
        roundAlerts.update(service != nil && state.page == .draw ? state.round?.round.id : nil)
    }

    private func apply(reason: Reason? = nil, quiet: Bool = false, _ action: (PhoneRoom) throws -> PhoneState) {
        guard let room, let store, service != nil else { return }
        defer { updateAlert() }
        do {
            var step = try action(room)
            var messages = step.send
            // Save the reason before the last lock can close the round.
            if let reason, step.locked, step.fault == nil {
                step = try room.reason(reasonJson: encode(reason.forNearby))
                messages += step.send
            }
            let flags = store.roundFlags
            // Drawing the page again closes an open menu and clears the last message, so only news does that.
            if !quiet || step != state.step || flags != (state.closed, state.shown) {
                (state.closed, state.shown) = flags
                try state.show(step)
            }
            if let peer {
                for text in messages { line.send(text, to: peer) }
            }
            requestCard()
            updateClock()
        } catch is EncodingError {
            state.fault = "Draw the path again."
        } catch DuckError.Unreadable {
            state.fault = RoomFault.unreadable.rawValue
        } catch {
            disconnect()
            service = nil
            state.fault = RoomFault.message(error)
            // Keep the stopped object so leave can still erase its key.
            if case DuckError.NotSaved = error { state.needsReopen = true }
        }
    }

    private func updateClock() {
        guard peer != nil, state.round != nil, state.seats == nil else {
            clock?.cancel()
            clock = nil
            return
        }
        guard clock == nil else { return }
        clock = Task { [weak self] in
            while !Task.isCancelled {
                do { try await Task.sleep(for: .seconds(1)) } catch { return }
                guard let self, !Task.isCancelled else { return }
                self.apply(quiet: true) { try $0.tick() }
            }
        }
    }
}
