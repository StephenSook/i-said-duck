import DuckKit
import Foundation
import Observation
import Security

/// The account names the server and room. Keep the one-use code inside the protected value too.
private struct SeatKey {
    let invite: Invite
    var item: Locked { Locked(name: invite.socket.absoluteString) }

    typealias Receipt = (token: String, packedSeat: Seat?, match: Bool?)

    func load() throws -> Receipt? {
        let keys = try SeatKeys(item.readData())
        guard let row = keys.row(invite.code) else { return nil }
        let packed = row.dropFirst(2).first.flatMap { Int($0) }.flatMap(Seat.init(rawValue:))
        return (row[1], packed, keys.matchSource(invite.code))
    }

    func save(_ token: String, packedSeat: Seat?, seat: Seat?, match: Bool?) -> Bool {
        guard var keys = try? SeatKeys(item.readData()) else { return false }
        keys.set(invite.code, token: token, packed: packedSeat, seat: seat, match: match)
        return item.write(keys.rows)
    }

    func forget(closed: Bool) -> Bool {
        if closed { return item.remove() }
        guard var keys = try? SeatKeys(item.readData()) else { return false }
        keys.remove(invite.code)
        return keys.rows.isEmpty ? item.remove() : item.write(keys.rows)
    }
}

/// The link of the last room with a seat on this phone. It holds a seat code, so it stays in the keychain too.
enum LastRoom {
    private static let item = Locked(name: "last room")
    static let readFailed = "Could not restore your seat. Ask the coach for a new link."
    static let writeFailed = "Could not change your saved seat."
    @MainActor static let writes = SeatWrites()

    @MainActor static func clear(_ saved: SavedPlay, site: RoomSite) {
        writes.cancelAll()
        if !Locked.removeRooms(keeping: "waiting session " + site.origin) { saved.tell(writeFailed) }
        saved.clearRooms()
    }

    private static let damagedLink = Locked(name: "damaged link")
    private static let damagedKey = Locked(name: "damaged seat")

    private static func warn(_ saved: SavedPlay) {
        saved.onDismiss(LastRoom.readFailed) { [weak saved] in
            let removed = damagedLink.remove()
            if !damagedKey.remove() || !removed { saved?.tell(writeFailed) }
        }
    }

    // Rename only malformed entries. A temporary Keychain error leaves the seat alone.
    fileprivate static func token(for key: SeatKey, link: String, saved: SavedPlay) throws -> SeatKey.Receipt? {
        do { return try key.load() }
        catch CocoaError.fileReadCorruptFile {
            warn(saved)
            if !key.item.move(to: damagedKey) { saved.tell(writeFailed) }
            if try item.read() == [link], !item.move(to: damagedLink) { saved.tell(writeFailed) }
            return nil
        }
    }

    static func link(site: RoomSite, saved: SavedPlay) -> String? {
        if damagedLink.exists || damagedKey.exists { warn(saved) }
        do {
            guard let list = try item.read() else { return nil }
            if list.count == 1, let invite = try? Invite(list[0], site: site.origin, local: site.local) {
                let key = SeatKey(invite: invite)
                if try token(for: key, link: list[0], saved: saved) != nil { return list[0] }
                if !item.exists { return nil }
            }
        } catch {
            saved.tell(readFailed)
            return nil
        }
        warn(saved)
        if !item.move(to: damagedLink) { saved.tell(writeFailed) }
        return nil
    }

    static func save(_ link: String) -> Bool { item.write([link]) }
    static func forget(_ link: String) -> Bool {
        do { return try item.read() != [link] || item.remove() }
        catch { return false }
    }
}

