import CryptoKit
import Foundation
import Observation

public enum SaveFile: String, Sendable {
    case solo, soloDrawing, liveDrawing, locks, instructions
    case damagedSolo, damagedSoloDrawing, damagedLiveDrawing, damagedRoundDrawing, damagedLiveDate
}

public protocol PlayStore: AnyObject, Sendable {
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

@MainActor public final class SeatWrites {
    private struct Key: Hashable { let room: URL; let seat: String; let number: Seat? }
    private var pending: [Key: (Bool) -> Bool] = [:]
    private var latest: Key?
    private var resolved: (() -> Void)?
    private var timer: Task<Void, Never>?
    public init() {}

    public func save(_ room: URL, seat: String = "", number: Seat? = nil, saved: SavedPlay? = nil,
                     write: @escaping (Bool) -> Bool) {
        let key = Key(room: room, seat: seat, number: number)
        if let number {
            pending = pending.filter { $0.key.room != room || $0.key.number != number }
        }
        latest = key
        pending[key] = write(true) ? nil : write
        if pending[key] != nil, let saved {
            let warning = "Could not save your seat. Keep the app open. We will try again."
            saved.tell(warning)
            resolved = { [weak saved] in saved?.resolve(warning) }
        }
        schedule()
    }

    public func cancelAll() {
        pending.removeAll()
        schedule()
    }

    public func forget(_ room: URL, seat: String? = nil) {
        pending = pending.filter { $0.key.room != room || (seat != nil && $0.key.seat != seat) }
        schedule()
    }

    func retry() {
        timer?.cancel()
        timer = nil
        // An older room still needs its key, but must not replace the latest link.
        pending = pending.filter { !$0.value($0.key == latest) }
        schedule()
    }

    private func schedule() {
        guard !pending.isEmpty else {
            timer?.cancel()
            timer = nil
            resolved?()
            resolved = nil
            return
        }
        guard timer == nil else { return }
        timer = Task { [weak self] in
            try? await Task.sleep(for: .seconds(2))
            if !Task.isCancelled { self?.retry() }
        }
    }
}

private extension Invite {
    var tag: Data { Data(SHA256.hash(data: Data(code.utf8))) }
}

public struct DrawingID: Codable, Equatable, Sendable {
    fileprivate var map: String?
    fileprivate let room: URL?
    fileprivate let inviteTag: Data?
    fileprivate let round: String
    fileprivate let seat: Seat
    fileprivate let guessingAbout: Seat?
    fileprivate var file: SaveFile { room == nil ? .soloDrawing : .liveDrawing }

    public init(round: String, seat: Seat, invite: Invite? = nil, guessingAbout: Seat? = nil) {
        // Invite builds this URL from the origin and room ID only. Never store the invite link.
        room = invite?.socket
        inviteTag = invite?.tag
        self.round = round
        self.seat = seat
        self.guessingAbout = guessingAbout
    }
}

@Observable public final class SavedPlay {
    public enum Page: String, Codable, Sendable { case arrows, table, compare, lastLine }

    private struct Solo: Codable, Sendable {
        var version = 1
        let map: String?
        var room: Room.Snapshot
        let page: Page
        let line: LastLine
        let sentence: String?
        var openings: [OpeningDraft]?
    }

    private struct OpeningDraft: Codable, Sendable {
        let map, scene, sentence: String
        let goals: [String]

        func matches(_ room: Room) -> Bool {
            map == room.content.world.name && scene == room.scene.id
        }
    }
    private var openings: [OpeningDraft] = []

    private func remember(_ room: Room, sentence: String) {
        guard case .writing(let form) = room.view, form.before == nil else { return }
        openings.removeAll { $0.matches(room) }
        openings.append(OpeningDraft(map: room.content.world.name, scene: room.scene.id,
                                     sentence: sentence, goals: form.goals.map(\.rawValue)))
    }

    public func restoreOpening(_ room: inout Room) -> String? {
        guard case .writing(let form) = room.view, form.before == nil,
              let draft = openings.first(where: { $0.matches(room) }) else { return nil }
        room.markGoals(draft.goals.compactMap(Goal.init(rawValue:)))
        return draft.sentence
    }

