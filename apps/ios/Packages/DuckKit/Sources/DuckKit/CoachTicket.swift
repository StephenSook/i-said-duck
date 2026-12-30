import Foundation

public struct CoachTicket: Sendable, CustomStringConvertible {
    public var description: String { "Coach ticket" }
    public let invite: Invite
    public let saved: [String]
    public var token: String { saved[2] }
    public var hasMatch: Bool { saved[3] == "match" }

    public var screenLink: URL? {
        guard saved.count == 10, let base = invite.site?.appending(path: "screen") else { return nil }
        return URL(string: "\(base.absoluteString)#\(invite.room).\(saved[9])")
    }

    public func record(match: Bool) -> [String] {
        var result = saved
        if match { result[3] = "match" }
        return result
    }

    public init(saved: [String], site: RoomSite) throws {
        guard saved.count == 9 || saved.count == 10 else { throw Invite.Fault.link }
        let codes = [saved[1], saved[2]] + Array(saved[4...])
        guard saved[0] == site.origin, !site.origin.isEmpty,
              Set(codes).count == codes.count,
              codes.allSatisfy({ $0.wholeMatch(of: #/[a-zA-Z0-9_-]{22}/#) != nil }),
              let base = URL(string: site.origin)?.appending(path: "play"),
              let url = URL(string: "\(base.absoluteString)#\(saved[1]).\(saved[4])"),
              let first = try? site.universalLink(url)
        else { throw Invite.Fault.link }
        self.invite = first
        self.saved = saved
    }

    public func link(_ place: ServerMsg.Place) -> URL? {
        guard !place.joined, let code = place.code, code == saved[3 + place.seat.rawValue],
              code.wholeMatch(of: #/[a-zA-Z0-9_-]{22}/#) != nil else { return nil }
        guard let base = invite.site?.appending(path: "play") else { return nil }
        return URL(string: "\(base.absoluteString)#\(invite.room).\(code)")
    }

    static func created(_ data: Data, site: RoomSite) throws -> Self {
        struct Created: Decodable {
            let roomId, coachToken, screenCode: String
            let seatCodes: [String]
        }
        let reply = try JSONDecoder().decode(Created.self, from: data)
        let values = [reply.roomId, reply.coachToken, reply.screenCode] + reply.seatCodes
        guard Set(values).count == 8, values.allSatisfy({ $0.wholeMatch(of: #/[a-zA-Z0-9_-]{22}/#) != nil })
        else { throw Invite.Fault.link }
        return try Self(saved: [site.origin, reply.roomId, reply.coachToken, "new"] + reply.seatCodes + [reply.screenCode], site: site)
    }

    public static func open(at site: RoomSite) async throws -> Self {
        guard !site.origin.isEmpty, let url = URL(string: site.origin)?.appending(path: "api/rooms")
        else { throw Invite.Fault.closed }
        var request = SeasonFile(url).request
        request.httpMethod = "POST"
        let session = URLSession(configuration: SeasonConnection.configuration)
        defer { session.invalidateAndCancel() }
        let (data, response) = try await session.data(for: request, delegate: SeasonConnection())
        guard let http = response as? HTTPURLResponse, http.url == url, data.count <= 8192 else { throw Invite.Fault.link }
        guard http.statusCode == 201 else { throw try JSONDecoder().decode(Refusal.self, from: data) }
        return try created(data, site: site)
    }
}
