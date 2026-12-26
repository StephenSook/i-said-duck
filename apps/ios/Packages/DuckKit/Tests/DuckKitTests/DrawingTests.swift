import Testing
import DuckKit

@Suite("Walls and drawing") struct DrawingTests {
    // A 20 by 20 room with one wall in the middle, from x 8 to 12, top to y 15.
    let room = World(madeUp: true, name: "Test", size: .init(w: 20, h: 20), walls: [
        [Point(x: 8, y: 0), Point(x: 12, y: 0), Point(x: 12, y: 15), Point(x: 8, y: 15)],
    ], places: [])

    @Test func aWallStopsALineThroughItAndALineIntoIt() {
        #expect(room.blocks(from: Point(x: 2, y: 5), to: Point(x: 18, y: 5)))
        #expect(room.blocks(from: Point(x: 2, y: 5), to: Point(x: 10, y: 5)))
        #expect(!room.blocks(from: Point(x: 2, y: 18), to: Point(x: 18, y: 18)))
        #expect(!room.blocks(from: Point(x: 2, y: 2), to: Point(x: 6, y: 12)))
    }

    @Test func aDragIntoAWallStopsAtItAndGoesOnOnceTheWayIsClear() {
        var stroke = Stroke(start: Point(x: 2, y: 10), world: room)
        stroke.begin(at: Point(x: 2, y: 10))
        for x in stride(from: 3.0, through: 18, by: 1) { stroke.move(to: Point(x: x, y: 10)) }
        #expect(stroke.path.last == Point(x: 7, y: 10))
        #expect(stroke.touchedWall)
        for y in stride(from: 11.0, through: 18, by: 1) { stroke.move(to: Point(x: 7, y: y)) }
        stroke.move(to: Point(x: 18, y: 18))
        #expect(stroke.path.last == Point(x: 18, y: 18))
        for (a, b) in zip(stroke.path, stroke.path.dropFirst()) { #expect(!room.blocks(from: a, to: b)) }
    }

    @Test func aTapWalksStraightThereUnlessAWallIsInTheWay() {
        var stroke = Stroke(start: Point(x: 2, y: 10), world: room)
        stroke.begin(at: Point(x: 3, y: 18))
        #expect(stroke.path == [Point(x: 2, y: 10), Point(x: 3, y: 18)])
        stroke.begin(at: Point(x: 18, y: 10))
        #expect(stroke.path == [Point(x: 2, y: 10)])
        #expect(stroke.touchedWall)
    }

    @Test func aNewDragStartsAgainFromTheDot() {
        var stroke = Stroke(start: Point(x: 2, y: 10), world: room)
        stroke.begin(at: Point(x: 2, y: 10))
        stroke.move(to: Point(x: 5, y: 10))
        stroke.begin(at: Point(x: 2.5, y: 10))
        #expect(stroke.path == [Point(x: 2, y: 10)])
    }

    @Test func aLineNeverLeavesTheMap() {
        var stroke = Stroke(start: Point(x: 2, y: 10), world: room)
        stroke.begin(at: Point(x: 2, y: 10))
        stroke.move(to: Point(x: -5, y: 10))
        #expect(stroke.path == [Point(x: 2, y: 10)])
    }

    @Test func lengthAndPointsAlongAPath() {
        let path = [Point(x: 0, y: 0), Point(x: 3, y: 4), Point(x: 3, y: 9)]
        #expect(path.metres == 10)
        #expect(path.point(at: 0) == Point(x: 0, y: 0))
        #expect(path.point(at: 0.75) == Point(x: 3, y: 6.5))
        #expect(path.point(at: 1) == Point(x: 3, y: 9))
        #expect(path.first(share: 0.75) == [Point(x: 0, y: 0), Point(x: 3, y: 4), Point(x: 3, y: 6.5)])
    }
}
