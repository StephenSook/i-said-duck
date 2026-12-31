import Foundation

public struct Invite: Sendable {
    public enum Fault: String, Error {
        case closed = "Rooms are not open yet."
        case host = "That link goes to another site. Ask the coach for a player link."
        case link = "Paste the whole player link from your coach."
    }

    public let socket: URL
    let site: URL?
    let room: String
    public let code: String

    public init(_ text: String, site: String, local: Bool) throws(Fault) {
        guard local || !site.isEmpty else { throw .closed }
        let link = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let parts = URLComponents(string: link), let scheme = parts.scheme?.lowercased(),
              ["https", "http"].contains(scheme), let host = parts.host?.lowercased(), !host.isEmpty,
              // A port too large for Int also gives nil. Only an omitted port can use the default.
              parts.rangeOfPort == nil || (1...65535).contains(parts.port ?? 0),
              parts.user == nil, parts.password == nil, parts.query == nil, parts.percentEncodedPath == "/play",
              let fragment = parts.percentEncodedFragment else { throw .link }
        let pair = fragment.split(separator: ".", omittingEmptySubsequences: false)
        guard pair.count == 2, pair.allSatisfy({ $0.count == 22 && $0.allSatisfy {
            $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "-" || $0 == "_")
        } }) else { throw .link }

        let origin = URLComponents(string: site)
        let trusted = scheme == "https" && origin?.scheme == "https" &&
            host == origin?.host?.lowercased() && (parts.port ?? 443) == (origin?.port ?? 443)
        guard trusted || (local && Self.localHost(host)) else { throw .host }
        // Build a fresh URL from the checked authority. The seat code travels only in hello.
        var endpoint = URLComponents()
        endpoint.scheme = scheme == "https" ? "wss" : "ws"
        endpoint.host = host
        endpoint.port = parts.port
        endpoint.path = "/api/rooms/\(pair[0])/socket"
        guard let url = endpoint.url else { throw .link }
        socket = url
        room = String(pair[0])
        endpoint.scheme = scheme
        endpoint.path = "/"
        guard let site = endpoint.url else { throw .link }
        self.site = trusted ? site : nil
        code = String(pair[1])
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
        try Invite(url.absoluteString, site: origin, local: false)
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
            (2...3).contains(row.count) && row.allSatisfy { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
        }) else { throw CocoaError(.fileReadCorruptFile) }
    }

    public func row(_ code: String) -> [String]? { rows.first { $0.first == code } }
    public mutating func remove(_ code: String) { rows.removeAll { $0.first == code } }

    public mutating func set(_ code: String, token: String, packed: Seat?, seat: Seat? = nil) {
        remove(code)
        var row = [code, token]
        if let seat = seat ?? packed {
            let number = String(seat.rawValue)
            // Only a plain number lets the app restore a map packed on the phone.
            let marker = "seat-" + number
            rows.removeAll { $0.count == 3 && ($0[2] == number || $0[2] == marker) }
            row.append(packed == seat ? number : marker)
        }
        rows.append(row)
    }
}
