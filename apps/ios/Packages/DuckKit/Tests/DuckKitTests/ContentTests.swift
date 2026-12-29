import Foundation
import Testing
import DuckKit

@Suite("The shared made-up files") struct ContentTests {
    @Test func packedRoundsMustFitThePicker() throws {
        var changed = false
        #expect(throws: (any Error).self) {
            _ = try Content(folder: madeUpFolder, constants: constantsFile) { file in
                let data = try Data(contentsOf: file)
                guard file.lastPathComponent == "scenes.json" else { return data }
                var rows = try #require(JSONSerialization.jsonObject(with: data) as? [[String: Any]])
                rows[0]["roundEndsAt"] = 1e300
                changed = true
                return try JSONSerialization.data(withJSONObject: rows)
            }
        }
        #expect(changed)
    }

    @Test func everyFileDecodes() throws {
        let content = try madeUp()
        #expect(content.world.name == "Pondside")
        #expect(content.world.walls.count == 8)
        #expect(content.scenes.count == 4)
        #expect(content.habits.count == 3)
        #expect(content.constants.runSpeed == 5.4)
    }

    @Test func everyRoundHasFiveSeatsAndAPlaceListForEach() throws {
        let content = try madeUp()
        for record in content.scenes {
            #expect(record.scene.players.compactMap(\.seat).sorted() == Seat.allCases)
            let places = try #require(content.places[record.scene.id])
            #expect(places.count == 10)
            for place in places { #expect(Set(place.routeFrom.keys) == Set(Seat.allCases)) }
        }
    }

    @Test func storedWalksStartAtTheDotAndNeverCrossAWall() throws {
        let content = try madeUp()
        var checked = 0
        for record in content.scenes {
            for place in content.places[record.scene.id]! {
                for seat in Seat.allCases {
                    let walk = place.routeFrom[seat]!
                    #expect(walk.first == record.scene.start(of: seat))
                    #expect(walk.last == place.at)
                    for (a, b) in zip(walk, walk.dropFirst()) {
                        #expect(!content.world.blocks(from: a, to: b), "\(record.scene.id) \(place.name) \(seat)")
                        checked += 1
                    }
                }
            }
        }
        #expect(checked > 200)
    }

    @Test func countsAlwaysCarryTheirDates() throws {
        let habit = try #require(try madeUp().habits.first)
        #expect(habit.early.share == "30 of 50 rounds")
        #expect(habit.early.dates == "Jan 10, 2030 to Apr 10, 2030")
        #expect(Count(hits: 1, rounds: 1, from: "2030-01-10", to: "2030-01-10").share == "1 of 1 round")
    }

    @Test(arguments: ["world.json", "habits.json", "scenes.json"])
    func aFileThatDoesNotSayMadeUpIsRefused(file: String) throws {
        let folder = FileManager.default.temporaryDirectory.appending(path: "duck-\(UUID().uuidString)")
        try FileManager.default.copyItem(at: madeUpFolder, to: folder)
        defer { try? FileManager.default.removeItem(at: folder) }
        #expect(throws: Never.self) { try Content(folder: folder, constants: constantsFile) }

        let url = folder.appending(path: file)
        let text = try String(contentsOf: url, encoding: .utf8)
        let changed = text.replacing(/"madeUp":\s*true/, with: "\"madeUp\": false")
        #expect(changed != text)
        try changed.write(to: url, atomically: true, encoding: .utf8)
        #expect(throws: ContentFault.notMadeUp(file)) { try Content(folder: folder, constants: constantsFile) }
    }
}
