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

    public init(_ ticket: CoachTicket, savedAt: Date = .now) {
        self.ticket = ticket.record(match: ticket.hasMatch)
        self.savedAt = savedAt
    }

    public func isFresh(at now: Date = .now) -> Bool {
        now.timeIntervalSince(savedAt) >= 0 && now.timeIntervalSince(savedAt) < 86_400
    }
}

@MainActor @Observable public final class CoachSession: CustomStringConvertible {
    nonisolated public var description: String { "Coach session" }
    private let origin: URL
    private var ticket: CoachTicket?
    public private(set) var waiting: WaitingSession?
    public private(set) var shouldClearWaiting = false
    public private(set) var receipt: SessionReceipt?
    public private(set) var note = ""
    public private(set) var gone = false
    public var stored = true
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
        self.waiting = waiting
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

    /// Without the ticket on this phone, a lost reply would leave a link nobody can delete. So nothing is sent.
    func notSent() {
        pending = nil
        note = "This phone could not keep the delete key, so we did not save it. Try again."
    }

    func receive(_ status: Int, json: Bool, body: Data = Data()) {
        guard let action = pending else { return }
        pending = nil
        if action == .remove {
            if status == 204 || (json && status == 404) {
                receipt = nil
                gone = true
            } else { note = "The link may still work. Try deleting it again." }
            return
        }
        // An earlier try may have saved the room before the files went off. The other 410 says the session was deleted.
        let off = action == .save && status == 410 && json
            && String(decoding: body, as: UTF8.self).contains("The match files are switched off.")
        // 408 and 429 only ask us to wait. The room may still be saved later.
        if action == .save && (400...499).contains(status) && ![408, 429].contains(status) && !off && json {
            ticket = nil
            waiting = nil
            shouldClearWaiting = true
        }
        if status == 0 { note = "Check your connection." }
        else if status == -1 { note = "The room server took too long to answer." }
        else if !json { note = "There is no room server here." }
        else if off { note = "The match files are switched off. Try again later." }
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
        if action == .save, let beforeSave, !beforeSave() { return notSent() }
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
