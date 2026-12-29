import Foundation

/// Only floors and walks ever cross from the site's season into a room.
struct Season: Sendable {
    private let worlds: [World]
    private let walks: [String: [Place]]

    init(maps: Data, world: Data, places: Data) throws {
        struct Maps: Decodable {
            let madeUp: Bool
            let maps: [Floor]
            let note: String?
            let examples: [Example]?
            struct Example: Decodable {
                let map, habitId: String
                let early, later, others: Count
            }
        }
        struct Places: Decodable {
            let madeUp: Bool
            let places: [String: [Place]]
        }
        let decoder = JSONDecoder()
        let index = try decoder.decode(Maps.self, from: maps)
        let first = try decoder.decode(Floor.self, from: world)
        let paths = try decoder.decode(Places.self, from: places)
        worlds = [first.world] + index.maps.map(\.world)
        walks = paths.places
        guard paths.madeUp == index.madeUp, worlds.allSatisfy({ $0.madeUp == index.madeUp }),
              Set(worlds.map(\.name)).count == worlds.count,
              index.note.map(validName) ?? true,
              index.examples.map({ (2...256).contains($0.count) && $0.allSatisfy { validName($0.map) && validName($0.habitId) } }) ?? true
        else { throw invalidSeason }
        for (id, list) in walks {
            guard validName(id), (1...256).contains(list.count), Set(list.map(\.name)).count == list.count else { throw invalidSeason }
            for place in list {
                guard validName(place.name), validFloorLevel(place.level), validPoint(place.at), place.routeFrom.count == Seat.allCases.count,
                      place.routeFrom.values.allSatisfy({ (1...512).contains($0.count) && $0.last == place.at && $0.allSatisfy(validPoint) })
                else { throw invalidSeason }
            }
        }
        try checkKeys(maps: maps, world: world, places: places)
    }

    func map(for scene: PublicScene, constants: Constants) throws -> LiveMap {
        guard let world = worlds.first(where: { $0.name == scene.map && $0.madeUp == scene.madeUp }),
              scene.players.allSatisfy({ world.contains($0.at) }) else { throw invalidSeason }
        let stored = walks[scene.id]
        // A live scene can share an id with practice but start at different dots.
        let matches = stored?.count == world.places.count && stored?.allSatisfy { place in
            world.places.contains { $0.name == place.name && $0.at == place.at && $0.level == place.level } &&
            place.routeFrom.allSatisfy { seat, path in path.first == scene.start(of: seat) }
        } == true
        if matches, let stored {
            for path in stored.flatMap({ $0.routeFrom.values }) {
                try Task.checkCancellation()
                guard path.allSatisfy(world.contains), zip(path, path.dropFirst()).allSatisfy({ !world.blocks(from: $0, to: $1) })
                else { throw invalidSeason }
            }
        }
        return LiveMap(world: world, constants: constants, scene: scene, stored: matches ? stored : nil, fromSite: true)
    }
}

private let invalidSeason = URLError(.cannotParseResponse)

private func validName(_ name: String) -> Bool {
    !name.isEmpty && name.utf16.count <= 256 && name == name.trimmingCharacters(in: .whitespacesAndNewlines)
        && name.rangeOfCharacter(from: .controlCharacters) == nil
}

func validLevel(_ level: Int?) -> Bool { level.map { (-9...9).contains($0) } ?? false }
/// The website lets a place in the season file stand on level 10. An arrow may not end there.
private func validFloorLevel(_ level: Int?) -> Bool { level == 10 || validLevel(level) }
func validPoint(_ p: Point) -> Bool { (0...1000).contains(p.x) && (0...1000).contains(p.y) }

private struct Floor: Decodable {
    let world: World

    init(from decoder: Decoder) throws {
        struct Extra: Decodable {
            struct Starts: Decodable { let attack, defence: Point }
            let starts: Starts?
        }
        let floor = try World(from: decoder)
        let size = floor.size
        guard validName(floor.name), [size.w, size.h].allSatisfy({ (1...1000).contains($0) && $0.rounded() == $0 }),
              floor.walls.count <= 256, floor.walls.allSatisfy({ (3...512).contains($0.count) && $0.allSatisfy(floor.contains) }),
              (1...256).contains(floor.places.count), Set(floor.places.map(\.name)).count == floor.places.count,
              floor.places.allSatisfy({ validName($0.name) && validFloorLevel($0.level) && floor.contains($0.at) })
        else { throw invalidSeason }
        if let starts = try Extra(from: decoder).starts {
            guard floor.contains(starts.attack), floor.contains(starts.defence) else { throw invalidSeason }
        }
        world = floor
    }
}

// Codable ignores extra fields. Reject them before accepting a season, including on nested points.
private func checkKeys(maps: Data, world: Data, places: Data) throws {
    typealias Row = [String: Any]
    func row(_ data: Data) throws -> Row {
        guard let value = try JSONSerialization.jsonObject(with: data) as? Row else { throw invalidSeason }
        return value
    }
    func point(_ value: Any?) -> Bool { (value as? Row)?.count == 2 }
    func floor(_ item: Row) -> Bool {
        guard item.count == (item["starts"] == nil ? 5 : 6), (item["size"] as? Row)?.count == 2,
              let walls = item["walls"] as? [[Row]], walls.allSatisfy({ $0.allSatisfy(point) }),
              let names = item["places"] as? [Row], names.allSatisfy({ $0.count == 3 && point($0["at"]) }) else { return false }
        if item["starts"] == nil { return true }
        guard let starts = item["starts"] as? Row else { return false }
        return starts.count == 2 && starts.values.allSatisfy(point)
    }
    let index = try row(maps)
    let paths = try row(places)
    guard Set(index.keys).isSubset(of: ["madeUp", "maps", "note", "examples"]),
          !(index["note"] is NSNull), !(index["examples"] is NSNull),
          let floors = index["maps"] as? [Row], floors.allSatisfy(floor), try floor(row(world)),
          paths.count == 2, let lists = paths["places"] as? [String: [Row]] else { throw invalidSeason }
    for example in index["examples"] as? [Row] ?? [] {
        guard example.count == 5, ["early", "later", "others"].allSatisfy({ key in
            guard let count = example[key] as? Row else { return false }
            return Set(count.keys) == ["hits", "rounds", "series", "from", "to"] && !(count["series"] is NSNull)
        }) else { throw invalidSeason }
    }
    for list in lists.values {
        for place in list {
            guard place.count == 4, point(place["at"]), let routes = place["routeFrom"] as? [String: [Row]],
                  Set(routes.keys) == ["1", "2", "3", "4", "5"], routes.values.allSatisfy({ $0.allSatisfy(point) })
            else { throw invalidSeason }
        }
    }
}
