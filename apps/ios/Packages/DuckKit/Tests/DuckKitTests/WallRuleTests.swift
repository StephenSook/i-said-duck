import Foundation
import Testing
@testable import DuckKit

@Suite struct WallRuleTests {
    @Test func sharedWallCases() throws {
        struct Sample: Decodable {
            struct Map: Decodable {
                struct Case: Decodable {
                    let name: String
                    let path: [Point]
                    let throughWall: Bool
                }
                let world: World
                let cases: [Case]
            }
            let madeUp: Bool
            let maps: [Map]
        }
        let data = try Data(contentsOf: madeUpFolder.appending(path: "wall-cases.json"))
        let sample = try JSONDecoder().decode(Sample.self, from: data)
        try #require(sample.madeUp && !sample.maps.isEmpty)
        for map in sample.maps {
            try #require(map.world.madeUp && !map.cases.isEmpty)
            let floor = FollowMap(map.world)
            for row in map.cases {
                #expect(floor.throughWall(row.path) == row.throughWall, "\(map.world.name) \(row.name)")
            }
        }
    }

    @Test func soloTakesDrawnArrows() throws {
        let content = try #require(try madeUp().examples.first { $0.world.name == "courtyard" })
        var seed = 73
        func random() -> Double {
            seed = seed * 16807 % 2147483647
            return Double(seed) / 2147483647
        }
        var refused = 0
        for i in 0..<600 {
            // The sloping face from (66, 38) to (64, 42), just beside it, or open floor.
            let t = (1 + floor(random() * 1023)) / 1024
            let face = between(Point(x: 66, y: 38), Point(x: 64, y: 42), t)
            let offset = switch i % 3 {
            case 0: 0.0
            case 1: (random() - 0.5) * 0.6
            default: 1 + random() * 3
            }
            let dot = Point(x: face.x + offset, y: face.y)
            var stroke = Stroke(start: dot, world: content.world, most: content.constants.maxPoints)
            stroke.move(to: Point(x: 72 + random() * 6, y: 30 + random() * 18))
            stroke.move(to: Point(x: 64 + random() * 14, y: 40 + random() * 10), metresPerPixel: 0.2)
            do {
                try content.check(Draft(path: stroke.path), start: dot, endsAt: 60)
            } catch {
                guard error == .wall else { throw error }
                if refused == 0 { print("First wall refusal \(i): \(stroke.path)") }
                refused += 1
            }
        }
        print("Solo wall refusals: \(refused) of 600")
        #expect(refused <= 1)
    }
}
