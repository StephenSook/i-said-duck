/// One finger line. It always starts at the player's dot, stops at walls and stays on the map.
public struct Stroke: Sendable {
    public private(set) var path: [Point]
    /// True while the finger is behind a wall, so the screen can say why the line stopped.
    public private(set) var touchedWall = false
    private let world: World
    private let most: Int
    public var atLimit: Bool { path.count >= most }

    /// `most` is how many points the contract allows. The line stops growing there.
    public init(start: Point, world: World, most: Int) {
        path = [start]
        self.world = world
        self.most = most
    }

    /// A touch near the dot starts a drag. A touch further away walks straight there, so tapping works as well as dragging.
    public mutating func begin(at p: Point) {
        let previous = path
        path = [path[0]]
        touchedWall = false
        if metres(path[0], p) > 4 { move(to: p) }
        if touchedWall { path = previous }
    }

    public mutating func clearWall() {
        touchedWall = false
    }

    public mutating func move(to p: Point) {
        let last = path[path.count - 1]
        guard world.contains(p), metres(last, p) >= 0.6, !atLimit else { return }
        touchedWall = world.blocks(from: last, to: p)
        if !touchedWall { path.append(p) }
    }

    /// Use a stored walk from the list instead of a drawing.
    public mutating func take(_ walk: [Point]) {
        path = walk
        touchedWall = false
    }
}
