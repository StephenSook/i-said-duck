import CoreGraphics
import Testing
import DuckKit

@Suite("Labels on the reveal") struct LabelTests {
    let map = CGRect(x: 0, y: 0, width: 360, height: 246)
    let size = CGSize(width: 52, height: 24)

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

    @Test func aLabelNearTheEdgeStaysOnTheMap() {
        let corners = [CGPoint(x: 1, y: 1), CGPoint(x: 359, y: 1), CGPoint(x: 1, y: 245), CGPoint(x: 359, y: 245)]
        for spot in placeLabels(at: corners, size: size, in: map, avoiding: []) { #expect(map.contains(spot)) }
    }
}
