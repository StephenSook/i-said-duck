import CoreGraphics
import Testing
import DuckKit

@Suite("Labels on the reveal") struct LabelTests {
    let map = CGRect(x: 0, y: 0, width: 360, height: 246)
    let size = CGSize(width: 52, height: 24)

    @Test func largeSetupLabelFitsBothMaps() throws {
        let examples = try madeUp().examples
        #expect(examples.count == 2)
        for example in examples {
            for width in [320.0, 390, 768, 1366] {
                let unit = (width - 80) / example.world.size.w
                let bounds = CGRect(x: 0, y: 0, width: width - 80, height: example.world.size.h * unit).insetBy(dx: 4, dy: 4)
                for round in example.scenes.prefix(2) {
                    let people = round.scene.players.map {
                        CGRect(x: $0.x * unit - 26, y: $0.y * unit - 17, width: 52, height: 34)
                    }
                    let ring = round.spot.reduce(CGRect.null) { $0.union(CGRect(x: $1.x * unit, y: $1.y * unit, width: 0, height: 0)) }
                    for size in [CGSize(width: 176, height: 28), CGSize(width: 340, height: 46)] {
                        let box = spotLabel(by: ring, size: size, in: bounds, people: people)
                        #expect(box.width > 0)
                        #expect(bounds.contains(box))
                        #expect(!people.contains(where: { $0.intersects(box) }))
                    }
                }
            }
        }
    }

    @Test func fiveArrowsToOnePlaceStillGetFiveReadableLabels() {
        let ends = Array(repeating: CGPoint(x: 188, y: 91), count: 5)
        let spots = placeLabels(at: ends, size: size, in: map, avoiding: [CGRect(x: 130, y: 113, width: 116, height: 20)])
        #expect(spots.count == 5)
        for (i, a) in spots.enumerated() {
            #expect(map.contains(a))
            for b in spots.dropFirst(i + 1) { #expect(!a.intersects(b)) }
        }
    }

    @Test func aLabelMovesOffALineWhenThereIsRoom() {
        let line = stride(from: 20.0, through: 180, by: 5).map { CGPoint(x: $0, y: 120) }
        let spot = placeLabels(at: [CGPoint(x: 180, y: 120)], size: size, in: map, avoiding: [], trails: line)[0]
        #expect(!line.contains(where: spot.contains))
    }

    /// Very large text on a phone: every round, with all five arrows ending at the same place.
    @Test func veryLargeLabelsDoNotCoverAPersonOrEachOther() throws {
        let content = try madeUp()
        let unit = 338 / content.world.size.w
        let phone = CGRect(x: 0, y: 0, width: 338, height: content.world.size.h * unit)
        func at(_ p: Point) -> CGPoint { CGPoint(x: p.x * unit, y: p.y * unit) }
        for scene in content.scenes.map(\.scene) {
            let people = scene.players.map { CGRect(x: at($0.at).x - 16, y: at($0.at).y - 16, width: 32, height: 32) }
            for place in content.places[scene.id]! {
                let walks = Seat.allCases.compactMap { place.routeFrom[$0] }
                #expect(walks.count == 5)
                let trails = walks.flatMap { walk in (0...40).compactMap { walk.point(at: Double($0) / 40).map(at) } }
                let spots = placeLabels(at: walks.map { at($0.last!) }, size: CGSize(width: 71, height: 29), in: phone, avoiding: people, trails: trails)
                for (i, a) in spots.enumerated() {
                    #expect(phone.contains(a))
                    for b in people + spots.dropFirst(i + 1) { #expect(!a.intersects(b), "\(scene.id), \(place.name), seat \(i + 1)") }
                }
            }
        }
    }

    @Test func aLabelNearTheEdgeStaysOnTheMap() {
        let corners = [CGPoint(x: 1, y: 1), CGPoint(x: 359, y: 1), CGPoint(x: 1, y: 245), CGPoint(x: 359, y: 245)]
        for spot in placeLabels(at: corners, size: size, in: map, avoiding: []) { #expect(map.contains(spot)) }
    }

    /// Seen on a real iPhone: the word under the ring hid the end of an arrow that stopped there.
    @Test func theWordUnderTheRingMovesWhenAnArrowEndsThere() {
        let ring = CGRect(x: 166, y: 136, width: 36, height: 36), word = CGSize(width: 134, height: 20)
        let middle = CGPoint(x: ring.midX, y: ring.midY)
        func place(_ taken: [CGRect], _ line: [CGPoint]) -> CGRect {
            placeLabels(at: [middle], size: word, in: map.insetBy(dx: 4, dy: 4), avoiding: taken + [ring], trails: line, gap: ring.height / 2 + 4)[0]
        }
        let free = place([], [])
        #expect(abs(free.midX - ring.midX) < 1 && free.minY > ring.maxY && free.minY - ring.maxY < 6)
        let head = CGRect(x: 200, y: 180, width: 18, height: 18)
        let line = (0...40).map { CGPoint(x: 95 + 2.9 * Double($0), y: 227 - 0.95 * Double($0)) }
        let moved = place([head], line)
        #expect(!moved.intersects(head) && !moved.intersects(ring))
        #expect(!line.contains(where: moved.contains))
        #expect(map.contains(moved))
    }
}