private struct Locked {
    let name: String
    private var query: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: "com.stephensookra.isaidduck.room",
         kSecAttrAccount as String: name]
    }

    static func removeRooms(keeping: String? = nil) -> Bool {
        var rooms = Locked(name: "").query
        rooms[kSecAttrAccount as String] = nil
        // Nearby keys share this service. List attributes only, then delete by account.
        rooms[kSecReturnAttributes as String] = true
        rooms[kSecMatchLimit as String] = kSecMatchLimitAll
        var found: CFTypeRef?
        let result = SecItemCopyMatching(rooms as CFDictionary, &found)
        if result == errSecItemNotFound { return true }
        guard result == errSecSuccess, let items = found as? [[String: Any]] else { return false }
        var ok = true
        for item in items {
            guard let name = item[kSecAttrAccount as String] as? String, name != keeping else { continue }
            if ["last room", "damaged link", "damaged seat", "online coach"].contains(name) ||
                name.hasPrefix("waiting session ") ||
                name.wholeMatch(of: #/wss?://[^/]+/api/rooms/[a-zA-Z0-9_-]{22}/socket/#) != nil {
                if !Locked(name: name).remove() { ok = false }
            }
        }
        return ok
    }

    var exists: Bool { SecItemCopyMatching(query as CFDictionary, nil) == errSecSuccess }

    func move(to backup: Locked) -> Bool {
        let change = [kSecAttrAccount as String: backup.name]
        return SecItemUpdate(query as CFDictionary, change as CFDictionary) == errSecSuccess
    }

    func readData() throws -> Data? {
        var find = query
        find[kSecReturnData as String] = true
        var value: CFTypeRef?
        let result = SecItemCopyMatching(find as CFDictionary, &value)
        if result == errSecItemNotFound { return nil }
        guard result == errSecSuccess, let data = value as? Data else { throw CocoaError(.fileReadUnknown) }
        return data
    }

    func read() throws -> [String]? {
        guard let data = try readData() else { return nil }
        // A malformed value is distinct from a Keychain read failure.
        guard let words = try? JSONDecoder().decode([String].self, from: data) else { return [] }
        return words
    }

    func write(_ words: some Encodable) -> Bool {
        guard let data = try? JSONEncoder().encode(words) else { return false }
        let values = [kSecValueData as String: data as Any,
                      kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
        let result = SecItemUpdate(query as CFDictionary, values as CFDictionary)
        if result != errSecItemNotFound { return result == errSecSuccess }
        return SecItemAdd(query.merging(values) { _, new in new } as CFDictionary, nil) == errSecSuccess
    }

    func remove() -> Bool {
        let result = SecItemDelete(query as CFDictionary)
        return result == errSecSuccess || result == errSecItemNotFound
    }
}

@MainActor @Observable final class RoomLine: NSObject, URLSessionWebSocketDelegate {
    let roundAlerts = RoundAlerts()
    let maps: LiveMaps
    private(set) var player: LiveSeat
    private let saved: SavedPlay
    private let key: SeatKey
    var invite: Invite { key.invite }
    private var left = false

    func leave() {
        left = true
        maps.end()
        handle(.pause)
    }

    private let link: String
    private var session: URLSession?
    private var socket: URLSessionWebSocketTask?
    private var timer: Task<Void, Never>?
    private let start = ContinuousClock.now
    private var now: Double {
        let elapsed = start.duration(to: .now).components
        return Double(elapsed.seconds) + Double(elapsed.attoseconds) / 1e18
    }

    /// Throws an `Invite.Fault` when the link is not for one of our rooms.
    convenience init(_ link: String, site: RoomSite, saved: SavedPlay, content: Content) throws(Invite.Fault) {
        let invite = try Invite(link, site: site.origin, local: site.local)
        self.init(invite, link: link, saved: saved, content: content)
    }

    init(_ invite: Invite, link: String, saved: SavedPlay, content: Content) {
        self.saved = saved
        let key = SeatKey(invite: invite)
        self.link = link
        self.key = key
        do {
            let restored = try LastRoom.token(for: key, link: link, saved: saved)
            maps = LiveMaps(content: content, invite: invite, packedSeat: restored?.packedSeat)
            player = saved.resume(invite, token: restored?.token, match: restored?.match)
        } catch {
            maps = LiveMaps(content: content, invite: invite)
            saved.tell(LastRoom.readFailed)
            player = LiveSeat(code: invite.code)
        }
        super.init()
    }

    fileprivate static let coachKey = Locked(name: "online coach")
    private(set) var ticket: CoachTicket?
    private(set) var finishedSession: CoachSession?

    static func previousCoach(site: RoomSite, sessions: SavedSessions) throws -> CoachTicket? {
        guard let record = try coachKey.read() else { return nil }
        let ticket = try CoachTicket(saved: record, site: site)
        guard !sessions.containsRoom(ticket.saved[1]), Date.now.timeIntervalSince(ticket.notes.opened) < 86_400 else {
            _ = coachKey.remove()
            return nil
        }
        return ticket
    }

    private var sessions: SavedSessions?

