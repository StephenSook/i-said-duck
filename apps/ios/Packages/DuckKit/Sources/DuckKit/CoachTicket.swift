import Foundation

public struct CoachTicket: Sendable, CustomStringConvertible {
    public var description: String { "Coach ticket" }
    public let invite: Invite
    public let saved: [String]
    public var token: String { saved[2] }
    public var hasMatch: Bool { saved[3] == "match" }

    public struct Draft: Codable, Sendable {
        public let round, scene, words: String
        private let answers: [String]
        fileprivate var madeUp = true
        private enum CodingKeys: CodingKey { case round, scene, words, answers }
        public var goals: [Goal] { answers.compactMap(Goal.init(rawValue:)) }

        public init(_ round: Round, words: String, goals: [Goal]) {
            self.round = round.id
            scene = round.scene.id
            madeUp = round.scene.madeUp
            self.words = words
            answers = goals.map(\.rawValue)
        }

        public func matches(_ other: Round) -> Bool { round == other.id && scene == other.scene.id }
    }

    public struct Notes: Codable, Sendable {
        /// The list holds team names and counts, so it is never written to the phone.
        public var choices: [CoachPage.Choice] = []
        public var offered: Set<Seat>?
        public var taken: Set<Seat>?
        public var draft: Draft?
        public var opened = Date.now
        private enum CodingKeys: CodingKey { case offered, taken, draft, opened }
    }
    public var notes = Notes()

    public func stored(match: Bool) throws -> [String] {
        var notes = notes
        if match || hasMatch || notes.draft?.madeUp == false { notes.draft = nil }
        return record(match: match) + [String(decoding: try JSONEncoder().encode(notes), as: UTF8.self)]
    }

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
        var saved = saved
        if saved.count == 11 || (saved.count == 10 && saved.last?.first == "{") {
            notes = try JSONDecoder().decode(Notes.self, from: Data(saved.removeLast().utf8))
        }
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

    public mutating func updateSeats(_ seats: [ServerMsg.Place]) {
        var values = saved
        var next = notes
        next.taken = Set(seats.filter(\.joined).map(\.seat))
        for place in seats {
            let index = 3 + place.seat.rawValue
            guard let code = place.code, code != saved[index] else { continue }
            guard !saved.contains(code), !values.contains(code),
                  code.wholeMatch(of: #/[a-zA-Z0-9_-]{22}/#) != nil else {
                next.offered?.insert(place.seat)
                continue
            }
            values[index] = code
            next.offered?.remove(place.seat)
        }
        if values != saved, let updated = try? Self(saved: values, site: RoomSite(saved[0], debug: false)) {
            self = updated
        }
        notes = next
    }

    // Without a live list, only invitations never shown on this phone are safe to offer.
    public var unused: [ServerMsg.Place] {
        guard let offered = notes.offered else { return [] }
        return Seat.allCases.compactMap { seat in
            guard !offered.contains(seat), notes.taken?.contains(seat) != true else { return nil }
            return .init(seat: seat, joined: false, code: saved[3 + seat.rawValue])
        }
    }

    public func offering(_ seat: Seat, lobby: Bool, seats: [ServerMsg.Place]? = nil, save: (Self) -> Bool) -> Self? {
        guard (seats ?? unused).contains(where: { $0.seat == seat && link($0) != nil }) else { return nil }
        var next = self
        next.notes.offered?.insert(seat)
        return save(next) || lobby ? next : nil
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
        var ticket = try Self(saved: [site.origin, reply.roomId, reply.coachToken, "new"] + reply.seatCodes + [reply.screenCode], site: site)
        ticket.notes.offered = []
        return ticket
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
