import DuckCore
import DuckKit
import Foundation
import Observation

@Observable @MainActor public final class PlayerRoom {
    public private(set) var state = PlayerState()
    public private(set) var savedID: String?
    private static let owners = NSMapTable<NSString, PlayerRoom>.strongToWeakObjects()
    private let folder: URL
    private let line: any NearbyLine
    private var room: PhoneRoom?
    private var needsReopen = false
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

    public func join(_ code: String) {
        begin { try NearbyWire.read(code) }
    }

    public func comeBack(_ id: String) {
        begin(expected: id) { try RoomFile.read(id, in: folder).invite }
    }

    private func begin(expected: String? = nil, invite: () throws -> String) {
        guard room == nil || needsReopen else { state.fault = RoomFault.busy.rawValue; return }
        do {
            let text = try invite()
            let info = try SeatInvite.parse(text)
            let file = try RoomFile(folder: folder, invite: text)
            guard expected == nil || expected == file.id else { throw RoomFault.damaged }
            if let owner = Self.owners.object(forKey: file.id as NSString), owner !== self { throw RoomFault.busy }
            if needsReopen && savedID != file.id { throw RoomFault.busy }
            do {
                let saved = try RoomFile.read(file.id, in: folder)
                room = try DuckCore.comeBack(invite: text, state: saved.state, store: file)
            } catch CocoaError.fileReadNoSuchFile where expected == nil && !needsReopen {
                room = try joinRoom(invite: text, store: file)
            }
            needsReopen = false
            Self.owners.setObject(self, forKey: file.id as NSString)
            savedID = file.id
            state = PlayerState()
            state.seat = info.seat
            service = NearbyWire.service(info.room)
            // Restore the drawing and warnings even while the radio is off.
            apply { try $0.tick() }
            setActive(true)
        } catch {
            state.fault = RoomFault.message(error)
        }
    }

    public func setActive(_ active: Bool) {
        guard room != nil, let service else { return }
        if active {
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
        if state.digits != nil && state.fault == nil { state.confirmed = true }
    }

    public func draw(_ draft: Draft) { apply { try $0.draw(draftJson: encode(draft)) } }
    public func lock(_ draft: Draft) { apply { try $0.lock(draftJson: encode(draft)) } }
    public func reason(_ why: Reason) { apply { try $0.reason(reasonJson: encode(why)) } }
    public func openAnyway() { apply { try $0.openAnyway() } }

    public func leave() {
        disconnect()
        service = nil
        needsReopen = false
        do {
            try room?.end()
            if let savedID { Self.owners.removeObject(forKey: savedID as NSString) }
            room = nil
            savedID = nil
            state = PlayerState()
        } catch {
            state.fault = "Unlock this phone and try leaving again."
        }
    }

    private func disconnect() {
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
            peer = id
            state.radio = .ready
            apply { try $0.connected() }
        case let .got(id, text):
            guard id == peer else { return }
            apply { try $0.got(text: text) }
        case .gone(let id):
            guard id == peer else { return }
            peer = nil
            state.radio = .retrying
            updateClock()
        }
    }

    private func encode(_ value: some Encodable) throws -> String {
        String(decoding: try JSONEncoder().encode(value), as: UTF8.self)
    }

    private func apply(_ action: (PhoneRoom) throws -> PhoneState) {
        guard let room, service != nil else { return }
        do {
            let step = try action(room)
            try state.show(step)
            if let peer {
                for text in step.send { line.send(text, to: peer) }
            }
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
            if case DuckError.NotSaved = error { needsReopen = true }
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
                self.apply { try $0.tick() }
            }
        }
    }
}
