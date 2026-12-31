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
        public var offered: Set<Seat>?
        public var taken: Set<Seat>?
        fileprivate var replaced: Set<Seat>?
        fileprivate var unavailable: Set<Seat>?
        public var draft: Draft?
        public var opened = Date.now
        private enum CodingKeys: CodingKey { case offered, taken, replaced, unavailable, draft, opened }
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

    public mutating func updateTaken(_ seats: Set<Seat>) {
        notes.taken = seats
        notes.replaced?.subtract(seats)
        notes.unavailable = (notes.unavailable ?? []).union(seats)
    }

    public mutating func updateSeats(_ seats: [ServerMsg.Place]) {
        updateTaken(Set(seats.filter(\.joined).map(\.seat)))
        for place in seats where !place.joined {
            if place.code == saved[3 + place.seat.rawValue] {
                notes.unavailable?.remove(place.seat)
            } else if place.code != nil || notes.replaced?.contains(place.seat) != true {
                notes.unavailable?.insert(place.seat)
            }
        }
    }

    // Retire the old invite before sending. The line can drop after the room changes it.
    public mutating func replaceCode(_ seat: Seat, with code: String?) {
        notes.replaced?.remove(seat)
        notes.unavailable = (notes.unavailable ?? []).union([seat])
        guard let code, !saved.contains(code) else { return }
        var values = saved
        values[3 + seat.rawValue] = code
        guard var next = try? Self(saved: values, site: RoomSite(saved[0], debug: false)) else { return }
        next.notes = notes
        next.notes.taken?.remove(seat)
        next.notes.offered?.remove(seat)
        next.notes.unavailable?.remove(seat)
        next.notes.replaced = (notes.replaced ?? []).union([seat])
        self = next
    }

    /// Only the lobby and the writing page hear who joins. After that a new code may be used already.
    public func mayBeTaken(_ seat: Seat) -> Bool { notes.replaced?.contains(seat) == true }

    public var available: [ServerMsg.Place] {
        Seat.allCases.compactMap { seat in
            guard notes.taken?.contains(seat) != true, notes.unavailable?.contains(seat) != true else { return nil }
            return .init(seat: seat, joined: false, code: saved[3 + seat.rawValue])
        }
    }

    public var unused: [ServerMsg.Place] {
        available.filter { notes.replaced?.contains($0.seat) == true || notes.offered?.contains($0.seat) == false }
    }

    public func offering(_ seat: Seat, lobby: Bool, seats: [ServerMsg.Place]? = nil, save: (Self) -> Bool) -> Self? {
        guard (seats ?? unused).contains(where: { $0.seat == seat && link($0) != nil }) else { return nil }
        var next = self
        next.notes.offered?.insert(seat)
        return save(next) || lobby ? next : nil
    }

    private func code(_ place: ServerMsg.Place) -> String? {
        let seat = place.seat
        let value = saved[3 + seat.rawValue]
        guard !place.joined, notes.taken?.contains(seat) != true, notes.unavailable?.contains(seat) != true,
              place.code == value || (place.code == nil && notes.replaced?.contains(seat) == true) else { return nil }
        return value
    }

    public func spokenCode(_ place: ServerMsg.Place, includeRoom: Bool = false) -> String? {
        guard let seat = code(place)?.map(String.init).joined(separator: " ") else { return nil }
        guard includeRoom else { return seat }
        let room = invite.room.map(String.init).joined(separator: " ")
        return "Room \(room). Seat code \(seat)."
    }

    public func link(_ place: ServerMsg.Place) -> URL? {
        guard let code = code(place), let base = invite.site?.appending(path: "play") else { return nil }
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
