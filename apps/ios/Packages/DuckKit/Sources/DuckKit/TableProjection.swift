import CoreGraphics
import Foundation

/// Puts a place and a second on the screen, in points. The floor is turned around its middle and tilted. Later is straight up.
/// Turning never changes the size, so the table does not shrink and grow under a finger.
public struct TableProjection {
    public let table: TableModel
    public let size: CGSize
    /// Points for one second.
    public let perSecond: Double
    private let scale: Double
    private let floor: Double
    private let turned: (cos: Double, sin: Double)
    private static let tilt = 0.43

    /// `turn` is in radians.
    public init(table: TableModel, size: CGSize, turn: Double) {
        self.table = table
        self.size = size
        turned = (cos(turn), sin(turn))
        // The longest line on the floor is its diagonal. When that fits, every turn fits.
        let widest = hypot(table.world.size.w, table.world.size.h)
        let deep = widest * Self.tilt
        // Room for a number above the highest end.
        let high = max(0, size.height - Self.above - 8)
        scale = max(0, min((size.width - 24) / widest, high / (deep + 24)))
        // Time takes the height that is left, but never so much that the table turns into a tower.
        let rise = min(high - scale * deep, scale * 64)
        perSecond = rise / table.end
        floor = Self.above + (high - rise - scale * deep) / 2 + rise + scale * deep / 2
    }

    private static let above = 24.0

    /// Far enough to look at the table from either side, and never from behind.
    public static func limit(_ turn: Double) -> Double { min(max(turn, -1.4), 1.4) }

    public func place(_ p: Point, at second: Double = 0) -> CGPoint {
        let (x, y) = (p.x - table.world.size.w / 2, p.y - table.world.size.h / 2)
        return CGPoint(
            x: size.width / 2 + scale * (x * turned.cos - y * turned.sin),
            y: floor + scale * Self.tilt * (x * turned.sin + y * turned.cos) - perSecond * second
        )
    }

    public func place(_ moment: Moment) -> CGPoint { place(moment.point, at: moment.second) }

    /// The whole map lifted to one second.
    public func sheet(at second: Double) -> [CGPoint] {
        let (w, h) = (table.world.size.w, table.world.size.h)
        return [Point(x: 0, y: 0), Point(x: w, y: 0), Point(x: w, y: h), Point(x: 0, y: h)].map { place($0, at: second) }
    }

    /// The half of the ring that faces the reader, from left to right, or the other half.
    public func ring(front: Bool) -> [Point] {
        let spot = table.spot
        let x = spot.map { place($0).x }
        let left = x.indices.min { x[$0] < x[$1] }!
        let right = x.indices.max { x[$0] < x[$1] }!
        func walk(_ step: Int) -> [Point] {
            var half = [spot[left]]
            var i = left
            while i != right {
                i = (i + step + spot.count) % spot.count
                half.append(spot[i])
            }
            return half
        }
        func low(_ half: [Point]) -> Double { half.reduce(0) { $0 + place($1).y } / Double(half.count) }
        let (one, other) = (walk(1), walk(-1))
        return (low(one) > low(other)) == front ? one : other
    }

    /// A free place for the number at the end of each ribbon. It keeps off the ring, and off every place where a yellow dot can come.
    public func labels(_ side: Double) -> [CGRect] {
        let column = table.spot.flatMap { [place($0), place($0, at: table.limit)] }
        let box = column.dropFirst().reduce(CGRect(origin: column[0], size: .zero)) { $0.union(CGRect(origin: $1, size: .zero)) }
        let trails = table.ribbons.flatMap { ribbon in (0...50).map { place(ribbon.at(table.end * Double($0) / 50)) } }
        return placeLabels(
            at: table.ribbons.map { place($0.end) }, size: CGSize(width: side, height: side), in: CGRect(origin: .zero, size: size).insetBy(dx: 2, dy: 2),
            avoiding: [box] + trails.map { CGRect(x: $0.x - 8, y: $0.y - 8, width: 16, height: 16) }
        )
    }

    /// The seat whose number, or whose path, is under a finger. `second` is where the yellow dots are.
    public func seat(at tap: CGPoint, labels: [CGRect], second: Double) -> Seat? {
        table.seat(at: tap, labels: labels, second: second, project: place)
    }
}

extension TableModel {
    public func seat(at tap: CGPoint, labels: [CGRect], second: Double, project: (Moment) -> CGPoint?) -> Seat? {
        if let label = labels.firstIndex(where: { $0.insetBy(dx: -6, dy: -6).contains(tap) }) { return ribbons[label].id }
        let finger = Point(x: tap.x, y: tap.y)
        let near = ribbons.map { ribbon in
            let moments = ribbon.moments + (second > ribbon.end.second ? [ribbon.at(second)] : [])
            let line = moments.compactMap(project).map { Point(x: $0.x, y: $0.y) }
            guard line.count == moments.count else { return Double.infinity }
            return zip(line, line.dropFirst()).reduce(Double.infinity) { min($0, metres(from: finger, toLine: $1.0, $1.1)) }
        }
        guard let closest = near.indices.min(by: { near[$0] < near[$1] }), near[closest] <= 22 else { return nil }
        return ribbons[closest].id
    }
}
