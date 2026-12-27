import Foundation

public struct RoomSite {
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
    The room gets your seat number, arrow, times and the word you tap. Nobody types a name.

    The room makes a seat key for you. Your device sends it back each time you rejoin.

    The room empties after 24 hours. A copy stays if the coach saves the session.
    """
}

extension Notes {
    public var middle: Point {
        Point(x: spot.map(\.x).reduce(0, +) / Double(spot.count), y: spot.map(\.y).reduce(0, +) / Double(spot.count))
    }
}

extension Round {
    public func mapLabel(world: World, seat: Seat) -> String {
        let start = world.nearestPlace(to: scene.start(of: seat))
        var label = "Map of \(world.name). You are seat \(seat.rawValue), near \(start). "
        let opponents = scene.players.filter { !$0.ours && $0.seat == nil }
        if opponents.count == 1, let opponent = opponents.first {
            label += "You know about one opponent, near \(world.nearestPlace(to: opponent.at)). "
        } else if !opponents.isEmpty {
            label += "You know about \(opponents.count) opponents. "
        }
        return label + "They set up at \(world.nearestPlace(to: notes.middle)). Use the lists below to choose a place and a time."
    }
}
