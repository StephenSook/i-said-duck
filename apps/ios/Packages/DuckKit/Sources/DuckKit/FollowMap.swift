import Foundation

/// The one-metre search from web/src/map/follow.ts. A link from the floor cannot
/// enter solid ground without touching an edge, even for a thin diagonal wall.
struct FollowMap: Sendable {
    let world: World
    private let hop = 0.5
    private let edges: [Edge]
    private var nearby: [Point: [Edge]] = [:]
    private var links: [Point: [Point]] = [:]

    init(_ world: World) {
        self.world = world
        edges = world.walls.flatMap { wall in
            wall.indices.map { Edge(a: wall[$0], b: wall[($0 + 1) % wall.count]) }
        }
    }

    private struct Edge: Sendable {
        let a, b: Point

        func touches(_ c: Point, _ d: Point) -> Bool {
            func side(_ p: Point, _ q: Point, _ r: Point) -> Double {
                (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)
            }
            return max(a.x, b.x) >= min(c.x, d.x) && min(a.x, b.x) <= max(c.x, d.x)
                && max(a.y, b.y) >= min(c.y, d.y) && min(a.y, b.y) <= max(c.y, d.y)
                && side(a, b, c) * side(a, b, d) <= 0 && side(c, d, a) * side(c, d, b) <= 0
        }

        func faces(near p: Point, radius: Double) -> [Point] {
            let dx = b.x - a.x, dy = b.y - a.y
            let length = hypot(dx, dy)
            guard length > 0 else { return [] }
            let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (length * length)
            let q = between(a, b, min(1, max(0, t)))
            guard metres(p, q) <= radius else { return [] }
            return [-0.05, 0.05].map { Point(x: q.x + $0 * dy / length, y: q.y - $0 * dx / length) }
        }
    }

    func touches(_ a: Point, _ b: Point) -> Bool {
        edges.contains { $0.touches(a, b) } || world.walls.contains { isInside(b, $0) }
    }

    /// Points just clear of the walls around `p`, nearest first.
    private func beside(_ p: Point, radius: Double) -> [Point] {
        edges.flatMap { $0.faces(near: p, radius: radius) }
            .filter { world.contains($0) && metres(p, $0) <= radius && !touches($0, $0) }
            .sorted { metres($0, p) < metres($1, p) }
    }

    /// Match contracts/src/walls.ts. Only a nearest exit or a list walk's two joins may clip a wall.
    func throughWall(_ path: [Point]) -> Bool {
        // Math.round sends half metres toward the larger number, even below zero.
        func grid(_ x: Double) -> Double { x < floor(x) + 0.5 ? floor(x) : floor(x) + 1 }
        func whole(_ p: Point) -> Point { Point(x: grid(p.x), y: grid(p.y)) }
        for i in path.indices.dropFirst() {
            let a = path[i - 1], b = path[i]
            guard world.blocks(from: a, to: b) else { continue }
            if touches(a, a) {
                let exits = beside(a, radius: hop)
                if let near = exits.first, metres(a, b) - metres(a, near) < 1e-6,
                   exits.contains(where: { metres($0, b) < 1e-6 }) { continue }
            }
            let from = whole(a), to = whole(b)
            let first = i == 1 && b == to
            let last = world.places.contains { $0.at == b } && path[1..<i].allSatisfy { $0 == whole($0) }
            guard first || last, abs(from.x - to.x) <= 1, abs(from.y - to.y) <= 1 else { return true }
            let blocked = from == to ? !last : world.blocks(from: from, to: to)
            if blocked { return true }
        }
        return false
    }

    /// The points to add, an empty list when a wall is in the way, or nil when the finger hardly moved.
    mutating func follow(from last: Point, to p: Point, radius: Double, ongoing: Bool) -> [Point]? {
        // A player can stand right on a wall's face. Start just clear of it, or every way out would count as blocked.
        let start = touches(last, last) ? beside(last, radius: hop).first ?? last : last
        func leave(_ walk: [Point]) -> [Point] {
            start != last && world.blocks(from: last, to: walk[0]) ? [start] + walk : walk
        }
        guard touches(start, p) else { return leave([p]) }
        let blocked = touches(p, p)
        for target in blocked ? beside(p, radius: radius) : [p] {
            let step = metres(start, target)
            guard step >= 0.6 else { return nil }
            if blocked && !touches(start, target) { return leave([target]) }
            let slack = ongoing && !blocked ? min(step, radius) : 0
            let path = detour(from: start, to: target, limit: 2 * step + 6 + slack)
            if !path.isEmpty { return leave(path) }
        }
        return []
    }

    private mutating func neighbours(_ at: Point) -> [Point] {
        if let saved = links[at] { return saved }
        let tile = Point(x: floor(at.x / 6) * 6, y: floor(at.y / 6) * 6)
        if nearby[tile] == nil {
            nearby[tile] = edges.filter {
                max($0.a.x, $0.b.x) >= tile.x - 1.5 && min($0.a.x, $0.b.x) <= tile.x + 7.5 &&
                max($0.a.y, $0.b.y) >= tile.y - 1.5 && min($0.a.y, $0.b.y) <= tile.y + 7.5
            }
        }
        let local = nearby[tile]!
        var found: [Point] = []
        for x in -1...1 {
            for y in -1...1 {
                let q = Point(x: floor(at.x) + Double(x) + 0.5, y: floor(at.y) + Double(y) + 0.5)
                if q != at && world.contains(q) && !local.contains(where: { $0.touches(at, q) }) { found.append(q) }
            }
        }
        links[at] = found
        return found
    }

    private mutating func detour(from start: Point, to goal: Point, limit: Double) -> [Point] {
        let direct = metres(start, goal)
        let bias = direct > 20 ? 1.5 : 1
        var open = [(at: start, cost: 0.0, total: direct)]
        var best = [start: 0.0]
        var back: [Point: Point] = [:]
        while !open.isEmpty {
            var i = 0
            for j in open.indices where open[j].total < open[i].total { i = j }
            let (at, cost, _) = open.remove(at: i)
            guard best[at] == cost else { continue }
            if at != start, metres(at, goal) <= 2, !touches(at, goal) {
                var line = [goal, at]
                while let previous = back[line.last!] { line.append(previous) }
                var walk = [start]
                var here = line.count - 1
                while here > 0 {
                    var next = 0
                    while next < here - 1 && touches(line[here], line[next]) { next += 1 }
                    walk.append(line[next])
                    here = next
                }
                if walk.metres <= limit { return Array(walk.dropFirst()) }
            }
            for next in neighbours(at) {
                let price = cost + metres(at, next)
                let left = metres(next, goal)
                guard price + left <= limit * 1.1 + 1, price < best[next, default: .infinity] else { continue }
                best[next] = price
                back[next] = at
                open.append((next, price, price + bias * left))
            }
        }
        return []
    }
}
