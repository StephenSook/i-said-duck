import Foundation

public struct Invite: Sendable {
    public enum Fault: String, Error {
        case closed = "Rooms are not open yet."
        case host = "That link goes to another site. Ask the coach for a player link."
        case link = "Paste the player link or both codes from your coach."
        case practice = "That is a practice code. Ask the coach for a live room code."
    }

    public let socket: URL
    let site: URL?
    let room: String
    public let code: String

    public init(_ text: String, site: String, local: Bool) throws(Fault) {
        guard local || !site.isEmpty else { throw .closed }
        let link = text.trimmingCharacters(in: .whitespacesAndNewlines)
        let pieces = link.split(separator: "#", maxSplits: 1, omittingEmptySubsequences: false)
        let page: String
        if pieces.count == 2, !pieces[0].isEmpty {
            page = String(pieces[0])
        } else {
            guard !site.isEmpty, let base = URL(string: site) else { throw .closed }
            page = base.appending(path: "play").absoluteString
        }
        guard let parts = URLComponents(string: page), let scheme = parts.scheme?.lowercased(),
              ["https", "http"].contains(scheme), let host = parts.host?.lowercased(), !host.isEmpty,
              // A port too large for Int also gives nil. Only an omitted port can use the default.
              parts.rangeOfPort == nil || (1...65535).contains(parts.port ?? 0),
              parts.user == nil, parts.password == nil, parts.percentEncodedPath == "/play",
              parts.percentEncodedQuery == nil || parts.percentEncodedQuery == "via=nfc" else { throw .link }

        let origin = URLComponents(string: site)
        let trusted = scheme == "https" && origin?.scheme == "https" &&
            host == origin?.host?.lowercased() && (parts.port ?? 443) == (origin?.port ?? 443)
        guard trusted || (local && Self.localHost(host)) else { throw .host }
        let fragment = pieces[pieces.count - 1].trimmingCharacters(in: .whitespacesAndNewlines)
        // A dash can also be part of either code. Read both at their full length.
        guard let pair = fragment.wholeMatch(of: #/([A-Za-z0-9_-]{22})(?:\.|\s+|\s*-\s*)([A-Za-z0-9_-]{22})/#) else {
            if fragment.wholeMatch(of: #/[A-Za-z0-9_-]{5}(?:\.|[-\s]+)[A-Za-z0-9_]{4}/#) != nil { throw .practice }
            throw .link
        }
        // Build a fresh URL from the checked authority. The seat code travels only in hello.
        var endpoint = URLComponents()
        endpoint.scheme = scheme == "https" ? "wss" : "ws"
        endpoint.host = host
        endpoint.port = parts.port
        endpoint.path = "/api/rooms/\(pair.1)/socket"
        guard let url = endpoint.url else { throw .link }
        socket = url
        room = String(pair.1)
        endpoint.scheme = scheme
        endpoint.path = "/"
        guard let site = endpoint.url else { throw .link }
        self.site = trusted ? site : nil
        code = String(pair.2)
    }

    private static func localHost(_ host: String) -> Bool {
        if ["localhost", "[::1]"].contains(host) { return true }
        let parts = host.split(separator: ".", omittingEmptySubsequences: false)
        let bytes = parts.compactMap { UInt8($0) }
        guard parts.count == 4, bytes.count == 4, bytes.map(String.init).joined(separator: ".") == host else { return false }
        return bytes[0] == 127 || bytes[0] == 10 || (bytes[0] == 192 && bytes[1] == 168)
            || (bytes[0] == 172 && (16...31).contains(bytes[1]))
    }
}

extension Invite: CustomStringConvertible, CustomDebugStringConvertible {
    public var description: String { "Player invite" }
    public var debugDescription: String { description }
}

extension RoomSite {
    // The local exception is only for a pasted or scanned development link.
    public func universalLink(_ url: URL) throws(Invite.Fault) -> Invite {
        guard url.scheme != nil else { throw .link }
        return try Invite(url.absoluteString, site: origin, local: false)
    }
}

/// One Keychain item per room. Version 0.1.6 stored just the first row.
public struct SeatKeys: CustomStringConvertible {
    public var description: String { "Room seats" }
    public private(set) var rows: [[String]] = []

    public init(_ data: Data?) throws {
        guard let data else { return }
        let decoder = JSONDecoder()
        if let old = try? decoder.decode([String].self, from: data) { rows = [old] }
        else if let list = try? decoder.decode([[String]].self, from: data) { rows = list }
        else { throw CocoaError(.fileReadCorruptFile) }
        // Old entries have no seat number. Keep them until their own invite is used or refused.
        let old = rows.filter { $0.count == 2 }.count
        guard !rows.isEmpty, old <= 5, rows.count - old <= 5, rows.allSatisfy({ row in
            (2...4).contains(row.count) && (row.count < 4 || Bool(row[3]) != nil)
                && row.allSatisfy { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
        }) else { throw CocoaError(.fileReadCorruptFile) }
    }

    public func row(_ code: String) -> [String]? { rows.first { $0.first == code } }
    public mutating func remove(_ code: String) { rows.removeAll { $0.first == code } }

    public func matchSource(_ code: String) -> Bool? {
        row(code)?.dropFirst(3).first.flatMap { Bool($0) }
    }

    public mutating func set(_ code: String, token: String, packed: Seat?, seat: Seat? = nil, match: Bool? = nil) {
        remove(code)
        var row = [code, token]
        if let seat = seat ?? packed {
            let number = String(seat.rawValue)
            // Only a plain number lets the app restore a map packed on the phone.
            let marker = "seat-" + number
            rows.removeAll { $0.count >= 3 && ($0[2] == number || $0[2] == marker) }
            row.append(packed == seat ? number : marker)
            if let match { row.append(String(match)) }
        }
        rows.append(row)
    }
}