    private struct Drawing: Codable {
        var version = 1
        var savedAt = Date()
        var uptime: Double? = Self.elapsed
        var boot: String? = Self.started
        let id: DrawingID
        let draft: Draft
        var choice: ToolChoice?
        var inviteTag: Data?
        var reason: Reason?

        // This clock runs through sleep and ignores changes to the date.
        static var elapsed: Double { Double(clock_gettime_nsec_np(CLOCK_MONOTONIC_RAW)) / 1e9 }
        /// A new text after each restart, because the clock above starts again from zero.
        static let started: String = {
            // If the boot ID is private, trust elapsed time only within this process.
            var size = 0
            guard sysctlbyname("kern.bootsessionuuid", nil, &size, nil, 0) == 0, size > 1 else { return UUID().uuidString }
            var text = [UInt8](repeating: 0, count: size)
            guard sysctlbyname("kern.bootsessionuuid", &text, &size, nil, 0) == 0 else { return UUID().uuidString }
            return String(decoding: text.prefix { $0 != 0 }, as: UTF8.self)
        }()
        var expired: Bool {
            let now = Self.elapsed
            if let uptime, let boot, boot == Self.started, now >= uptime { return now - uptime >= 86_400 }
            return -savedAt.timeIntervalSinceNow >= 86_400
        }
    }

    private let store: any PlayStore
    private let drafts = DispatchQueue(label: "practice.drafts")
    private var draft = 0
    private var pendingBackups: [SaveFile: (key: SaveFile, bytes: Data)] = [:]
    public init(store: any PlayStore) {
        self.store = store
        for backup in Self.backups {
            guard let bytes = read(backup.key) else { continue }
            if backup.file == .liveDrawing, recoveryExpired(bytes) {
                write(nil, to: backup.key)
                write(nil, to: .damagedLiveDate)
                continue
            }
            tell(backup.reason)
        }
        // The room may have expired while the app was closed, even if nobody tries to rejoin.
        _ = liveDrawings()
        _ = locks()
        _ = instructions()
    }

    private func recoveryExpired(_ bytes: Data) -> Bool {
        if let drawing = try? JSONDecoder().decode(Drawing.self, from: bytes) { return drawing.expired }
        guard let data = read(.damagedLiveDate) else { return !unreadable.contains(.damagedLiveDate) }
        guard let date = try? JSONDecoder().decode(Date.self, from: data) else { return true }
        return -date.timeIntervalSinceNow >= 86_400
    }

    private static let roundLost = "Could not read your saved round."
    private static let drawingLost = "Could not restore your drawing."
    private static let saveFailed = "Could not save your changes."
    private static let eraseFailed = "Could not remove it yet. Keep the app open and try again."
    private static let savingOff = "Saving is off. Keep the app open."
    private var notices: [String] = []
    private var failed: Set<SaveFile> = []
    private var unreadable: Set<SaveFile> = []
    private var pendingRows: [SaveFile: [Drawing]] = [:]
    private static let backups: [(file: SaveFile, key: SaveFile, reason: String)] = [
        (.solo, .damagedSolo, roundLost),
        (.soloDrawing, .damagedRoundDrawing, roundLost),
        (.soloDrawing, .damagedSoloDrawing, drawingLost),
        (.liveDrawing, .damagedLiveDrawing, drawingLost)
    ]
    private var cleanup: [String: () -> Void] = [:]
    public var notice: String? { notices.first }

    public func clearRooms() {
        for file in [SaveFile.liveDrawing, .damagedLiveDrawing, .damagedLiveDate, .locks] { erase(file) }
    }

    // A person asked for this, so an unreadable file does not stop it. If it fails, the next read erases before it returns anything.
    private var erasing: Set<SaveFile> = []
    private func erase(_ file: SaveFile) {
        pendingRows[file] = nil
        pendingBackups[file] = nil
        do {
            try store.write(nil, to: file)
            erasing.remove(file)
            unreadable.remove(file)
            failed.remove(file)
        } catch {
            erasing.insert(file)
            tell(Self.eraseFailed)
        }
    }

    public func resolve(_ line: String) { notices.removeAll { $0 == line } }

    public func tell(_ line: String) {
        if !notices.contains(line) { notices.append(line) }
    }

    public func onDismiss(_ line: String, perform action: @escaping () -> Void) {
        tell(line)
        cleanup[line] = action
    }

