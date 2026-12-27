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

    /// A move of a metre is an answer too. Nothing may hide where it goes or whose it is.
    @Test func aShortMoveKeepsItsStartAndItsEndAndShowsBothTheNumberAndTheWay() {
        let start = CGPoint(x: 100, y: 100)
        let name = CGSize(width: 34, height: 21)
        // 4.3 points is one metre, the shortest path the app takes, on a map 326 points wide.
        var (ticks, heads) = (0, 0)
        for k in 0..<16 { for far in [4.3, 7, 11, 13, 17, 20] { for turn in [false, true] {
            let way = Double(k) * .pi / 8
            func on(_ d: Double) -> CGPoint { CGPoint(x: 100 + cos(way) * d, y: 100 + sin(way) * d) }
            // Straight there, or out and back to the same place.
            let path = turn ? [start, on(70), on(far)] : [start, on(far)]
            guard let move = ShortMove(from: start, head: ArrowShape(along: path, wide: 5, straight: 10).head, text: 12, name: name) else { continue }
            #expect(hypot(move.mark[0].x - on(far).x, move.mark[0].y - on(far).y) < 0.001)
            #expect(hypot(move.number.x - start.x, move.number.y - start.y) <= 12 * 0.35 + 0.001)
            var middle = move.mark[0]
            if move.isTick { middle = CGPoint(x: (middle.x + move.mark[1].x + move.mark[5].x) / 3, y: (middle.y + move.mark[1].y + move.mark[5].y) / 3) }
            #expect(hypot(move.number.x - middle.x, move.number.y - middle.y) > 12 * 0.45, "\(k) \(far) \(turn)")
            if move.isTick { ticks += 1 } else { heads += 1 }
        } } }
        #expect(ticks > 50 && heads > 20)
        #expect(ShortMove(from: start, head: ArrowShape(along: [start, CGPoint(x: 180, y: 100)], wide: 5, straight: 10).head, text: 12, name: name) == nil)
    }
}