    init(coach: CoachTicket, saved: SavedPlay, content: Content, sessions: SavedSessions) {
        self.sessions = sessions
        self.saved = saved
        key = SeatKey(invite: coach.invite)
        link = ""
        ticket = coach
        maps = LiveMaps(content: content, invite: coach.invite)
        player = LiveSeat(coachToken: coach.token, hasMatch: coach.hasMatch,
                          packedMaps: Set(content.examples.map { $0.world.name }))
        super.init()
        saveCoach()
    }

    func edit(_ round: Round, words: String, goals: [Goal]) {
        guard case .writing(let current, _) = player.coachPage,
              current.id == round.id, current.scene.id == round.scene.id else { return }
        ticket?.notes.draft = CoachTicket.Draft(round, words: words, goals: goals)
        guard !player.hasMatch, round.scene.madeUp else { return }
        // One write after the coach stops typing. Leaving the app writes at once.
        draftSave?.cancel()
        draftSave = Task { [weak self] in
            do { try await Task.sleep(for: .milliseconds(400)) } catch { return }
            self?.saveCoach()
        }
    }

    var invitations: [ServerMsg.Place] {
        guard let ticket else { return [] }
        return player.coachSeats == nil ? ticket.unused : ticket.available
    }

    func offer(_ seat: Seat) -> Bool {
        let lobby = if case .lobby = player.coachPage { true } else { false }
        guard let next = ticket?.offering(seat, lobby: lobby, seats: invitations, save: saveCoach) else { return false }
        ticket = next
        return true
    }

    private var draftSave: Task<Void, Never>?

    @discardableResult private func saveCoach(_ candidate: CoachTicket? = nil) -> Bool {
        draftSave?.cancel()
        draftSave = nil
        guard let ticket = candidate ?? ticket else { return false }
        guard let record = try? ticket.stored(match: player.hasMatch), Self.coachKey.write(record) else {
            saved.tell("Could not save this room. Keep the app open.")
            return false
        }
        return true
    }

    private var seatToken: String?
    private var savedMatch: Bool?

    private func saveSeat(_ token: String) {
        let seat = player.seat
        savedMatch = player.matchSource
        LastRoom.writes.save(invite.socket, seat: invite.code, number: seat, saved: saved) {
            [key, link, packedSeat = maps.packedSeat, savedMatch] latest in
            key.save(token, packedSeat: packedSeat, seat: seat, match: savedMatch) && (!latest || LastRoom.save(link))
        }
    }

    private func sync() {
        let previous = maps.packedSeat
        let line = maps.sync(&player, saved: saved) { [weak self] in self?.sync() }
        if let line { LastCardFile.save(line) }
        if !left, previous != maps.packedSeat || savedMatch != player.matchSource, let seatToken { saveSeat(seatToken) }
    }

    func handle(_ event: LiveSeat.Event) {
        defer { roundAlerts.update(left ? nil : player.drawingID) }
        timer?.cancel()
        if case .pause = event, draftSave != nil { saveCoach() }
        #if DEBUG
        if !player.coaching, case .start = event, let json = ProcessInfo.processInfo.environment["DUCK_TEST_VIEW"],
           case .message(.view(let view)) = LiveSeat.frame(#"{"type":"view","view":\#(json)}"#) {
            _ = player.step(.start, at: now)
            _ = player.step(.message(.welcome(.one, "made-up")), at: now)
            _ = player.step(.message(.view(view)), at: now)
            sync()
            schedule()
            return
        }
        #endif
        let effects = player.step(event, at: now)
        switch event {
        case .coachView, .message(.view):
            if var current = ticket, player.status == .online || player.status == .finished {
                if case .writing(let round, _) = player.coachPage {
                    if current.notes.draft?.matches(round) == false { current.notes.draft = nil }
                } else { current.notes.draft = nil }
                if case .lobby(let seats, _) = player.coachPage {
                    current.updateSeats(seats)
                } else if let seats = player.coachSeats {
                    current.updateTaken(seats)
                }
                ticket = current
                saveCoach()
            }
            sync()
        case .submit(.lock), .submit(.reason), .message(.refused): sync()
        default: break
        }
        if player.status == .stopped { maps.end() }
        for effect in effects {
            switch effect {
            case .connect:
                let session = URLSession(configuration: .ephemeral, delegate: self, delegateQueue: .main)
                self.session = session
                let task = session.webSocketTask(with: URLRequest(url: key.invite.socket))
                socket = task
                task.resume()
            case .disconnect:
                let old = socket
                socket = nil
                old?.cancel(with: .goingAway, reason: nil)
                session?.invalidateAndCancel()
                session = nil
            case .save where left: break
            case .save(let token):
                seatToken = token
                saveSeat(token)
            case .forget where player.coaching:
                if player.status == .finished, let ticket, let sessions {
                    let page = sessions.keepFinished(ticket)
                    finishedSession = page
                    if !page.stored { saved.tell("Could not save this room. Keep the app open."); break }
                }
                ticket = nil
                if !Self.coachKey.remove() { saved.tell("Could not remove the saved room.") }
            case .forget:
                seatToken = nil
                let closed = player.fault?.field != "token"
                LastRoom.writes.forget(invite.socket, seat: closed ? nil : invite.code)
                saved.forgetLock(invite, seat: player.seat, closed: closed)
                if closed { saved.leave(key.invite) }
                else { saved.tell(LastRoom.readFailed) }
                let removed = LastRoom.forget(link)
                if !key.forget(closed: closed) || !removed { saved.tell(LastRoom.writeFailed) }
            case .ping: send("ping")
            case .replaceCode(let reply):
                ticket?.replaceCode(reply.seat, with: reply.code)
                saveCoach()
            case .post(let action):
                if case .newCode(let seat) = action {
                    ticket?.replaceCode(seat, with: nil)
                    saveCoach()
                }
                if let data = try? JSONEncoder().encode(action) { send(String(decoding: data, as: UTF8.self)) }
            case .send(let message):
                if let data = try? JSONEncoder().encode(message) { send(String(decoding: data, as: UTF8.self)) }
            }
        }
        schedule()
    }

