import CoreGraphics
import Testing
import DuckKit

/// Somebody who stops just outside the ring must not look as if they are inside it.
@Suite("Where an arrow ends") struct ArrowShapeTests {
    /// 5 is about your own arrow on a phone, 3.5 the others.
    @Test(arguments: [3.5, 5, 9])
    func nothingIsDrawnPastTheEndOfThePath(wide: CGFloat) {
        let end = CGPoint(x: 200, y: 100)
        let paths = [
            [CGPoint(x: 20, y: 100), end],
            [CGPoint(x: 200, y: 10), end],
            [CGPoint(x: 300, y: 190), CGPoint(x: 260, y: 100), end],
            // A finger that shakes a little at the end, and a very short arrow.
            [CGPoint(x: 100, y: 40), CGPoint(x: 199, y: 100), CGPoint(x: 199.5, y: 99.5), end],
            [CGPoint(x: 194, y: 100), end],
        ]
        for path in paths {
            let shape = ArrowShape(along: path, wide: wide, straight: 10)
            #expect(shape.head.count == 3)
            let tip = shape.head[0]
            #expect(hypot(tip.x - end.x, tip.y - end.y) < 0.001, "\(path)")
            // Every other corner, and the round end of the line, is behind the tip.
            let middle = CGPoint(x: (shape.head[1].x + shape.head[2].x) / 2, y: (shape.head[1].y + shape.head[2].y) / 2)
            let length = hypot(end.x - middle.x, end.y - middle.y)
            let ahead = CGVector(dx: (end.x - middle.x) / length, dy: (end.y - middle.y) / length)
            func past(_ p: CGPoint) -> CGFloat { (p.x - end.x) * ahead.dx + (p.y - end.y) * ahead.dy }
            #expect(past(shape.head[1]) < 0 && past(shape.head[2]) < 0)
            #expect(past(shape.line.last ?? path[0]) + wide / 2 <= 0, "\(path)")
        }
    }

    @Test func theLineStillStartsAtTheDotAndMeetsTheHead() {
        let shape = ArrowShape(along: [CGPoint(x: 0, y: 0), CGPoint(x: 50, y: 0), CGPoint(x: 100, y: 0)], wide: 5, straight: 10)
        #expect(shape.line.first == CGPoint(x: 0, y: 0))
        #expect(shape.line.last!.x >= shape.head[1].x)
    }
}
