import CryptoKit
import DuckCore
import Foundation

struct SavedRoom: Codable {
    let invite, state: String
}

final class RoomFile: RoomStore {
    static var folder: URL { URL.applicationSupportDirectory.appending(path: "NearbyRooms") }
    let id: String
    private let invite: String
    private let file, next: URL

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

    static func read(_ id: String, in folder: URL) throws -> SavedRoom {
        guard id.utf8.count == 64, id.allSatisfy(\.isHexDigit) else { throw RoomFault.damaged }
        let data = try Data(contentsOf: folder.appending(path: id + ".json"))
        guard let saved = try? JSONDecoder().decode(SavedRoom.self, from: data) else { throw RoomFault.damaged }
        return saved
    }

    func save(state: String) throws {
        do {
            let bytes = try JSONEncoder().encode(SavedRoom(invite: invite, state: state))
            #if os(iOS)
            try bytes.write(to: next, options: .completeFileProtectionUntilFirstUserAuthentication)
            #else
            try bytes.write(to: next)
            #endif
            let handle = try FileHandle(forWritingTo: next)
            try handle.synchronize()
            try handle.close()
            guard rename(next.path, file.path) == 0 else { throw CocoaError(.fileWriteUnknown) }
        } catch {
            throw ToolError.Failed(why: "Could not save the room.")
        }
    }

    func clear() throws {
        try Self.remove(id, in: file.deletingLastPathComponent())
    }

    static func remove(_ id: String, in folder: URL) throws {
        guard id.utf8.count == 64, id.allSatisfy(\.isHexDigit) else { throw RoomFault.damaged }
        for ext in ["new", "json"] {
            let url = folder.appending(path: id + "." + ext)
            do { try FileManager.default.removeItem(at: url) }
            catch CocoaError.fileNoSuchFile { continue }
            catch { throw ToolError.Failed(why: "Could not remove the room.") }
        }
    }
}