    public func dismiss() {
        guard let notice else { return }
        notices.removeFirst()
        for backup in Self.backups where backup.reason == notice && pendingBackups[backup.file]?.key != backup.key {
            write(nil, to: backup.key)
            if backup.file == .liveDrawing { write(nil, to: .damagedLiveDate) }
        }
        cleanup.removeValue(forKey: notice)?()
    }

    private func discard(_ file: SaveFile, after line: String) {
        guard let bytes = read(file),
              let backup = Self.backups.first(where: { $0.file == file && $0.reason == line }) else { return }
        tell(line)
        pendingBackups[file] = (backup.key, bytes)
        write(nil, to: file)
        // Opening the app may warn. The first new work that is not saved warns again.
        failed.remove(file)
    }

    private func canReplace(_ file: SaveFile) -> Bool {
        // Several seats share these two files. A new save must not replace what we could not read.
        guard !unreadable.contains(file) || (file != .liveDrawing && file != .locks) else { return false }
        guard let backup = pendingBackups[file] else { return true }
        do {
            if file == .liveDrawing, (try? JSONDecoder().decode(Drawing.self, from: backup.bytes)) == nil {
                // Keep undecodable bytes for the warning, even when the date itself was lost.
                struct Header: Decodable { let savedAt: Date }
                let date = (try? JSONDecoder().decode(Header.self, from: backup.bytes))?.savedAt ?? Date()
                try store.write(JSONEncoder().encode(date), to: .damagedLiveDate)
            }
            try store.write(backup.bytes, to: backup.key)
            pendingBackups[file] = nil
            failed.remove(file)
            if pendingBackups.isEmpty { notices.removeAll { $0 == Self.savingOff } }
            return true
        } catch {
            if failed.insert(file).inserted && !notices.contains(Self.savingOff) { notices.insert(Self.savingOff, at: 0) }
            return false
        }
    }

    private func read(_ file: SaveFile) -> Data? {
        do {
            if erasing.contains(file) {
                try store.write(nil, to: file)
                erasing.remove(file)
            }
            let bytes = try store.read(file)
            unreadable.remove(file)
            return bytes
        } catch {
            if unreadable.insert(file).inserted { tell(file == .solo ? Self.roundLost : Self.drawingLost) }
            return nil
        }
    }

    @discardableResult private func write(_ data: @autoclosure () throws -> Data?, to file: SaveFile) -> Bool {
        guard canReplace(file) else { return false }
        do {
            try store.write(data(), to: file)
            failed.remove(file)
            erasing.remove(file)
            return true
        } catch {
            if failed.insert(file).inserted { tell(Self.saveFailed) }
            return false
        }
    }

    // Newest first. A failed read leaves only new edits in memory until we can merge by seat.
    private func merged(_ edits: [Drawing], with saved: [Drawing]) -> [Drawing] {
        var rooms = Set<URL>()
        return (edits + saved.filter { old in
            !edits.contains { $0.id.room == old.id.room && $0.id.seat == old.id.seat }
        }).filter { row in
            guard let room = row.id.room, !row.expired else { return false }
            if rooms.count < 4 { rooms.insert(room) }
            return rooms.contains(room)
        }
    }

    private func liveDrawings() -> [Drawing] {
        let rows = readDrawings()
        guard let edits = pendingRows[.liveDrawing] else { return rows }
        if unreadable.contains(.liveDrawing) { return edits }
        let next = merged(edits, with: rows)
        keepDrawings(next)
        return next
    }

    private func readDrawings() -> [Drawing] {
        guard let data = read(.liveDrawing) else { return [] }
        let decoder = JSONDecoder()
        let rows = (try? decoder.decode([Drawing].self, from: data))
            ?? (try? decoder.decode(Drawing.self, from: data)).map { [$0] }
        guard let rows, rows.allSatisfy({ $0.version == 1 && $0.id.room != nil }) else {
            discard(.liveDrawing, after: Self.drawingLost)
            return []
        }
        let fresh = rows.filter { !$0.expired && $0.id.inviteTag != nil }
        if fresh.count < rows.count && pendingRows[.liveDrawing] == nil {
            // An older app did not write down whose invite it was, so nobody gets that drawing.
            if rows.contains(where: { !$0.expired && $0.id.inviteTag == nil }) { tell(Self.drawingLost) }
            keepDrawings(fresh)
        }
        return fresh
    }

