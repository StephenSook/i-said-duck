/// One finger line. Taps require floor. Only a moving finger can slide along a wall.
public struct Stroke: Sendable {
    public private(set) var path: [Point]
    public private(set) var times: [Double] = [0]
    public private(set) var touchedWall = false
    private(set) var floor: FollowMap
    private let most: Int
    public var atLimit: Bool { path.count >= most }

    public init(start: Point, world: World, most: Int) {
        path = [start]
        floor = FollowMap(world)
        self.most = most
    }

    public func stoppedShort(at finger: Point) -> Bool {
        guard let end = path.last, !atLimit, metres(end, finger) > 3 else { return false }
        return floor.world.contains(finger) && !floor.touches(finger, finger)
    }

    public mutating func begin(at p: Point) {
        let previous = (path, times)
        path = [path[0]]
        times = [0]
        touchedWall = false
        if metres(path[0], p) > 4 { move(to: p) }
        if touchedWall { (path, times) = previous }
    }

    public mutating func clearWall() { touchedWall = false }

    public mutating func move(to p: Point, metresPerPixel: Double = 0, ms: Double = 0) {
        guard let last = path.last, !atLimit, floor.world.contains(p), metres(last, p) >= 0.6 else { return }
        let added = floor.follow(from: last, to: p, radius: min(5, 14 * metresPerPixel), ongoing: path.count > 1)
        touchedWall = added?.isEmpty == true
        guard let added else { return }
        let time = max(ms, times.last ?? 0)
        for point in added.prefix(most - path.count) {
            path.append(point)
            times.append(time)
        }
    }

    public mutating func take(_ walk: [Point], times: [Double]? = nil) {
        path = walk
        self.times = times ?? []
        touchedWall = false
    }
}
