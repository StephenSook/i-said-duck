import CoreGraphics

/// One arrow in points on the screen: the line, and the three corners of its head with the tip first.
/// The tip is exactly the end of the path. Past it, somebody who stops just outside the ring would look as if they are inside.
public struct ArrowShape {
    public let line: [CGPoint]
    public let head: [CGPoint]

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
