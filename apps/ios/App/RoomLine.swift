import DuckKit
import Foundation
import Observation
import Security

/// The account names the server and room. Keep the one-use code inside the protected value too.
private struct SeatKey {
    let invite: Invite
    var item: Locked { Locked(name: invite.socket.absoluteString) }

    func load() throws -> (token: String, packedSeat: Seat?)? {
        guard let pair = try item.read() else { return nil }
        guard (2...3).contains(pair.count), !pair.contains(where: { $0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty })
        else { throw CocoaError(.fileReadCorruptFile) }
        guard pair[0] == invite.code else { return nil }
        return (pair[1], pair.dropFirst(2).first.flatMap { Int($0) }.flatMap(Seat.init(rawValue:)))
    }

    func save(_ token: String, packedSeat: Seat?) -> Bool {
        item.write([invite.code, token] + (packedSeat.map { [String($0.rawValue)] } ?? []))
    }
    func forget() -> Bool { item.remove() }
}

/// The link of the last room with a seat on this phone. It holds a seat code, so it stays in the keychain too.
enum LastRoom {
    private static let item = Locked(name: "last room")
    static let readFailed = "Could not restore your seat. Ask the coach for a new link."
    static let writeFailed = "Could not change your saved seat."
    @MainActor static let writes = SeatWrites()

    @MainActor static func clear(_ saved: SavedPlay) {
        writes.cancelAll()
        if !Locked.removeRooms() { saved.tell(writeFailed) }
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
    fileprivate static func token(for key: SeatKey, link: String, saved: SavedPlay) throws -> (token: String, packedSeat: Seat?)? {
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

    static func removeRooms() -> Bool {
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
            guard let name = item[kSecAttrAccount as String] as? String else { continue }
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
        if !player.coaching { saved.leave(key.invite) }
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
            player = saved.resume(invite, token: restored?.token)
        } catch {
            maps = LiveMaps(content: content, invite: invite)
            saved.tell(LastRoom.readFailed)
            player = LiveSeat(code: invite.code)
        }
        super.init()
    }

    private static let coachKey = Locked(name: "online coach")
    private(set) var ticket: CoachTicket?
    private(set) var finishedSession: CoachSession?

    static func previousCoach(site: RoomSite) throws -> CoachTicket? {
        guard let record = try coachKey.read() else { return nil }
        return try CoachTicket(saved: record, site: site)
    }

    init(coach: CoachTicket, saved: SavedPlay, content: Content) {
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

    private func saveCoach() {
        if let ticket, !Self.coachKey.write(ticket.record(match: player.hasMatch)) {
            saved.tell("Could not save this room. Keep the app open.")
        }
    }

    private var seatToken: String?

    private func saveSeat(_ token: String) {
        LastRoom.writes.save(invite.socket, saved: saved) { [key, link, packedSeat = maps.packedSeat] latest in
            key.save(token, packedSeat: packedSeat) && (!latest || LastRoom.save(link))
        }
    }

    private func sync() {
        let previous = maps.packedSeat
        if let line = maps.sync(&player, saved: saved) { LastCardFile.save(line) }
        if !left, previous != maps.packedSeat, let seatToken { saveSeat(seatToken) }
    }

    func handle(_ event: LiveSeat.Event) {
        defer { roundAlerts.update(left ? nil : player.drawingID) }
        timer?.cancel()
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
        let hadMatch = player.hasMatch
        let effects = player.step(event, at: now)
        if player.hasMatch && !hadMatch && !player.matchEnded { saveCoach() }
        switch event {
        case .coachView, .submit(.lock), .submit(.reason), .message(.view), .message(.refused):
            sync()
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
                if player.status == .finished, let ticket { finishedSession = CoachSession(ticket) }
                ticket = nil
                if !Self.coachKey.remove() { saved.tell("Could not remove the saved room.") }
            case .forget:
                seatToken = nil
                LastRoom.writes.forget(invite.socket)
                saved.forgetLock(invite, seat: player.seat, closed: player.fault?.field != "token")
                if player.fault?.field == "token" { saved.tell(LastRoom.readFailed) }
                saved.leave(key.invite)
                let removed = LastRoom.forget(link)
                if !key.forget() || !removed { saved.tell(LastRoom.writeFailed) }
            case .ping: send("ping")
            case .post(let action):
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

/// Keep receipts apart from the short-lived ticket, even when the next room opens.
@MainActor @Observable final class SavedSessions {
    private let item: Locked
    private let waitingItem: Locked
    private(set) var pages: [CoachSession] = []
    private(set) var waiting: CoachSession?
    /// The last try. A refusal takes the button away, and the reason must stay.
    private(set) var tried: CoachSession?
    private(set) var unreadable = false
    var hasSessions: Bool { !pages.isEmpty || waiting != nil }

    init(site: RoomSite) {
        item = Locked(name: "saved sessions " + site.origin)
        waitingItem = Locked(name: "waiting session " + site.origin)
        do {
            if let data = try item.readData() {
                let receipts = try JSONDecoder().decode([SessionReceipt].self, from: data)
                pages = receipts.compactMap { CoachSession($0, site: site) }
                unreadable = pages.count != receipts.count
            }
        } catch { unreadable = true }
        do {
            if let data = try waitingItem.readData() {
                let record = try JSONDecoder().decode(WaitingSession.self, from: data)
                if record.isFresh() {
                    waiting = CoachSession(record, site: site)
                    if waiting == nil { unreadable = true }
                } else if !waitingItem.remove() { unreadable = true }
            }
        } catch { unreadable = true }
    }

    /// Forget rooms already took it out of the keychain. A save on its way may still answer, but it cannot come back here.
    func forgetWaiting() { waiting = nil; tried = nil }

    func storeWaiting(_ page: CoachSession) -> Bool {
        guard let record = page.waiting else { return false }
        guard waitingItem.write(record) else { return false }
        waiting = page
        return true
    }

    func retryPending() async {
        guard let page = waiting else { return }
        if page.receipt != nil {
            _ = update(page)
            return
        }
        tried = page
        await page.send(.save, beforeSave: { self.storeWaiting(page) })
        if page.receipt != nil || page.shouldClearWaiting { _ = update(page) }
    }

    func update(_ page: CoachSession) -> Bool {
        pages.removeAll { $0 === page || $0.link == page.link }
        if page.receipt != nil { pages.insert(page, at: 0) }
        if page.shouldClearWaiting && page.receipt == nil {
            guard waiting === page else { return true }
            let removed = waitingItem.remove()
            if removed { waiting = nil }
            return removed
        }
        guard !unreadable else { return false }
        let stored = pages.isEmpty ? item.remove() : item.write(pages.compactMap(\.receipt))
        guard stored, page.shouldClearWaiting, waiting === page else { return stored }
        let removed = waitingItem.remove()
        if removed { waiting = nil }
        return removed
    }
}