    private func schedule() {
        var delay = player.wakeAt.map { $0 - now }
        if player.hasMatch && !player.matchEnded && !left {
            delay = min(delay ?? 60, LiveSeat.matchEnd.timeIntervalSinceNow)
        }
        if let delay {
            let delay = max(0, delay)
            timer = Task { [weak self] in
                try? await Task.sleep(for: .seconds(delay))
                if !Task.isCancelled { self?.handle(.tick) }
            }
        }
    }

    private func send(_ text: String) {
        guard let socket else { return }
        socket.send(.string(text)) { [weak self] error in
            guard error != nil else { return }
            Task { @MainActor in self?.lost(socket, socket.closeCode.rawValue) }
        }
    }

    private func receive(_ task: URLSessionWebSocketTask) {
        guard task === socket else { return }
        task.receive { [weak self] result in
            Task { @MainActor in
                guard let self, task === self.socket else { return }
                // The delegate gets the close code, even if receive failed first.
                guard case .success(let frame) = result else { return }
                if case .string(let text) = frame {
                    if let event = self.player.event(text) { self.handle(event) }
                } else { self.handle(.unreadable) }
                self.receive(task)
            }
        }
    }

    private func lost(_ task: URLSessionTask, _ code: Int) {
        if task === socket { handle(.lost(code)) }
    }

    nonisolated func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                                newRequest request: URLRequest, completionHandler: @escaping @Sendable (URLRequest?) -> Void) {
        completionHandler(nil)
    }

    nonisolated func urlSession(_ session: URLSession, webSocketTask task: URLSessionWebSocketTask, didOpenWithProtocol protocolName: String?) {
        Task { @MainActor in
            guard task === socket, task.currentRequest?.url == key.invite.socket else { return }
            handle(.opened)
            receive(task)
        }
    }

    nonisolated func urlSession(_ session: URLSession, webSocketTask task: URLSessionWebSocketTask,
                                didCloseWith closeCode: URLSessionWebSocketTask.CloseCode, reason: Data?) {
        Task { @MainActor in lost(task, closeCode.rawValue) }
    }

    nonisolated func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        // A room that is gone may answer 404 instead of opening a line. No later try can help.
        let gone = (task.response as? HTTPURLResponse)?.statusCode == 404
        let code = gone ? 4004 : (task as? URLSessionWebSocketTask)?.closeCode.rawValue ?? 0
        Task { @MainActor in lost(task, code) }
    }
}

extension Locked: SessionItem {}

extension SavedSessions {
    convenience init(site: RoomSite) {
        self.init(site: site, item: Locked(name: "saved sessions " + site.origin),
                  waitingItem: Locked(name: "waiting session " + site.origin), activeItem: RoomLine.coachKey)
    }
}
