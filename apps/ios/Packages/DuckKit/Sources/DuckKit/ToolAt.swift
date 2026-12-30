/// A missing choice follows the path. A choice can match the automatic position.
public struct ToolChoice: Codable, Equatable, Sendable {
    public static let steps = (0...20).map { Double($0) / 20 }
    public var at: Double?

    public init(at: Double? = nil) { self.at = at }

    public func position(_ path: [Point], spot: [Point], constants: Constants, sameLevel: Bool = true) -> Double {
        at ?? (sameLevel ? constants.toolAt(path, spot: spot) : Stamp.destination)
    }
}

public func toolPosition(_ at: Double) -> String {
    if at == 0 { return "At the start" }
    if at == 1 { return "At the end" }
    return "\(Int((at * 100).rounded()))% of the way"
}

extension Constants {
    func toolAt(_ path: [Point], spot: [Point]) -> Double {
        guard path.count >= 2, !spot.isEmpty,
              !spot.containsSpotPoint(path.last!, grow: abilityReach - spotSlack) else { return 1 }
        let middle = spot.middle
        var walked = 0.0
        var best = 0.0
        var least = metres(path[0], middle)
        for (a, b) in zip(path, path.dropFirst()) {
            let length = metres(a, b)
            guard length > 0 else { continue }
            let dot = (middle.x - a.x) * (b.x - a.x) + (middle.y - a.y) * (b.y - a.y)
            let t = min(1, max(0, dot / (length * length)))
            let distance = metres(between(a, b, t), middle)
            if distance < least {
                least = distance
                best = walked + t * length
            }
            walked += length
        }
        let share = walked == 0 ? 0 : min(1, best / walked)
        if spot.containsSpotPoint(path.point(at: share)!, grow: abilityReach) { return share }
        // A spot can have corners, so a point further from the middle can still be in reach.
        // Stay a little inside, because the reader does not count the limit itself.
        guard let first = path.distanceToSpot(spot, grow: abilityReach - spotSlack)
            ?? path.distanceToSpot(spot, grow: abilityReach - 0.01) else { return 1 }
        return min(1, first / walked)
    }
}
