import Foundation

func metres(_ a: Point, _ b: Point) -> Double { hypot(b.x - a.x, b.y - a.y) }

/// `share` of the way from a to b, 0 to 1.
func between(_ a: Point, _ b: Point, _ share: Double) -> Point { Point(x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share) }

/// How far a point is from the closest point of a straight line between a and b.
func metres(from p: Point, toLine a: Point, _ b: Point) -> Double {
    let (x, y) = (b.x - a.x, b.y - a.y)
    let square = x * x + y * y
    let share = square == 0 ? 0 : ((p.x - a.x) * x + (p.y - a.y) * y) / square
    return metres(p, between(a, b, min(max(share, 0), 1)))
}

extension [Point] {
    public var metres: Double { zip(self, dropFirst()).reduce(0) { $0 + DuckKit.metres($1.0, $1.1) } }

    /// The part of the path walked so far. `share` is 0 to 1.
    public func first(share: Double) -> [Point] {
        guard count > 1, share < 1 else { return self }
        var left = Swift.max(0, share) * metres
        var walked = [self[0]]
        for (a, b) in zip(self, dropFirst()) {
            let step = DuckKit.metres(a, b)
            if left <= step, step > 0 {
                walked.append(Point(x: a.x + (b.x - a.x) * left / step, y: a.y + (b.y - a.y) * left / step))
                break
            }
            walked.append(b)
            left -= step
        }
        return walked
    }

    public func point(at share: Double) -> Point? { first(share: share).last }
}

extension Draft {
    /// The second this run ends, from its length and a real running speed. Finger speed never counts.
    public func thereAt(running speed: Double) -> Double { leaveAt + path.metres / speed }
}

extension World {
    public func contains(_ p: Point) -> Bool { p.x >= 0 && p.y >= 0 && p.x <= size.w && p.y <= size.h }

    /// The named place closest to a point, for people who cannot see the map.
    public func nearestPlace(to p: Point) -> String { places.min { metres($0.at, p) < metres($1.at, p) }?.name ?? "" }

    /// True when a straight walk goes into a wall or through one.
    public func blocks(from a: Point, to b: Point) -> Bool {
        walls.contains { wall in
            isInside(b, wall) || zip(wall, wall.dropFirst() + wall.prefix(1)).contains { crosses(a, b, $0, $1) }
        }
    }
}

private func isInside(_ p: Point, _ wall: [Point]) -> Bool {
    var inside = false
    for (a, b) in zip(wall, wall.dropFirst() + wall.prefix(1)) where (a.y > p.y) != (b.y > p.y) {
        if p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x { inside.toggle() }
    }
    return inside
}

private func crosses(_ a: Point, _ b: Point, _ c: Point, _ d: Point) -> Bool {
    func side(_ p: Point, _ q: Point, _ r: Point) -> Double { (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x) }
    return (side(a, b, c) > 0) != (side(a, b, d) > 0) && (side(c, d, a) > 0) != (side(c, d, b) > 0)
}
