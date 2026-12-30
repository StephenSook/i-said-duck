import CryptoKit
import DuckCore
import DuckKit
import Foundation
import Synchronization

struct SavedTool: Codable, Sendable {
    let round: String
    let choice: ToolChoice
}

struct SavedRoom: Codable {
    let invite, state: String
    var tool: SavedTool?
    var packet: String?
}

final class RoomFile: RoomStore {
    static var folder: URL { URL.applicationSupportDirectory.appending(path: "NearbyRooms") }
    let id, invite: String
    private let file, next: URL
    private let card = Mutex<String?>(nil)
    var packet: String? {
        get { card.withLock { $0 } }
        set { card.withLock { $0 = newValue } }
    }
    func keepCard(_ text: String) throws {
        let saved = try Self.read(id, in: file.deletingLastPathComponent())
        guard saved.invite == invite else { throw RoomFault.damaged }
        packet = text
        try save(state: saved.state)
    }

    private let setting = Mutex<SavedTool?>(nil)
    var tool: SavedTool? {
        get { setting.withLock { $0 } }
        set { setting.withLock { $0 = newValue } }
    }

    // PhoneState exposes seats when this phone opens, before the coach sends
    // even an empty list. The core saves the arrival flag in its round.
    private let flags = Mutex((closed: false, shown: false))
    var roundFlags: (closed: Bool, shown: Bool) { flags.withLock { $0 } }

    /// If a newer core saves this in another way, the page shows what came. It must not wait forever.
    func readFlags(_ saved: String) {
        struct Envelope: Decodable { let state: String }
        struct Snapshot: Decodable { let now: Progress? }
        struct Progress: Decodable {
            struct List: Decodable {}
            let shown: Bool
            let signed: [List]
            let waiting: [String?]?
        }
        let envelope: Envelope? = try? decode(saved)
        let snapshot: Snapshot? = envelope.flatMap { try? decode($0.state) }
        let round = snapshot?.now
        flags.withLock { $0 = (round?.waiting != nil || round?.signed.isEmpty == false, snapshot == nil || round?.shown == true) }
    }

    init(folder: URL, invite: String) throws {
        let info = try SeatInvite.parse(invite)
        // The core names keys by room and seat, even if a scan changes other fields.
        let identity = try JSONEncoder().encode([info.room, String(info.seat.rawValue)])
        id = SHA256.hash(data: identity).map { String(format: "%02x", $0) }.joined()
        self.invite = invite
        var folder = folder
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try folder.setResourceValues(values)
        file = folder.appending(path: id + ".json")
        next = folder.appending(path: id + ".new")
    }

    static func ids(in folder: URL) throws -> [String] {
        do {
            return try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)
                .filter { $0.pathExtension == "json" }
                .map { $0.deletingPathExtension().lastPathComponent }.sorted()
        } catch CocoaError.fileReadNoSuchFile { return [] }
    }

    private static func data(_ id: String, in folder: URL) throws -> Data {
        guard id.utf8.count == 64, id.allSatisfy(\.isHexDigit) else { throw RoomFault.damaged }
        return try Data(contentsOf: folder.appending(path: id + ".json"))
    }

    static func read(_ id: String, in folder: URL) throws -> SavedRoom {
        let data = try data(id, in: folder)
        guard let saved = try? JSONDecoder().decode(SavedRoom.self, from: data) else { throw RoomFault.damaged }
        return saved
    }

    // The invite can survive a broken state. Never erase another seat's key.
    static func forRemoval(_ id: String, in folder: URL) throws -> RoomFile? {
        struct Header: Decodable { let invite: String }
        let bytes: Data
        do { bytes = try data(id, in: folder) }
        catch CocoaError.fileReadNoSuchFile { return nil }
        guard let header = try? JSONDecoder().decode(Header.self, from: bytes) else { return nil }
        do {
            let file = try RoomFile(folder: folder, invite: header.invite)
            return file.id == id ? file : nil
        } catch CodeFault.invalid { return nil }
    }

    func save(state: String) throws {
        do {
            let bytes = try JSONEncoder().encode(SavedRoom(invite: invite, state: state, tool: tool, packet: packet))
            #if os(iOS)
            try bytes.write(to: next, options: .completeFileProtectionUntilFirstUserAuthentication)
            #else
            try bytes.write(to: next)
            #endif
            try Self.sync(next)
            guard rename(next.path, file.path) == 0 else { throw CocoaError(.fileWriteUnknown) }
            try Self.sync(file.deletingLastPathComponent())
            readFlags(state)
        } catch {
            throw ToolError.Failed(why: "Could not save the room.")
        }
    }

    func clear() throws {
        try Self.remove(id, in: file.deletingLastPathComponent())
    }

    // The core clears the file first. Put it back if forgetting the key fails.
    func keepingFileOnFailure(_ action: () throws -> Void) throws {
        let original = try Data(contentsOf: file)
        do { try action() }
        catch {
            if !FileManager.default.fileExists(atPath: file.path) {
                #if os(iOS)
                try original.write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
                #else
                try original.write(to: file, options: .atomic)
                #endif
            }
            throw error
        }
    }

    static func remove(_ id: String, in folder: URL) throws {
        guard id.utf8.count == 64, id.allSatisfy(\.isHexDigit) else { throw RoomFault.damaged }
        for ext in ["new", "json"] {
            let url = folder.appending(path: id + "." + ext)
            do { try FileManager.default.removeItem(at: url) }
            catch CocoaError.fileNoSuchFile { continue }
            catch { throw ToolError.Failed(why: "Could not remove the room.") }
        }
        try sync(folder)
    }

    private static func sync(_ url: URL) throws {
        let fd = open(url.path, O_RDONLY)
        guard fd >= 0 else { throw ToolError.Failed(why: "Could not open the room for sync.") }
        defer { close(fd) }
        guard fcntl(fd, F_FULLFSYNC) == 0 else { throw ToolError.Failed(why: "Could not sync the room.") }
    }
}
