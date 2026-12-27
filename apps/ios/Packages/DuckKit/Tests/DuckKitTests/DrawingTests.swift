import Foundation
import Testing
@testable import DuckKit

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

    // Keep the refusal tests beyond the new detour budget.
    let longWall = World(madeUp: true, name: "Long", size: .init(w: 20, h: 40), walls: [
        [Point(x: 8, y: 0), Point(x: 12, y: 0), Point(x: 12, y: 32), Point(x: 8, y: 32)],
    ], places: [])

    @Test func aDragIntoAWallStopsAtItAndGoesOnOnceTheWayIsClear() {
        var stroke = Stroke(start: Point(x: 2, y: 10), world: longWall, most: 600)
        stroke.begin(at: Point(x: 2, y: 10))
        for x in stride(from: 3.0, through: 18, by: 1) { stroke.move(to: Point(x: x, y: 10)) }
        #expect(stroke.path.last == Point(x: 7, y: 10))
        #expect(stroke.touchedWall)
        for y in stride(from: 11.0, through: 34, by: 1) { stroke.move(to: Point(x: 7, y: y)) }
        stroke.move(to: Point(x: 18, y: 34))
        #expect(stroke.path.last == Point(x: 18, y: 34))
        for (a, b) in zip(stroke.path, stroke.path.dropFirst()) { #expect(!longWall.blocks(from: a, to: b)) }
    }

    @Test func aTapWalksStraightThereUnlessAWallIsInTheWay() {
        var stroke = Stroke(start: Point(x: 2, y: 10), world: longWall, most: 600)
        stroke.begin(at: Point(x: 18, y: 10))
        #expect(stroke.path == [Point(x: 2, y: 10)])
        #expect(stroke.touchedWall)
        stroke.begin(at: Point(x: 3, y: 18))
        #expect(stroke.path == [Point(x: 2, y: 10), Point(x: 3, y: 18)])
    }

    @Test func aBlockedTapKeepsTheArrowUntilTheNextTapOrDrag() throws {
        let dot = Point(x: 2, y: 10)
        let walk = [dot, Point(x: 3, y: 18), Point(x: 7, y: 18)]
        var stroke = Stroke(start: dot, world: longWall, most: 600)
        stroke.take(walk)
        stroke.begin(at: Point(x: 18, y: 10))
        #expect(stroke.touchedWall)
        #expect(stroke.path == walk)
        let content = try madeUp()
        #expect(content.constants.fault(in: Draft(path: stroke.path), roundEndsAt: 18) == nil)

        var drag = stroke
        stroke.begin(at: Point(x: 3, y: 2))
        #expect(stroke.path == [dot, Point(x: 3, y: 2)])
        #expect(!stroke.touchedWall)
        drag.begin(at: dot)
        drag.move(to: Point(x: 5, y: 10))
        #expect(drag.path == [dot, Point(x: 5, y: 10)])
        #expect(!drag.touchedWall)
    }

    @Test func aNewDragStartsAgainFromTheDot() {
        var stroke = Stroke(start: Point(x: 2, y: 10), world: room, most: 600)
        stroke.begin(at: Point(x: 2, y: 10))
        stroke.move(to: Point(x: 5, y: 10))
        stroke.begin(at: Point(x: 2.5, y: 10))
        #expect(stroke.path == [Point(x: 2, y: 10)])
    }

    @Test func aLineNeverLeavesTheMap() {
        var stroke = Stroke(start: Point(x: 2, y: 10), world: room, most: 600)
        stroke.begin(at: Point(x: 2, y: 10))
        stroke.move(to: Point(x: -5, y: 10))
        #expect(stroke.path == [Point(x: 2, y: 10)])
    }

    /// A child may draw circles for a minute. What they are told must fit a long line, not a missing one.
    @Test func aLineNeverHoldsMorePointsThanTheContractAllows() throws {
        let content = try madeUp()
        var stroke = Stroke(start: Point(x: 2, y: 10), world: room, most: content.constants.maxPoints)
        stroke.begin(at: Point(x: 2, y: 10))
        for step in 1...2000 { stroke.move(to: Point(x: 4 + 2 * cos(Double(step) / 3), y: 10 + 2 * sin(Double(step) / 3))) }
        #expect(stroke.path.count == 600)
        #expect(content.constants.fault(in: Draft(path: stroke.path), roundEndsAt: 19) == .loops)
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
