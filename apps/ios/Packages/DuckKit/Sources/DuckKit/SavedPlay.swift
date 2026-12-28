import Foundation
import Observation

public enum SaveFile: String { case solo, soloDrawing, liveDrawing }

public protocol PlayStore: AnyObject {
    func read(_ file: SaveFile) throws -> Data?
    func write(_ data: Data?, to file: SaveFile) throws
}

public final class PlayFiles: PlayStore {
    private let folder: URL
    public init(folder: URL) { self.folder = folder }

    public func read(_ file: SaveFile) throws -> Data? {
        do { return try Data(contentsOf: folder.appending(path: file.rawValue)) }
        catch CocoaError.fileReadNoSuchFile { return nil }
    }

    public func write(_ data: Data?, to file: SaveFile) throws {
        let url = folder.appending(path: file.rawValue)
        if let data {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            try data.write(to: url, options: .atomic)
        } else {
            do { try FileManager.default.removeItem(at: url) }
            catch CocoaError.fileNoSuchFile { return }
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

@Observable public final class SavedPlay {
    public enum Page: String, Codable { case arrows, table, compare, lastLine }

    private struct Solo: Codable {
        var version = 1
        let room: Room.Snapshot
        let page: Page
        let line: LastLine
        let sentence: String?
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

    private static let roundLost = "Could not read your saved round."
    private static let drawingLost = "Could not restore your drawing."
    private static let saveFailed = "Could not save your changes."
    private var notices: [String] = []
    private var failed: Set<SaveFile> = []
    private var unreadable: Set<SaveFile> = []
    // The old bytes stay on disk until OK, even if the person starts another round.
    private var damaged: [SaveFile: String] = [:]
    private var replacements: [SaveFile: Data] = [:]
    public var notice: String? { notices.first }

    public func tell(_ line: String) {
        if !notices.contains(line) { notices.append(line) }
    }

    public func dismiss() {
        guard let notice else { return }
        notices.removeFirst()
        for (file, reason) in damaged where reason == notice {
            damaged[file] = nil
            write(replacements.removeValue(forKey: file), to: file)
        }
    }

    private func discard(_ file: SaveFile, after line: String) {
        damaged[file] = line
        tell(line)
    }

    private func read(_ file: SaveFile) -> Data? {
        if damaged[file] != nil { return replacements[file] }
        do {
            let bytes = try store.read(file)
            unreadable.remove(file)
            return bytes
        } catch {
            if unreadable.insert(file).inserted { tell(file == .solo ? Self.roundLost : Self.drawingLost) }
            return nil
        }
    }

    private func write(_ data: @autoclosure () throws -> Data?, to file: SaveFile) {
        do {
            let bytes = try data()
            if damaged[file] != nil { replacements[file] = bytes }
            else { try store.write(bytes, to: file) }
            failed.remove(file)
        } catch {
            if failed.insert(file).inserted { tell(Self.saveFailed) }
        }
    }

    private func readDrawing(_ file: SaveFile) -> Drawing? {
        guard let data = read(file) else { return nil }
        guard let saved = try? JSONDecoder().decode(Drawing.self, from: data),
              saved.version == 1, saved.id.file == file,
              file != .liveDrawing || (0...86_400).contains(-saved.savedAt.timeIntervalSinceNow) else {
            discard(file, after: Self.drawingLost)
            return nil
        }
        return saved
    }

    public func saveSolo(_ room: Room, page: Page, line: LastLine, sentence: String? = nil) {
        let save = Solo(room: Room.Snapshot(room), page: page, line: line, sentence: sentence)
        write(try JSONEncoder().encode(save), to: .solo)
        if !failed.contains(.solo) { keepOnly(room.drawingID) }
    }

    public func solo(_ content: Content) -> (room: Room, page: Page, line: LastLine, sentence: String?)? {
        guard let data = read(.solo) else {
            if !unreadable.contains(.solo), read(.soloDrawing) != nil { discard(.soloDrawing, after: Self.drawingLost) }
            return nil
        }
        guard let saved = try? JSONDecoder().decode(Solo.self, from: data),
              saved.version == 1, let room = try? saved.room.restore(content) else {
            discard(.solo, after: Self.roundLost)
            discard(.soloDrawing, after: Self.roundLost)
            return nil
        }
        if let drawing = readDrawing(.soloDrawing), drawing.id != room.drawingID {
            discard(.soloDrawing, after: Self.drawingLost)
        }
        if room.needsNewCard, let card = saved.room.card { return (room, .lastLine, card, nil) }
        return (room, saved.page, saved.line, saved.sentence)
    }

    public func clearSolo() {
        write(nil, to: .solo)
        write(nil, to: .soloDrawing)
    }

    private func keepOnly(_ id: DrawingID?) {
        if let drawing = readDrawing(.soloDrawing), drawing.id != id { write(nil, to: .soloDrawing) }
    }

    public func sync(_ player: LiveSeat, in invite: Invite) {
        // Sending is not a lock. Wait for a view, including the first one after a reconnect.
        guard !player.canRejoin else { return }
        if player.status == .finished || player.status == .stopped { leave(invite); return }
        guard player.status == .online, player.drawingID(in: invite) == nil,
              let id = readDrawing(.liveDrawing)?.id, id.room == invite.socket else { return }
        switch player.view {
        case .drawing(_, let mine?, _) where mine.roundId == id.round && mine.seat == id.seat:
            write(nil, to: .liveDrawing)
        case .guessing(let round, let about, .some) where round.round.id == id.round && about == id.guessingAbout:
            write(nil, to: .liveDrawing)
        default:
            discard(.liveDrawing, after: Self.drawingLost)
        }
    }

    public func leave(_ invite: Invite) {
        if readDrawing(.liveDrawing)?.id.room == invite.socket { write(nil, to: .liveDrawing) }
    }

    public func save(_ draft: Draft, for id: DrawingID) {
        write(try JSONEncoder().encode(Drawing(id: id, draft: draft)), to: id.file)
    }

    public func drawing(_ id: DrawingID, scene: PublicScene, endsAt: Double, content: Content) -> Draft? {
        guard let saved = readDrawing(id.file) else { return nil }
        guard saved.id == id,
              valid(saved.draft, start: scene.start(of: id.guessingAbout ?? id.seat), endsAt: endsAt, content: content)
        else {
            discard(id.file, after: Self.drawingLost)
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
