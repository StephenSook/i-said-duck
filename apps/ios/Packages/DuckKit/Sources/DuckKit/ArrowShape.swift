import CoreGraphics

/// One arrow in points on the screen: the line, and the three corners of its head with the tip first.
/// The tip is exactly the end of the path. Past it, somebody who stops just outside the ring would look as if they are inside.
public struct ArrowShape {
    public let line: [CGPoint]
    public let head: [CGPoint]

    public init(path: [Point], wide: CGFloat, unit: CGFloat, world: World) {
        let points = path.map { CGPoint(x: $0.x * unit, y: $0.y * unit) }
        let shape = ArrowShape(along: points, wide: wide, straight: unit * 2)
        // The last shortcut under the head may cut the very corner we just walked around.
        if unit > 0, path.count > 2, let end = path.last {
            let floor = FollowMap(world)
            let start = path[max(0, shape.line.count - 2)]
            let neck = shape.line.last.map { Point(x: $0.x / unit, y: $0.y / unit) } ?? start
            if floor.touches(start, neck) || floor.touches(neck, end) {
                let previous = points[points.count - 2]
                let tip = points[points.count - 1]
                let length = hypot(tip.x - previous.x, tip.y - previous.y)
                let width = min(wide, length / 4)
                let last = ArrowShape(along: [previous, tip], wide: width, straight: 0)
                line = points.dropLast(2) + last.line
                head = last.head
                return
            }
        }
        self = shape
    }

    /// `path` needs two points or more. `straight` is how far back the head looks for its direction, so the last tiny step of a finger does not turn it.
    public init(along path: [CGPoint], wide: CGFloat, straight: CGFloat) {
        let end = path[path.count - 1]
        let long = wide * 2.2
        func far(_ p: CGPoint) -> CGFloat { hypot(p.x - end.x, p.y - end.y) }
        let back = path.last { far($0) > max(straight, long) } ?? path[0]
        let turn = atan2(end.y - back.y, end.x - back.x)
        func place(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: end.x + x * cos(turn) - y * sin(turn), y: end.y + x * sin(turn) + y * cos(turn)) }
        head = [end, place(-long * 1.8, long), place(-long * 1.8, -long)]
        // The line stops inside the head, so its round end does not stick out. A very short arrow is only a head.
        line = path.lastIndex { far($0) > long }.map { path[...$0] + [place(-long, 0)] } ?? []
    }
}

/// How a move is shown when its head would lie under the name on the start.
/// The dot stays on the start and the tip on the true end. Only the number moves a little inside the dot, to the side the tick leaves free.
public struct ShortMove {
    public let number: CGPoint
    /// The head on top of the dot, or a tick when the end lies on the dot itself. The tip comes first.
    public let mark: [CGPoint]
    public let isTick: Bool

    /// Nil when there is room for the name. `text` is the size of the number, `name` the size of the name.
    public init?(from start: CGPoint, head: [CGPoint], text: CGFloat, name: CGSize) {
        let (tip, left, right) = (head[0], head[1], head[2])
        let neck = CGPoint(x: (left.x + right.x) / 2, y: (left.y + right.y) / 2)
        let long = hypot(tip.x - neck.x, tip.y - neck.y)
        guard long > 0 else { return nil }
        let half = hypot(left.x - right.x, left.y - right.y) / 2
        let (x, y) = ((tip.x - neck.x) / long, (tip.y - neck.y) / long)
        func place(_ ahead: CGFloat, _ side: CGFloat) -> CGPoint { CGPoint(x: tip.x + ahead * x - side * y, y: tip.y + ahead * y + side * x) }
        let gap = text * 0.15
        let parts = [place(0, 0), place(-long, 0), place(-long, half), place(-long, -half), place(-long / 2, half / 2), place(-long / 2, -half / 2)]
        guard parts.contains(where: { abs($0.x - start.x) < name.width / 2 + gap && abs($0.y - start.y) < name.height / 2 + gap }) else { return nil }
        let away = hypot(tip.x - start.x, tip.y - start.y)
        isTick = away < text
        if away >= text {
            let fits = min(long, away - text * 0.38 - gap)
            number = start
            mark = [tip, place(-fits, half * fits / long), place(-fits, -half * fits / long)]
        } else {
            let tick = (tip.x - start.x) * x + (tip.y - start.y) * y - text * 0.22
            let back = min(max(tick < 0 ? -tick - text * 0.55 : text * 0.55 - tick, -text * 0.35), text * 0.35)
            let (arm, side, thick) = (text * 0.28, text * 0.5, text * 0.17)
            number = CGPoint(x: start.x - x * back, y: start.y - y * back)
            mark = [place(0, 0), place(-arm, side), place(-arm - thick, side), place(-thick, 0), place(-arm - thick, -side), place(-arm, -side)]
        }
    }
}