    private func keepDrawings(_ rows: [Drawing]) {
        if unreadable.contains(.liveDrawing) { pendingRows[.liveDrawing] = rows; return }
        let kept: Bool
        if rows.isEmpty { kept = write(nil, to: .liveDrawing) }
        else if rows.count == 1 { kept = write(try JSONEncoder().encode(rows[0]), to: .liveDrawing) }
        else { kept = write(try JSONEncoder().encode(rows), to: .liveDrawing) }
        if kept { pendingRows[.liveDrawing] = nil }
    }

    private func removeDrawing(_ id: DrawingID, lost: Bool = false) {
        let rows = liveDrawings()
        guard rows.contains(where: { $0.id == id }) else { return }
        if lost && rows.count == 1 { discard(.liveDrawing, after: Self.drawingLost); return }
        if lost { tell(Self.drawingLost) }
        keepDrawings(rows.filter { $0.id != id })
    }

    private func readDrawing(_ file: SaveFile) -> Drawing? {
        guard let data = read(file) else { return nil }
        guard let saved = try? JSONDecoder().decode(Drawing.self, from: data),
              saved.version == 1, saved.id.file == file else {
            discard(file, after: Self.drawingLost)
            return nil
        }
        return saved
    }

    @MainActor public func saveDraft(_ room: Room, sentence: String) {
        remember(room, sentence: sentence)
        guard canReplace(.solo) else { return }
        let save = Solo(map: room.content.world.name, room: Room.Snapshot(room), page: .arrows,
                        line: LastLine(), sentence: sentence, openings: openings)
        draft += 1
        let number = draft
        // Say it once, not after every letter. Newer work gives its own answer.
        let done: @MainActor @Sendable (Bool) -> Void = { kept in
            guard number == self.draft else { return }
            if kept { self.failed.remove(.solo) } else if self.failed.insert(.solo).inserted { self.tell(Self.saveFailed) }
        }
        drafts.async { [store] in
            let kept = (try? store.write(JSONEncoder().encode(save), to: .solo)) != nil
            DispatchQueue.main.async { done(kept) }
        }
    }

    // A delayed keystroke must never replace a sent round or undo a reset.
    public func flushDrafts() { drafts.sync {} }

    private func endDrafts() {
        flushDrafts()
        draft += 1
    }

    public func saveSolo(_ room: Room, page: Page, line: LastLine) {
        endDrafts()
        var room = room
        if case .drawing = room.view { openings.removeAll { $0.matches(room) } }
        let sentence = restoreOpening(&room)
        let save = Solo(map: room.content.world.name, room: Room.Snapshot(room), page: page,
                        line: line, sentence: sentence, openings: openings)
        guard write(try JSONEncoder().encode(save), to: .solo) else { return }
        keepOnly(room.drawingID)
        if case .writing(let writing) = room.view, writing.before == nil {
            for backup in Self.backups where backup.file != .liveDrawing { write(nil, to: backup.key) }
        }
    }

    public func solo(_ content: Content) -> (room: Room, page: Page, line: LastLine, sentence: String?)? {
        flushDrafts()
        guard let data = read(.solo) else {
            if !unreadable.contains(.solo), read(.soloDrawing) != nil { discard(.soloDrawing, after: Self.drawingLost) }
            return nil
        }
        guard var saved = try? JSONDecoder().decode(Solo.self, from: data),
              saved.version == 1,
              let example = content.examples.first(where: { $0.world.name == (saved.map ?? content.world.name) }),
              let room = try? saved.room.restore(example) else {
            discard(.solo, after: Self.roundLost)
            discard(.soloDrawing, after: Self.roundLost)
            return nil
        }
        if let drawing = readDrawing(.soloDrawing), drawing.id != room.drawingID {
            discard(.soloDrawing, after: Self.drawingLost)
        }
        if saved.room.revealed.contains(where: { $0.reasons?.contains { $0.reason.feel != nil } == true }) {
            saved.room.revealed = Room.Snapshot(room).revealed
            write(try JSONEncoder().encode(saved), to: .solo)
        }
        openings = saved.openings ?? []
        if let sentence = saved.sentence { remember(room, sentence: sentence) }
        if room.needsNewCard, let card = saved.room.card { return (room, .lastLine, card, nil) }
        return (room, saved.page, saved.line, saved.sentence)
    }

