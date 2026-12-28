import DuckCore
import Foundation

// How to join, lock, open and come back. Copy this. RoundTests plays whole rounds with these two classes, so it cannot go stale.
// Call everything on one thread. `send` is the app's own Bluetooth code. It may not call back in before it returns.

/// The one text a room needs to come back after the app was closed. In an app, `folder` is a folder of its own in Application Support.
final class RoomFile: RoomStore {
    private let folder: URL
    private let file: URL
    private let next: URL

    init(folder: URL) throws {
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        // Never in a backup: an old copy that comes back could sign a second lock.
        var folder = folder
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try folder.setResourceValues(values)
        self.folder = folder
        file = folder.appending(path: "room.json")
        next = folder.appending(path: "room.new")
    }
    func text() throws -> String? {
        FileManager.default.fileExists(atPath: file.path) ? try String(contentsOf: file, encoding: .utf8) : nil
    }
    // The new text is on the disk before it takes the old one's place, so there is always a whole one.
    func save(state: String) throws {
        try Data(state.utf8).write(to: next)
        try sync(next)
        guard rename(next.path, file.path) == 0 else { throw CocoaError(.fileWriteUnknown) }
        // The new name is in the folder, and the folder is written on its own. Without this a power cut can bring the old text back.
        try sync(folder)
    }
    // A save that stopped halfway leaves `room.new`, and the arrow is in that one too.
    func clear() throws {
        for left in [next, file] where FileManager.default.fileExists(atPath: left.path) { try FileManager.default.removeItem(at: left) }
        try sync(folder)
    }
    // On Apple's systems `fsync` stops at the drive, which can still hold it in memory. F_FULLFSYNC also asks the drive to write it.
    private func sync(_ place: URL) throws {
        let opened = open(place.path, O_RDONLY)
        guard opened >= 0 else { throw CocoaError(.fileWriteUnknown) }
        defer { close(opened) }
        guard fcntl(opened, F_FULLFSYNC) == 0 else { throw CocoaError(.fileWriteUnknown) }
    }
}

/// One player's phone.
final class Player {
    private let room: PhoneRoom
    private let send: (String) -> Void
    private let show: (PhoneState) -> Void

    /// `invite` is the text of the scanned code. Keep it too, because the app needs it to come back.
    init(invite: String, file: RoomFile, send: @escaping (String) -> Void, show: @escaping (PhoneState) -> Void) throws {
        room = try Self.open(invite, file)
        self.send = send
        self.show = show
    }

    // Join. Call it each time the line to the coach's device is up, also after a drop.
    func lineIsUp() throws { then(try room.connected()) }
    func lineSays(_ text: String) throws { then(try room.got(text: text)) }

    // The player compares `digits` on the screen with the ones read aloud, and taps "They match".
    func digitsMatch() throws { then(try room.sameDigits()) }

    // Each time the player lifts the finger. If the app is closed, `drawingJson` has it again.
    func drew(_ draftJson: String) throws { then(try room.draw(draftJson: draftJson)) }

    // Lock. If `fault` says something, the arrow is not locked and the player draws again.
    func lock(_ draftJson: String) throws { then(try room.lock(draftJson: draftJson)) }
    func because(_ reasonJson: String) throws { then(try room.reason(reasonJson: reasonJson)) }

    // Open. There is nothing to call: the arrow leaves by itself once enough phones signed the same list.
    // Only when `missing` names seats, show them, and let the player tap.
    func everySecond() throws { then(try room.tick()) }
    func openAnyway() throws { then(try room.openAnyway()) }

    // The room is over, or the player leaves. Nothing of it is left on the phone.
    func leave() throws { try room.end() }

    /// Back into the room, or a new start when nothing can come back. Any other fault is for the player to see, and nothing is thrown away.
    private static func open(_ invite: String, _ file: RoomFile) throws -> PhoneRoom {
        if let state = try file.text() {
            do { return try comeBack(invite: invite, state: state, store: file) } catch DuckError.CannotComeBack(why: .keyGone) {}
        }
        // The app may have been closed halfway through `leave`, and then a key or a text is still here.
        try forgetRoom(invite: invite, store: file)
        return try joinRoom(invite: invite, store: file)
    }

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
