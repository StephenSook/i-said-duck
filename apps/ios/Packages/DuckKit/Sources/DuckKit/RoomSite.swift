import Foundation

public struct RoomSite: Sendable {
    public let origin: String
    public let local: Bool
    public var canJoin: Bool { local || !origin.isEmpty }
    public var privacy: URL? { origin.isEmpty ? nil : URL(string: origin)?.appending(path: "privacy") }

    public init(_ address: String, debug: Bool) {
        local = debug
        guard let parts = URLComponents(string: address.trimmingCharacters(in: .whitespacesAndNewlines)),
              parts.scheme == "https", let host = parts.host, !host.isEmpty,
              (1...65535).contains(parts.port ?? 443), parts.user == nil, parts.password == nil,
              parts.query == nil, parts.fragment == nil, ["", "/"].contains(parts.path),
              let url = parts.url else { origin = ""; return }
        origin = url.absoluteString
    }

    public static let notice = """
    With no internet, this phone keeps the final card with your saved room until you leave it.

    The room gets your seat number, arrow, times and the word you tap. Nobody types a name.

    The room makes a seat key for you. Your device sends it back each time you rejoin.

    A new code stops the old key from working. The next phone in that seat can see its locked arrow.

    Your reason and any guess go to the room too. The room empties 24 hours after it opens. If the coach saves a session, that copy stays until the coach deletes it. The coach's device keeps the link and the delete key until then.

    Keychain keeps your room key, seat codes, seats taken, invites shown and unsent words and answers for up to 24 hours. A new room replaces an open one. Finished rooms stay until you save them, throw them away or the 24 hours end. If a save gets no answer, Keychain keeps that room for up to 24 hours and retries when you open the app. If the room closes first, you may lose the delete key. Up to four saves can wait. Forget rooms removes both.

    Keychain holds the seat number, code and key for each seat and the last link you used. It marks maps that came with the app. Saved keys do not expire on this phone. The app removes a seat when it sees the room end. Tap Forget rooms to remove them all.

    For up to 24 hours, this phone keeps drawings for up to four rooms and waiting arrows for up to four rooms on built-in maps. A waiting arrow can include your word and choice. Leaving keeps the draft. Sending it or ending the room clears it. A fifth room replaces the oldest. Forget rooms clears both. Device backups may include these files.

    For those maps, this device keeps your latest seat number and final instructions for 24 hours. Open Join a room and tap Remove last line. The app clears expired files when it opens or reads them.
    """
}

extension Notes {
    public var middle: Point { spot.middle }
}

extension [Point] {
    var middle: Point {
        Point(x: map(\.x).reduce(0, +) / Double(count), y: map(\.y).reduce(0, +) / Double(count))
    }
}

extension Round {
    public func mapLabel(world: World, seat: Seat) -> String {
        let start = world.location(scene.start(of: seat))
        var label = "Map of \(world.name). You are seat \(seat.rawValue), \(start). "
        let opponents = scene.players.filter { !$0.ours && $0.seat == nil }
        if opponents.count == 1, let opponent = opponents.first {
            label += "You know about one opponent, \(world.location(opponent.at)). "
        } else if !opponents.isEmpty {
            label += "You know about \(opponents.count) opponents. "
        }
        return label + "They set up at \(world.nearestPlace(to: notes.middle)). Use the lists below to choose a place and a time."
    }
}