    public func clearSolo() {
        endDrafts()
        openings = []
        write(nil, to: .solo)
        write(nil, to: .soloDrawing)
    }

    private func keepOnly(_ id: DrawingID?) {
        if let drawing = readDrawing(.soloDrawing), drawing.id != id { write(nil, to: .soloDrawing) }
    }

    public struct Instructions: Codable {
        public let seat: Seat
        public let line: String
        public let mine: String?
        fileprivate var savedAt = Date()
    }

    public func finish(_ player: LiveSeat, content: Content) {
        guard let seat = player.seat, case .finished(let all, _, let mine) = player.display(in: content) else { return }
        write(try JSONEncoder().encode(Instructions(seat: seat, line: all, mine: mine)), to: .instructions)
    }

    public func instructions(at now: Date = Date()) -> Instructions? {
        guard let bytes = read(.instructions) else { return nil }
        guard let line = try? JSONDecoder().decode(Instructions.self, from: bytes) else {
            tell("Could not read your last line.")
            removeInstructions()
            return nil
        }
        guard now.timeIntervalSince(line.savedAt) < 86_400 else { removeInstructions(); return nil }
        return line
    }

    public func removeInstructions() { erase(.instructions) }

    private func locks() -> [Drawing] {
        let rows = readLocks()
        guard let edits = pendingRows[.locks] else { return rows }
        if unreadable.contains(.locks) { return edits }
        let next = merged(edits.reversed(), with: rows.reversed())
        keepLocks(next.reversed())
        return next.reversed()
    }

    private func readLocks() -> [Drawing] {
        guard let data = read(.locks) else { return [] }
        guard let saved = try? JSONDecoder().decode([Drawing].self, from: data) else {
            tell(Self.drawingLost)
            if pendingRows[.locks] == nil { keepLocks([]) }
            return []
        }
        let active = saved.filter { !$0.expired && $0.version == 1 && $0.id.guessingAbout == nil }
        if saved.count != active.count && pendingRows[.locks] == nil { keepLocks(active) }
        return active
    }

    private func keepLocks(_ rows: [Drawing]) {
        if unreadable.contains(.locks) { pendingRows[.locks] = rows; return }
        if write(rows.isEmpty ? nil : try JSONEncoder().encode(rows), to: .locks) { pendingRows[.locks] = nil }
    }

    public func resume(_ invite: Invite, token: String?, match: Bool? = nil) -> LiveSeat {
        var player = LiveSeat(code: invite.code, token: token, match: match)
        guard token != nil else { return player }
        let room = locks().filter { $0.id.room == invite.socket }
        let code = invite.tag
        if let lock = room.first(where: { $0.inviteTag == code }) ?? room.first(where: { $0.inviteTag == nil }) {
            player.restoreLock(seat: lock.id.seat, round: lock.id.round, draft: lock.draft, reason: lock.reason)
        }
        return player
    }

    public func forgetLock(_ invite: Invite, seat: Seat? = nil, closed: Bool = false) {
        let saved = locks()
        let others = saved.filter { lock in
            if lock.id.room != invite.socket { return true }
            if closed { return false }
            if let seat { return lock.id.seat != seat }
            return lock.inviteTag != invite.tag
        }
        if others.count != saved.count { keepLocks(others) }
    }

