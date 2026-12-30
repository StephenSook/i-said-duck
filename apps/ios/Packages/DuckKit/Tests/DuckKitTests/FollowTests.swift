import Foundation
import Testing
@testable import DuckKit

private func p(_ x: Double, _ y: Double) -> Point { Point(x: x, y: y) }

// Same invented floor and order as web/src/map/orchard.fixture.ts.
private struct Shed {
    let x, y, door: Double
    var wall: [Point] {
        var points = [p(x, y), p(x + 38, y), p(x + 38, y + 1)]
        for dx in [30.0, 26, 22, 9, 5] {
            let end = dx > 10 ? min(114, y + 36) - door : y + 23
            points += [p(x + dx + 1, y + 1), p(x + dx + 1, end), p(x + dx, end), p(x + dx, y + 1)]
        }
        return points + [p(x, y + 1)]
    }
}

private let sheds = [7.0, 43, 79].flatMap { y in
    [4.0, 45, 85].enumerated().map { Shed(x: $1, y: y, door: Double($0 + 2)) }
}

private let orchard: World = {
    func box(_ x: Double, _ y: Double, _ w: Double, _ h: Double) -> [Point] {
        [p(x, y), p(x + w, y), p(x + w, y + h), p(x, y + h)]
    }
    let border = [box(0, 0, 125, 1), box(0, 114, 125, 1), box(0, 1, 1, 113), box(124, 1, 1, 113)]
    return World(madeUp: true, name: "orchard", size: .init(w: 125, h: 115), walls: border + sheds.map(\.wall), places: [])
}()

@Suite struct FollowTests {
    @Test func everySharedCase() throws {
        struct Sample: Decodable {
            struct Case: Decodable {
                let map: String
                let start: Point
                let fingers, expected: [Point]
                let metresPerPixel: Double
            }
            struct Lift: Decodable {
                let end, finger: Point
                let full, expected: Bool
            }
            let lifts: [Lift]
            let madeUp: Bool
            let cases: [Case]
        }
        let file = try #require(Bundle.module.url(forResource: "follow-cases", withExtension: "json"))
        let data = try Data(contentsOf: file)
        #expect(data == (try Data(contentsOf: madeUpFolder.appending(path: "follow-cases.json"))))
        let sample = try JSONDecoder().decode(Sample.self, from: data)
        try #require(sample.madeUp && sample.cases.count >= 8)
        let content = try madeUp()
        try #require(!sample.lifts.isEmpty)
        for lift in sample.lifts {
            let line = Stroke(start: lift.end, world: content.world, most: lift.full ? 1 : content.constants.maxPoints)
            #expect(line.stoppedShort(at: lift.finger) == lift.expected)
        }
        for row in sample.cases {
            let world = try #require([content.world, orchard].first { $0.name == row.map })
            var stroke = Stroke(start: row.start, world: world, most: content.constants.maxPoints)
            for (i, finger) in row.fingers.enumerated() {
                stroke.move(to: finger, metresPerPixel: row.metresPerPixel, ms: Double(i))
            }
            // A start on a wall's face touches it. That first step still may not go through.
            #expect(!zip(stroke.path, stroke.path.dropFirst()).contains { stroke.floor.touches($0, $0) ? stroke.floor.world.blocks(from: $0, to: $1) : stroke.floor.touches($0, $1) })
            #expect(stroke.path == row.expected)
        }
    }

    @Test func arrowCentreLineKeepsTheBend() {
        var stroke = Stroke(start: p(12, 29), world: orchard, most: 600)
        stroke.move(to: p(15, 29))
        stroke.move(to: p(15, 18))
        #expect(stroke.path.count == 5)
        var crossings = 0
        for step in 1...100 {
            let path = stroke.path.first(share: Double(step) / 100)
            let shape = ArrowShape(path: path, wide: 5, unit: 2.7, world: orchard)
            let line = (shape.line + [shape.head[0]]).map { p($0.x / 2.7, $0.y / 2.7) }
            if zip(line, line.dropFirst()).contains(where: { stroke.floor.touches($0, $1) }) { crossings += 1 }
        }
        #expect(crossings == 0)
    }

