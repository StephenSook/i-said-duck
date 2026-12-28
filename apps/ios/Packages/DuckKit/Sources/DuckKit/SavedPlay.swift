import Foundation

public enum SaveFile: String { case solo, soloDrawing, liveDrawing }

public protocol PlayStore: AnyObject {
    subscript(file: SaveFile) -> Data? { get set }
}

public final class PlayFiles: PlayStore {
    private let folder: URL
    public init(folder: URL) { self.folder = folder }

    public subscript(file: SaveFile) -> Data? {
        get { try? Data(contentsOf: folder.appending(path: file.rawValue)) }
        set {
            let url = folder.appending(path: file.rawValue)
            if let newValue {
                try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
                try? newValue.write(to: url, options: .atomic)
            } else {
                try? FileManager.default.removeItem(at: url)
            }
        }
    }
}

public struct DrawingID: Codable, Equatable {
    fileprivate let room: URL?
    fileprivate let round: String
    fileprivate let seat: Seat
    fileprivate let guessingAbout: Seat?
    fileprivate var file: SaveFile { room == nil ? .soloDrawing : .liveDrawing }

    public init(round: String, seat: Seat, invite: Invite? = nil, guessingAbout: Seat? = nil) {
        // Invite builds this URL from the origin and room ID only. Never store the invite link.
        room = invite?.socket
        self.round = round
        self.seat = seat
        self.guessingAbout = guessingAbout
    }
}

public struct SavedPlay {
    public enum Page: String, Codable { case arrows, table, compare, lastLine }

    private struct Solo: Codable {
        var version = 1
        let room: Room.Snapshot
        let page: Page
        let line: LastLine
    }

    private struct Drawing: Codable {
        var version = 1
        var savedAt = Date()
        let id: DrawingID
        let draft: Draft
    }

    private let store: any PlayStore
    public init(store: any PlayStore) {
        self.store = store
        // The room may have expired while the app was closed, even if nobody tries to rejoin.
        _ = readDrawing(.liveDrawing)
    }

    private func readDrawing(_ file: SaveFile) -> Drawing? {
        guard let data = store[file] else { return nil }
        guard let saved = try? JSONDecoder().decode(Drawing.self, from: data),
              saved.version == 1, saved.id.file == file,
              file != .liveDrawing || (0...86_400).contains(-saved.savedAt.timeIntervalSinceNow) else {
            store[file] = nil
            return nil
        }
        return saved
    }

    public func saveSolo(_ room: Room, page: Page, line: LastLine) {
        store[.solo] = try? JSONEncoder().encode(Solo(room: Room.Snapshot(room), page: page, line: line))
        keepOnly(room.drawingID)
    }

    public func solo(_ content: Content) -> (room: Room, page: Page, line: LastLine)? {
        guard let data = store[.solo], let saved = try? JSONDecoder().decode(Solo.self, from: data),
              saved.version == 1, let room = try? saved.room.restore(content) else {
            clearSolo()
            return nil
        }
        keepOnly(room.drawingID)
        if room.needsNewCard, let card = saved.room.card { return (room, .lastLine, card) }
        return (room, saved.page, saved.line)
    }

    public func clearSolo() {
        store[.solo] = nil
        store[.soloDrawing] = nil
    }

    private func keepOnly(_ id: DrawingID?) {
        if let drawing = readDrawing(.soloDrawing), drawing.id != id { store[.soloDrawing] = nil }
    }

    public func sync(_ player: LiveSeat, in invite: Invite) {
        // Sending is not a lock. Wait for a view, including the first one after a reconnect.
        if player.status == .finished || player.status == .stopped ||
            (player.status == .online && player.drawingID(in: invite) == nil) {
            leave(invite)
        }
    }

    public func leave(_ invite: Invite) {
        if readDrawing(.liveDrawing)?.id.room == invite.socket { store[.liveDrawing] = nil }
    }

    public func save(_ draft: Draft, for id: DrawingID) {
        store[id.file] = try? JSONEncoder().encode(Drawing(id: id, draft: draft))
    }

    public func drawing(_ id: DrawingID, scene: PublicScene, endsAt: Double, content: Content) -> Draft? {
        guard let saved = readDrawing(id.file) else { return nil }
        guard saved.id == id,
              valid(saved.draft, start: scene.start(of: id.guessingAbout ?? id.seat), endsAt: endsAt, content: content)
        else {
            store[id.file] = nil
            return nil
        }
        return saved.draft
    }

    // A short or late line is still being edited. Only reject values the controls cannot display.
    private func valid(_ draft: Draft, start: Point, endsAt: Double, content: Content) -> Bool {
        if let stamp = draft.stamp {
            guard Sentences.abilities.contains(stamp.ability), [0, 0.5, 0.8, Stamp.destination].contains(stamp.at) else { return false }
        }
        return draft.path.first == start && draft.path.count <= content.constants.maxPoints
            && draft.path.allSatisfy(content.world.contains)
            && Int(exactly: draft.leaveAt) != nil && draft.leaveAt >= 0 && draft.leaveAt <= endsAt
    }
}

extension Room {
    public var drawingID: DrawingID? {
        guard case .drawing(let drawing) = view, let seat = drawing.next else { return nil }
        return DrawingID(round: roundID, seat: seat)
    }
}

extension LiveSeat {
    public var statusText: String {
        if held { return "Reconnecting. Will send when back." }
        if waiting { return "Sending" }
        switch status {
        case .online: return "Connected"
        case .joining: return seat == nil ? "Joining" : "Reconnecting"
        case .retrying, .paused: return "Reconnecting"
        case .stopped: return "Disconnected"
        case .finished: return "Finished"
        }
    }

    public func drawingID(in invite: Invite) -> DrawingID? {
        guard let seat else { return nil }
        switch view {
        case .drawing(let current, nil, _):
            return DrawingID(round: current.round.id, seat: seat, invite: invite)
        case .guessing(let current, let about, nil):
            return DrawingID(round: current.round.id, seat: seat, invite: invite, guessingAbout: about)
        default: return nil
        }
    }
}
