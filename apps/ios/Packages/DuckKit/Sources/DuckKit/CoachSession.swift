import Foundation
import Observation

/// A receipt outlives its room. Never restore a delete key for a different site.
public struct SessionReceipt: Codable, Sendable, CustomStringConvertible {
    fileprivate let origin, id, deleteKey: String
    let savedAt: Date
    public var description: String { "Saved session" }

    fileprivate var valid: Bool {
        id != deleteKey && [id, deleteKey].allSatisfy { $0.wholeMatch(of: #/[a-zA-Z0-9_-]{22}/#) != nil }
    }
}

public struct WaitingSession: Codable, Sendable, CustomStringConvertible, CustomDebugStringConvertible {
    fileprivate let ticket: [String]
    public let savedAt: Date
    public var description: String { "Waiting session" }
    public var debugDescription: String { "Waiting session" }

    public let unsent: Bool?

    public init(_ ticket: CoachTicket, savedAt: Date = .now, unsent: Bool = false) {
        self.unsent = unsent ? true : nil
        self.ticket = ticket.record(match: ticket.hasMatch)
        self.savedAt = savedAt
    }

    public func isFresh(at now: Date = .now) -> Bool {
        now.timeIntervalSince(savedAt) < 86_400
    }
}

@MainActor @Observable public final class CoachSession: CustomStringConvertible, Identifiable {
    nonisolated public var description: String { "Coach session" }
    private let origin: URL
    private var ticket: CoachTicket?
    private var triedBefore = false
    fileprivate private(set) var lostReply = false
    public private(set) var waiting: WaitingSession?
    public private(set) var shouldClearWaiting = false
    public private(set) var receipt: SessionReceipt?
    public private(set) var note = ""
    public private(set) var gone = false
    public var stored = true
    public private(set) var discarded = false
    public var screenLink: URL? { ticket?.screenLink }
    public var link: URL? {
        guard let receipt else { return nil }
        return URL(string: origin.appending(path: "saved").absoluteString + "#" + receipt.id)
    }

    /// A list of links looks the same on every line. The time tells them apart.
    public var name: String { receipt.map { "Saved " + sessionTime($0.savedAt) } ?? "" }

    public init(_ ticket: CoachTicket) {
        origin = ticket.invite.site! // CoachTicket requires a trusted universal link.
        self.ticket = ticket
    }

    public init?(_ waiting: WaitingSession, site: RoomSite, now: Date = .now) {
        guard waiting.isFresh(at: now),
              let ticket = try? CoachTicket(saved: waiting.ticket, site: site) else { return nil }
        origin = ticket.invite.site!
        self.ticket = ticket
        if waiting.unsent != true {
            self.waiting = waiting
            triedBefore = true
        }
    }

    public init?(_ receipt: SessionReceipt, site: RoomSite) {
        guard let base = URL(string: site.origin), !site.origin.isEmpty,
              site.origin == receipt.origin, receipt.valid else { return nil }
        origin = base
        self.receipt = receipt
    }

    public enum Action { case save, open, remove }
    private var pending: Action?
    public var busy: Bool { pending != nil }

    func save() -> URLRequest? {
        guard let ticket, !busy else { return nil }
        lostReply = false
        waiting = waiting ?? WaitingSession(ticket)
        shouldClearWaiting = false
        var post = request(.save, "POST", key: ticket.token)
        post.setValue("application/json", forHTTPHeaderField: "Content-Type")
        post.httpBody = Data(#"{"roomId":"\#(ticket.invite.room)"}"#.utf8)
        return post
    }

    func open() -> URLRequest? {
        guard receipt != nil, !busy else { return nil }
        return request(.open, "GET")
    }

    func remove() -> URLRequest? {
        guard let receipt, !busy else { return nil }
        return request(.remove, "DELETE", key: receipt.deleteKey)
    }

    private func request(_ action: Action, _ method: String, key: String? = nil) -> URLRequest {
        pending = action
        note = ""
        var url = origin.appending(path: "api/sessions")
        if let receipt { url.append(component: receipt.id) }
        var request = SeasonFile(url).request
        request.timeoutInterval = 5
        request.httpMethod = method
        if let key { request.setValue("Bearer " + key, forHTTPHeaderField: "Authorization") }
        return request
    }

    fileprivate static let retryStorageFailed = "This phone could not keep the delete key. An earlier try may still have saved this room. Try again."

    func notSent(full: Bool = false, earlier: Bool = false) {
        guard pending == .save else { return }
        pending = nil
        if !triedBefore { waiting = nil }
        if full { note = "Four rooms still wait for an answer. Try those again first." }
        else if triedBefore || earlier {
            note = Self.retryStorageFailed
        } else {
            note = "This phone could not keep the delete key, so we did not save it. Try again."
        }
    }

    fileprivate func forgetWaiting() {
        discarded = true
        if pending == .save { pending = nil }
        ticket = nil
        waiting = nil
    }

    func receive(_ status: Int, json: Bool, body: Data = Data()) {
        guard let action = pending else { return }
        pending = nil
        if action == .save { triedBefore = true }
        if action == .remove {
            if status == 204 || (json && status == 404) {
                receipt = nil
                gone = true
            } else { note = "The link may still work. Try deleting it again." }
            return
        }
        // An earlier try may have saved the room before the files went off. The other 410 says the session was deleted.
        let off = action == .save && status == 410 && json
            && String(decoding: body, as: UTF8.self).contains("The match files are closed now.")
        // 408 and 429 only ask us to wait. The room may still be saved later.
        if action == .save && (400...499).contains(status) && ![408, 429].contains(status) && !off && json {
            ticket = nil
            waiting = nil
            shouldClearWaiting = true
        }
        if status == 0 { note = "Check your connection." }
        else if status == -1 { note = "The room server took too long to answer." }
        else if !json { note = "There is no room server here." }
        else if off { note = "The match files are closed now. Try again later." }
        else if status == 404 { note = "This session is missing or was deleted." }
        else if !(200...299).contains(status) { note = "The room server could not do that. Try again." }
        else if action == .open { return }
        else if let data = try? JSONDecoder().decode([String: String].self, from: body), data.count == 2,
                let id = data["id"], let key = data["deleteKey"], let ticket,
                !ticket.saved.contains(id), !ticket.saved.contains(key),
                case let saved = SessionReceipt(origin: ticket.saved[0], id: id, deleteKey: key, savedAt: .now), saved.valid {
            receipt = saved
            self.ticket = nil
            waiting = nil
            shouldClearWaiting = true
            return
        } else { note = "We could not read the room server reply." }
        if action == .save && (status <= 0 || status >= 500 || (200...299).contains(status)) {
            lostReply = true
            note += " The link may still work. Try again."
        }
    }

    public func send(_ action: Action, beforeSave: (() -> Bool)? = nil) async {
        let next = switch action {
        case .save: save()
        case .open: open()
        case .remove: remove()
        }
        guard let next else { return }
        if action == .save {
            guard let beforeSave else { return notSent() }
            if !beforeSave() { return notSent() }
        }
        let config = SeasonConnection.configuration
        config.timeoutIntervalForResource = 5
        let session = URLSession(configuration: config)
        defer { session.invalidateAndCancel() }
        do {
            let (bytes, response) = try await session.bytes(for: next, delegate: SeasonConnection())
            guard let http = response as? HTTPURLResponse, response.url == next.url else { throw URLError(.badServerResponse) }
            let json = http.mimeType == "application/json"
            var body = Data()
            if action == .save && json && ((200...299).contains(http.statusCode) || http.statusCode == 410) {
                for try await byte in bytes {
                    guard body.count < 8192 else { throw URLError(.dataLengthExceedsMaximum) }
                    body.append(byte)
                }
            }
            receive(http.statusCode, json: json, body: body)
        } catch { receive((error as? URLError)?.code == .timedOut ? -1 : 0, json: false) }
    }
}

func sessionTime(_ date: Date, in zone: TimeZone = .current) -> String {
    let clock = DateFormatter()
    clock.locale = Locale(identifier: "en_US_POSIX")
    clock.timeZone = zone
    clock.dateFormat = "MMM d, h:mm a"
    return clock.string(from: date)
}

public protocol SessionItem {
    func readData() throws -> Data?
    func write(_ words: some Encodable) -> Bool
    func remove() -> Bool
}

/// Keep receipts apart from the short-lived ticket, even when the next room opens.
@MainActor @Observable public final class SavedSessions {
    private let item: any SessionItem
    private let waitingItem: any SessionItem
    private let activeItem: (any SessionItem)?
    // Keep the original record even after the page gets a receipt, until the write succeeds.
    private typealias Entry = (page: CoachSession, record: WaitingSession)
    private var entries: [Entry] = []
    private var receiptsUnreadable = false
    private var waitingUnreadable = false
    public private(set) var pages: [CoachSession] = []
    public private(set) var reason = ""
    private var retrying = false
    public var waiting: [CoachSession] { entries.filter { $0.record.unsent != true }.map(\.page) }
    public var finished: [CoachSession] { entries.filter { $0.record.unsent == true && $0.record.isFresh() }.map(\.page) }

    public func label(_ page: CoachSession) -> String {
        guard let entry = entries.first(where: { $0.page === page }) else { return "" }
        return "Room opened " + sessionTime(entry.record.savedAt)
    }

    public func keepFinished(_ ticket: CoachTicket) -> CoachSession {
        expire()
        if let existing = entries.first(where: { $0.record.ticket[1] == ticket.invite.room }) { return existing.page }
        let page = CoachSession(ticket)
        let record = WaitingSession(ticket, savedAt: ticket.notes.opened, unsent: true)
        let next = entries + [(page, record)]
        page.stored = record.isFresh() && !waitingUnreadable && write(next)
        if page.stored { entries = next }
        return page
    }

    public func discard(_ page: CoachSession) {
        guard finished.contains(where: { $0 === page }), !page.busy else { return }
        let next = entries.filter { $0.page !== page }
        guard !waitingUnreadable && removeDuplicate() && write(next) else { reason = "Could not forget this room."; return }
        entries = next
        page.forgetWaiting()
    }
    public var busy: Bool { retrying || waiting.contains { $0.busy } }
    public var unreadable: Bool { receiptsUnreadable || waitingUnreadable }
    public var hasSessions: Bool { !pages.isEmpty || !entries.isEmpty }

    public init(site: RoomSite, item: any SessionItem, waitingItem: any SessionItem, activeItem: (any SessionItem)? = nil) {
        self.activeItem = activeItem
        self.item = item
        self.waitingItem = waitingItem
        let decoder = JSONDecoder()
        do {
            if let data = try item.readData() {
                let receipts = try decoder.decode([SessionReceipt].self, from: data)
                pages = receipts.compactMap { CoachSession($0, site: site) }
                receiptsUnreadable = pages.count != receipts.count
            }
        } catch { receiptsUnreadable = true }
        do {
            guard let data = try waitingItem.readData() else { return }
            let records = try (try? decoder.decode([WaitingSession].self, from: data))
                ?? [decoder.decode(WaitingSession.self, from: data)]
            let now = Date.now
            for record in records where record.isFresh(at: now) {
                guard let page = CoachSession(record, site: site, now: now) else {
                    waitingUnreadable = true
                    return
                }
                entries.append((page, record))
            }
            if !removeDuplicate() { reason = "Could not remove the saved room." }
            if records.count != entries.count { waitingUnreadable = !write(entries) }
        } catch { waitingUnreadable = true }
    }

    public func containsRoom(_ room: String) -> Bool {
        entries.contains { $0.record.ticket[1] == room }
    }

    private func removeDuplicate() -> Bool {
        guard let activeItem, !entries.isEmpty else { return true }
        do {
            guard let data = try activeItem.readData() else { return true }
            let active = try JSONDecoder().decode([String].self, from: data)
            return active.count < 2 || !containsRoom(active[1]) || activeItem.remove()
        } catch { return false }
    }

    private func write(_ next: [Entry]) -> Bool {
        next.isEmpty ? waitingItem.remove() : waitingItem.write(next.map(\.record))
    }

    public func forgetWaiting() {
        for entry in entries where entry.page.receipt == nil { entry.page.forgetWaiting() }
        entries.removeAll { $0.page.receipt == nil }
        reason = ""
        waitingUnreadable = !write(entries)
    }

    private func expire() {
        let fresh = entries.filter { $0.record.isFresh() }
        guard fresh.count != entries.count, !waitingUnreadable else { return }
        entries = fresh
        if !write(fresh) { waitingUnreadable = true }
    }

    func storeWaiting(_ page: CoachSession) -> Bool {
        expire()
        guard !waitingUnreadable, let record = page.waiting, record.isFresh() else { return false }
        var next = entries
        if let spot = entries.firstIndex(where: { $0.record.ticket[1] == record.ticket[1] }) {
            // The coach can come back to a room that already waits here. This page then takes the older one's place.
            guard next[spot].page === page || !next[spot].page.busy else {
                page.notSent(earlier: true)
                return false
            }
            if next[spot].record.unsent == true {
                guard waiting.count < 4 else { page.notSent(full: true); return false }
                next[spot].record = record
            }
            next[spot].page = page
        } else {
            guard waiting.count < 4 else {
                page.notSent(full: true)
                return false
            }
            next.append((page, record))
        }
        guard write(next) else { return false }
        entries = next
        return true
    }

    public func send(_ action: CoachSession.Action, on page: CoachSession) async {
        await page.send(action, beforeSave: { self.storeWaiting(page) })
        // A lost reply can strand the delete key when the room expires. Repeat the same save once.
        if action == .save, page.waiting != nil, waiting.contains(where: { $0 === page }),
           !page.busy, page.lostReply {
            await page.send(.save, beforeSave: { self.storeWaiting(page) })
        }
        if page.gone || (action == .save && page.shouldClearWaiting) {
            page.stored = update(page)
        }
    }

    public func retryPending() async {
        await retryPending { page in
            await page.send(.save, beforeSave: { self.storeWaiting(page) })
        }
    }

    func retryPending(_ attempt: (CoachSession) async -> Void) async {
        guard !busy else { return }
        expire()
        retrying = true
        defer { retrying = false }
        reason = ""
        var notes: [String] = []
        for page in waiting {
            guard entries.contains(where: { $0.page === page }) else { continue }
            if !page.shouldClearWaiting { await attempt(page) }
            guard entries.contains(where: { $0.page === page }) else { continue }
            if page.shouldClearWaiting { page.stored = update(page) }
            let note = page.stored || !page.note.isEmpty ? page.note : CoachSession.retryStorageFailed
            if !note.isEmpty && !notes.contains(note) { notes.append(note) }
            reason = notes.joined(separator: " ")
        }
    }

    func update(_ page: CoachSession) -> Bool {
        let writingReceipts = page.gone || page.receipt != nil
        if writingReceipts {
            pages.removeAll { $0 === page || $0.link == page.link }
            if page.receipt != nil { pages.insert(page, at: 0) }
            guard !receiptsUnreadable,
                  pages.isEmpty ? item.remove() : item.write(pages.compactMap(\.receipt)) else { return false }
            for saved in pages { saved.stored = true }
        }
        let next = entries.filter { entry in
            if entry.page === page && page.shouldClearWaiting { return false }
            return !writingReceipts || !pages.contains { $0 === entry.page }
        }
        guard next.count != entries.count else { return true }
        guard !waitingUnreadable, write(next) else { return false }
        entries = next
        return true
    }
}