    @Test func movingAlongTheSameFaceIsNotARefusal() throws {
        let content = try madeUp()
        var stroke = Stroke(start: p(6, 6), world: content.world, most: content.constants.maxPoints)
        stroke.move(to: p(24.7, 6), metresPerPixel: 0.2, ms: 10)
        stroke.move(to: p(25.8, 6), metresPerPixel: 0.2, ms: 20)
        #expect(!stroke.touchedWall)
        #expect(stroke.path.last == p(24.7, 6))
        stroke.move(to: p(25.8, 8), metresPerPixel: 0.2, ms: 30)
        #expect(stroke.path.last == p(24.95, 8))
        let previous = stroke.path
        stroke.begin(at: p(25.8, 8))
        #expect(stroke.touchedWall && stroke.path == previous)
        #expect(stroke.times == [0, 10, 30])
    }

    @Test func detourLimitAndClock() {
        var stroke = Stroke(start: p(12, 15), world: orchard, most: 3)
        stroke.move(to: p(15, 15), metresPerPixel: 1, ms: 10)
        #expect(stroke.touchedWall && stroke.path.count == 1)
        stroke.move(to: p(12, 29), metresPerPixel: 1, ms: 30)
        stroke.move(to: p(15, 29), metresPerPixel: 1, ms: 15)
        #expect(stroke.atLimit && stroke.times == [0, 30, 30])
        #expect(stroke.path.last == p(12.5, 30.5))
        stroke.move(to: p(15, 29), metresPerPixel: 1, ms: 50)
        #expect(stroke.path.count == 3)
        var tap = Stroke(start: p(12, 20), world: orchard, most: 600)
        tap.begin(at: p(105, 90))
        #expect(tap.path.last == p(105, 90))
        #expect(!zip(tap.path, tap.path.dropFirst()).contains { tap.floor.touches($0, $1) })
    }

    @Test func orchardDrags() throws {
        let most = try madeUp().constants.maxPoints
        let scale = 1.0 / 2.7
        print("| Maximum error in pixels | Drags | Misses | Wall crossings | Moves | 95th percentile in ms |")
        print("|---|---|---|---|---|---|")
        for pixels in [0, 4, 8, 12] {
            var seed = 27122026
            func random() -> Double {
                seed = seed * 16807 % 2147483647
                return Double(seed) / 2147483647
            }
            var misses = 0, crossings = 0
            var times: [Double] = []
            for i in 0..<220 {
                let shed = sheds[i % 6]
                let offset = [5.0, 9, 22, 26, 30][Int(random() * 5)]
                let edge = shed.y + (offset > 10 ? 36 - shed.door : 23)
                let left = shed.x + offset - 1.5, right = left + 4
                var turns = [p(left, edge - 8 - random() * 10), p(left, edge + 1),
                             p(right, edge + 1), p(right, edge - 8 - random() * 10)]
                if random() < 0.5 { turns.reverse() }
                var stroke = Stroke(start: turns[0], world: orchard, most: most)
                for (a, b) in zip(turns, turns.dropFirst()) {
                    let steps = Int(ceil(metres(a, b) / 1.2))
                    for k in 1...steps {
                        let angle = random() * .pi * 2
                        let error = random() * Double(pixels) * scale
                        let x = a.x + (b.x - a.x) * Double(k) / Double(steps)
                        let y = a.y + (b.y - a.y) * Double(k) / Double(steps)
                        let finger = p(x + cos(angle) * error, y + sin(angle) * error)
                        // The time this thread works. A clock on the wall also counts the wait for the other suites.
                        let start = clock_gettime_nsec_np(CLOCK_THREAD_CPUTIME_ID)
                        stroke.move(to: finger, metresPerPixel: scale, ms: Double(times.count))
                        times.append(Double(clock_gettime_nsec_np(CLOCK_THREAD_CPUTIME_ID) - start) / 1e6)
                    }
                }
                #expect(stroke.times.count == stroke.path.count)
                #expect(stroke.times == stroke.times.sorted())
                if metres(stroke.path.last!, turns[3]) > 5 { misses += 1 }
                if zip(stroke.path, stroke.path.dropFirst()).contains(where: { orchard.blocks(from: $0, to: $1) || stroke.floor.touches($0, $1) }) { crossings += 1 }
            }
            let p95 = times.sorted()[Int(ceil(Double(times.count) * 0.95)) - 1]
            print("| \(pixels) | 220 | \(misses) | \(crossings) | \(times.count) | \(String(format: "%.4f", p95)) |")
            #expect(times.count == 6163)
            #expect(crossings == 0)
            #expect(misses <= 6)
            #expect(p95 < 4)
        }
    }
}
