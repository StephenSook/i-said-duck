import Foundation

/// One per floor. Drawing, guessing and reconnecting can all ask for the same walks.
public actor RoomWalks {
    private var saved: [PublicScene: [Place]] = [:]

    public init() {}

    public func places(in scene: PublicScene, world: World) -> [Place] {
        if let places = saved[scene] { return places }
        let places = world.walks(in: scene)
        if !Task.isCancelled { saved[scene] = places }
        return places
    }
}

extension World {
    @concurrent public func markedSpot(in scene: PublicScene, seat: Seat, spot: [Point], level: Int, places: [Place]) async -> Place? {
        guard !spot.isEmpty, !places.contains(where: { ($0.level ?? 0) == level && spot.containsSpotPoint($0.at) }) else { return nil }
        let middle = spot.middle
        var neighbours: [Point: [Point]] = [:]
        let path = route(from: scene.start(of: seat), to: middle, neighbours: &neighbours)
        guard path.count >= 2, !FollowMap(self).throughWall(path) else { return nil }
        return Place(name: "Where they set up", at: middle, level: level, routeFrom: [seat: path])
    }

    func walks(in scene: PublicScene) -> [Place] {
        var neighbours: [Point: [Point]] = [:]
        return places.map { place in
            var paths: [Seat: [Point]] = [:]
            for seat in Seat.allCases {
                let path = route(from: scene.start(of: seat), to: place.at, neighbours: &neighbours)
                if path.count >= 2 { paths[seat] = path }
            }
            return Place(name: place.name, at: place.at, level: place.level, routeFrom: paths)
        }
    }

    // Keep the website's neighbour order and first-in tie break. Both affect the final bends.
    private func steps(from here: Point) -> [Point] {
        var steps: [Point] = []
        for dx in -1...1 {
            for dy in -1...1 where dx != 0 || dy != 0 {
                let p = Point(x: here.x + Double(dx), y: here.y + Double(dy))
                if p.x >= 1, p.y >= 1, p.x <= size.w - 1, p.y <= size.h - 1, !blocks(from: here, to: p) {
                    steps.append(p)
                }
            }
        }
        return steps
    }

    private func route(from: Point, to: Point, neighbours: inout [Point: [Point]]) -> [Point] {
        let start = Point(x: from.x.rounded(), y: from.y.rounded())
        let goal = Point(x: to.x.rounded(), y: to.y.rounded())
        var cost = [start: 0.0]
        var back: [Point: Point] = [:]
        var open = [(point: start, total: metres(start, goal))]
        while !open.isEmpty {
            if Task.isCancelled { return [] }
            var best = 0
            for i in open.indices where open[i].total < open[best].total { best = i }
            let here = open.remove(at: best).point
            if here == goal {
                var line = [to]
                var previous = back[here]
                while let point = previous {
                    line.append(point)
                    previous = back[point]
                }
                line[line.count - 1] = from
                return straighten(line.reversed())
            }
            if neighbours[here] == nil { neighbours[here] = steps(from: here) }
            let spent = cost[here]!
            for next in neighbours[here]! {
                let price = spent + metres(here, next)
                guard price < cost[next, default: .infinity] else { continue }
                cost[next] = price
                back[next] = here
                let total = price + metres(next, goal)
                if let i = open.firstIndex(where: { $0.point == next }) {
                    open[i].total = total
                } else {
                    open.append((next, total))
                }
            }
        }
        return []
    }

    private func straighten(_ line: [Point]) -> [Point] {
        var out = [line[0]]
        var at = 0
        while at < line.count - 1 {
            var next = line.count - 1
            while next > at + 1 && blocks(from: line[at], to: line[next]) { next -= 1 }
            out.append(line[next])
            at = next
        }
        return out
    }
}