    public func sync(_ player: LiveSeat, in invite: Invite) {
        let waiting: (String, Draft, Reason?)?
        switch player.pending {
        case .lock(let id, let draft): waiting = (id, draft, nil)
        case .reason(let id, let reason): waiting = player.reasonDraft.map { (id, $0, reason) }
        default: waiting = nil
        }
        if let (round, draft, reason) = waiting, let seat = player.seat {
            let id = DrawingID(round: round, seat: seat, invite: invite)
            let saved = locks()
            if !saved.contains(where: { $0.id == id && $0.draft == draft && $0.reason == reason }) {
                let row = Drawing(id: id, draft: draft, inviteTag: id.inviteTag, reason: reason)
                keepLocks(merged([row], with: saved.reversed()).reversed())
            }
            return
        }
        guard let seat = player.seat else { return }
        if player.status == .online || player.status == .finished || player.fault != nil && !player.canRejoin {
            forgetLock(invite, seat: seat)
        }
        // Sending is not a lock. Wait for a view, including the first one after a reconnect.
        guard !player.canRejoin else { return }
        if player.status == .finished || player.status == .stopped { leave(invite); return }
        guard player.status == .online,
              let id = liveDrawings().first(where: { $0.id.room == invite.socket && $0.id.seat == seat })?.id else { return }
        if id.inviteTag != invite.tag { removeDrawing(id); return }
        if id == player.drawingID(in: invite) { return }
        if id.guessingAbout == nil && player.seat == id.seat && player.pendingLockRound == id.round {
            removeDrawing(id)
            return
        }
        if let current = player.drawingID(in: invite) {
            if current.round != id.round || current.guessingAbout != nil { removeDrawing(id) }
            return
        }
        switch player.view {
        case .revealed(let now, let before, let control) where id.guessingAbout == nil &&
            [now, before, control].contains(where: { shown in
                shown?.answers.contains { $0.roundId == id.round && $0.seat == id.seat } == true
            }):
            removeDrawing(id)
        case .drawing(_, let mine?, _) where id.guessingAbout == nil && mine.roundId == id.round && mine.seat == id.seat:
            removeDrawing(id)
        case .guessing(let round, let about, .some) where round.round.id == id.round && about == id.guessingAbout:
            removeDrawing(id)
        default:
            removeDrawing(id, lost: true)
        }
    }

    public func leave(_ invite: Invite) {
        let rows = liveDrawings()
        let others = rows.filter { $0.id.room != invite.socket }
        if others.count < rows.count { keepDrawings(others) }
    }

    public func save(_ draft: Draft, for id: DrawingID, choice: ToolChoice? = nil) {
        let row = Drawing(id: id, draft: draft, choice: choice)
        guard id.room != nil else { write(try JSONEncoder().encode(row), to: id.file); return }
        keepDrawings(merged([row], with: liveDrawings()))
    }

    public func drawing(_ id: DrawingID, scene: PublicScene, endsAt: Double, content: Content) -> Draft? {
        editing(id, scene: scene, endsAt: endsAt, content: content)?.draft
    }

    public func editing(_ id: DrawingID, scene: PublicScene, endsAt: Double, content: Content) -> (draft: Draft, choice: ToolChoice)? {
        let current = id.room == nil ? readDrawing(id.file) : liveDrawings().first { $0.id == id }
        guard let saved = current else { return nil }
        // An automatic stamp can be anywhere. Only a menu choice has fixed steps.
        let choice = saved.choice ?? saved.draft.legacyChoice
        guard saved.id == id, ToolChoice.steps.contains(choice.at ?? 1),
              valid(saved.draft, start: scene.start(of: id.guessingAbout ?? id.seat), endsAt: endsAt, content: content)
        else {
            if id.room == nil { discard(id.file, after: Self.drawingLost) }
            else { removeDrawing(id, lost: true) }
            return nil
        }
        // Older drawings saved only the stamp. Keep every moving stamp, even an explicit end.
        return (saved.draft, choice)
    }

    // A short or late line is still being edited. Only reject values the controls cannot display.
    private func valid(_ draft: Draft, start: Point, endsAt: Double, content: Content) -> Bool {
        if let stamp = draft.stamp {
            guard Sentences.abilities.contains(stamp.ability), (0...1).contains(stamp.at) else { return false }
        }
        return draft.path.first == start && draft.path.count <= content.constants.maxPoints
            && draft.path.allSatisfy(content.world.contains)
            && Int(exactly: draft.leaveAt) != nil && draft.leaveAt >= 0 && draft.leaveAt <= endsAt
    }
}

extension Draft {
    // Staying uses the ability at once. That zero was not a choice for a walk.
    public var legacyChoice: ToolChoice { ToolChoice(at: hold ? nil : stamp?.at) }
    public var useAtWhenMoving: Double { legacyChoice.at ?? Stamp.destination }
}

extension Room {
    public var drawingID: DrawingID? {
        guard case .drawing(let drawing) = view, let seat = drawing.next else { return nil }
        var id = DrawingID(round: roundID, seat: seat)
        // The original map keeps its legacy drawing key.
        if content.isExtra { id.map = content.world.name }
        return id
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
