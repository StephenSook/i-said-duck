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

    /// Test the entire polygon because an intersection can be on an extension of an edge.
    func containsSpotPoint(_ p: Point, grow: Double = 0) -> Bool {
        guard var a = last else { return false }
        var inside = false
        var edge = Double.infinity
        for b in self {
            if (a.y > p.y) != (b.y > p.y), p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x { inside.toggle() }
            edge = Swift.min(edge, DuckKit.metres(from: p, toLine: a, b))
            a = b
        }
        if edge < 1e-9 { return grow >= 0 }
        return inside ? edge >= -grow : edge <= grow
    }

    /// First contact, including a single corner or a stretch along an edge.
    func distanceToSpot(_ spot: [Point], grow: Double = 0) -> Double? {
        guard let start = first, !spot.isEmpty else { return nil }
        if spot.containsSpotPoint(start, grow: grow) { return 0 }
        let margin = Swift.max(0, grow) + 1e-6
        let xs = spot.map(\.x), ys = spot.map(\.y)
        let left = xs.min()! - margin, right = xs.max()! + margin
        let top = ys.min()! - margin, bottom = ys.max()! + margin
        var walked = 0.0
        for (a, b) in zip(self, dropFirst()) {
            let step = DuckKit.metres(a, b)
            if step == 0 { continue }
            // Most steps of a finger drawing are far from the spot, even after a shake.
            if Swift.max(a.x, b.x) < left || Swift.min(a.x, b.x) > right ||
                Swift.max(a.y, b.y) < top || Swift.min(a.y, b.y) > bottom {
                walked += step
                continue
            }
            let dx = b.x - a.x, dy = b.y - a.y
            var earliest = Double.infinity
            func consider(_ t: Double) {
                guard t >= -1e-12, t <= 1 + 1e-12, t < earliest else { return }
                let share = Swift.max(0, Swift.min(1, t))
                let slack = grow == 0 ? 0 : 1e-9
                if spot.containsSpotPoint(between(a, b, share), grow: grow + slack) { earliest = share }
            }
            for i in spot.indices {
                let c = spot[i], d = spot[(i + 1) % spot.count]
                let ex = d.x - c.x, ey = d.y - c.y
                let x = c.x - a.x, y = c.y - a.y
                let det = dx * ey - dy * ex
                let cross = x * ey - y * ex
                let mid = (x * dx + y * dy) / (step * step)
                if grow == 0 {
                    if det != 0 { consider(cross / det) }
                    if abs(x * dy - y * dx) <= 1e-9 * step { consider(mid) }
                } else {
                    // The offset boundary has parallel edges and arcs around the vertices.
                    let offset = grow * hypot(ex, ey)
                    if det != 0 {
                        consider((cross - offset) / det)
                        consider((cross + offset) / det)
                    }
                    let gap = (x * dy - y * dx) / step
                    let square = grow * grow - gap * gap
                    if square >= -1e-12 {
                        let half = Swift.max(0, square).squareRoot() / step
                        consider(mid - half)
                        consider(mid + half)
                    }
                }
            }
            consider(1)
            if earliest.isFinite { return walked + earliest * step }
            walked += step
        }
        return nil
    }
}

extension Draft {
    func arrival(in record: SceneRecord, running speed: Double, grow: Double = 0) -> Double? {
        guard endLevel == record.spotLevel else { return nil }
        return path.distanceToSpot(record.spot, grow: grow).map { leaveAt + $0 / speed }
    }

    /// The second this run ends, from its length and a real running speed. Finger speed never counts.
    public func thereAt(running speed: Double) -> Double { leaveAt + path.metres / speed }
}

extension World {
    public func contains(_ p: Point) -> Bool { p.x >= 0 && p.y >= 0 && p.x <= size.w && p.y <= size.h }

    /// The named place closest to a point, for people who cannot see the map.
    public func nearestPlace(to p: Point) -> String { places.min { metres($0.at, p) < metres($1.at, p) }?.name ?? "" }

    /// The website's distances. A stop this close is at the place. A little further is only near it.
    private var at: Double { 4 }
    private var near: Double { 9 }
    private func distance(to p: Point) -> Double { places.map { metres($0.at, p) }.min() ?? .infinity }

    /// Never names a place that is far away.
    public func location(_ p: Point) -> String { distance(to: p) < near ? "near \(nearestPlace(to: p))" : "on open ground" }

    /// Where an arrow stops, for one player's own line.
    func stop(_ p: Point) -> String {
        let far = distance(to: p)
        guard far < near else { return "open ground" }
        let name = nearestPlace(to: p)
        let plain = name.hasPrefix("The ") ? "the " + name.dropFirst(4) : name
        return far < at ? plain : "near \(plain)"
    }

    /// True when a straight walk goes into a wall or through one.
    public func blocks(from a: Point, to b: Point) -> Bool {
        walls.contains { wall in
            isInside(b, wall) || zip(wall, wall.dropFirst() + wall.prefix(1)).contains { crosses(a, b, $0, $1) }
        }
    }
}

/// The website's exact test. The spot has its own, which also counts its edge.
func isInside(_ p: Point, _ wall: [Point]) -> Bool {
    guard var a = wall.last else { return false }
    var inside = false
    // No copy of the wall: every move of a finger asks this many times.
    for b in wall {
        if (a.y > p.y) != (b.y > p.y), p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x { inside.toggle() }
        a = b
    }
    return inside
}

private func crosses(_ a: Point, _ b: Point, _ c: Point, _ d: Point) -> Bool {
    func side(_ p: Point, _ q: Point, _ r: Point) -> Double { (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x) }
    return (side(a, b, c) > 0) != (side(a, b, d) > 0) && (side(c, d, a) > 0) != (side(c, d, b) > 0)
}
