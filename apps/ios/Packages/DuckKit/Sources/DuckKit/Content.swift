import Foundation

public enum ContentFault: Error, Equatable {
    case notMadeUp(String)
    case notComplete(String)
}

private struct Openings: Decodable {
    struct Pair: Decodable {
        let rounds: [String]
        let how, why: String
        let words, place: String?
    }
    let madeUp: Bool
    let pairs: [Pair]
}

public struct Opening: Sendable {
    public let first, words, why: String
    public let place: String?
    public let goal: Goal
    public let team, ability: String
    let early: Count
    public var label: String { place ?? team }
}

struct PracticeIndex: Decodable {
    let madeUp: Bool
    let examples: [Entry]

    struct Entry: Decodable, Equatable {
        let map, team, habitId, words: String
        let rounds: [String]
        let early, later, others: Count

        init(_ content: Content) {
            let h = content.habit(content.scenes[0].habitId)
            map = content.world.name
            team = h.team
            habitId = h.id
            words = Sentences.firstWords(h.ability)
            rounds = content.scenes.map(\.scene.id)
            early = h.early
            later = h.later
            others = h.others
        }
    }
}

/// A room sees only one map. The original bundle also knows which other maps can start a room.
public struct Content: Sendable {
    public let world: World
    public let habits: [Habit]
    public let scenes: [SceneRecord]
    public let places: [String: [Place]]
    public let constants: Constants
    public let sceneFile: String
    var isExtra: Bool { sceneFile != "scenes.json" }
    private var openings: [String: Opening] = [:]
    public func opening(_ id: String) -> Opening { openings[id]! }

    public func choices(played: Set<String> = [], after: String? = nil) -> [SceneRecord] {
        var available = scenes.filter { !played.contains($0.scene.id) }
        if let partner = scenes.first(where: { $0.scene.id == after })?.similarId,
           let index = available.firstIndex(where: { $0.scene.id == partner }) {
            let next = available.remove(at: index)
            available.insert(next, at: 0)
        }
        var offered = Set<String>()
        return available.filter { offered.insert(opening($0.scene.id).first).inserted }
    }
    private var extra: [Content] = []
    public var examples: [Content] { [self] + extra }
    public var introduction: String { "\(habit(scenes[0].habitId).team) on \(world.name.capitalized)." }

    public init(folder: URL, constants file: URL, load: (URL) throws -> Data = { try Data(contentsOf: $0) }) throws {
        struct Habits: Decodable { let madeUp: Bool; let habits: [Habit] }
        struct Maps: Decodable { let madeUp: Bool; let maps: [World] }
        struct Pair: Decodable { let madeUp: Bool; let scenes: [SceneRecord]; let places: [String: [Place]] }
        func read<T: Decodable>(_ type: T.Type, _ name: String) throws -> T {
            try JSONDecoder().decode(type, from: load(folder.appending(path: name)))
        }
        let season = try read(Habits.self, "habits.json")
        guard season.madeUp else { throw ContentFault.notMadeUp("habits.json") }
        let openings = try read(Openings.self, "openings.json")
        guard openings.madeUp else { throw ContentFault.notMadeUp("openings.json") }
        try self.init(world: read(World.self, "world.json"), habits: season.habits,
                      scenes: read([SceneRecord].self, "scenes.json"), places: read([String: [Place]].self, "places.json"),
                      constants: JSONDecoder().decode(Constants.self, from: load(file)), openings: openings, sceneFile: "scenes.json")

        // Older bundles have no index. A damaged extra file cannot disable the first practice.
        guard let index = try? read(PracticeIndex.self, "practices.json"), index.madeUp,
              index.examples.first == PracticeIndex.Entry(self), index.examples.count == 2,
              let maps = try? read(Maps.self, "maps.json"), maps.madeUp,
              let other = try? read(Habits.self, "season/habits.json"), other.madeUp,
              let pair = try? read(Pair.self, "season/rooftops.json"), pair.madeUp else { return }
        let entry = index.examples[1]
        let floors = maps.maps.filter { $0.name == entry.map }
        let matching = other.habits.filter { $0.id == entry.habitId }
        guard entry.map != world.name, floors.count == 1, matching.count == 1,
              Set(entry.rounds).isDisjoint(with: places.keys),
              let next = try? Content(world: floors[0], habits: matching, scenes: pair.scenes,
                                      places: pair.places, constants: constants, openings: openings, sceneFile: "season/rooftops.json"),
              PracticeIndex.Entry(next) == entry else { return }
        extra = [next]

        // The website adds the turret to the floor from the walks for this practice.
        guard let rounds = try? read([SceneRecord].self, "season/scenes.json"), let first = rounds.first,
              let walks = try? read([String: [Place]].self, "season/places.json"), let names = walks[first.scene.id],
              let floor = maps.maps.first(where: { $0.name == first.scene.map }),
              !examples.contains(where: { $0.world.name == floor.name || !Set($0.places.keys).isDisjoint(with: walks.keys) })
        else { return }
        let court = World(madeUp: floor.madeUp, name: floor.name, size: floor.size, walls: floor.walls,
                          places: names.map { World.Name(name: $0.name, at: $0.at, level: $0.level) })
        if let practice = try? Content(world: court, habits: other.habits.filter { $0.id == first.habitId },
                                       scenes: rounds, places: walks, constants: constants, openings: openings, sceneFile: "season/scenes.json") {
            extra.append(practice)
        }
    }

    func withRecordings(_ data: Data) throws -> Content {
        struct Released: Decodable {
            let madeUp: Bool
            let habits: [Habit]
            let scenes: [SceneRecord]
            let places: [String: [Place]]
        }
        let file = try JSONDecoder().decode(Released.self, from: data)
        guard file.madeUp, Set(places.keys).isDisjoint(with: file.places.keys) else {
            throw ContentFault.notComplete("released.json")
        }
        guard !file.scenes.isEmpty else { return self }
        return try Content(world: world, habits: habits + file.habits, scenes: scenes + file.scenes,
                           places: places.merging(file.places) { old, _ in old }, constants: constants,
                           openings: nil, sceneFile: sceneFile)
    }

    private init(world: World, habits: [Habit], scenes: [SceneRecord], places: [String: [Place]], constants: Constants,
                 openings: Openings?, sceneFile: String) throws {
        self.sceneFile = sceneFile
        self.world = world
        self.habits = habits
        self.scenes = scenes
        self.places = places
        self.constants = constants
        guard world.madeUp else { throw ContentFault.notMadeUp("world.json") }
        guard scenes.allSatisfy(\.scene.madeUp) else { throw ContentFault.notMadeUp("scenes.json") }
        guard !scenes.isEmpty, places.count == scenes.count, Set(scenes.map(\.scene.id)).count == scenes.count,
              (1...1000).contains(world.size.w), (1...1000).contains(world.size.h), habits.allSatisfy(\.validNumbers),
              (1...256).contains(world.places.count), world.walls.count <= 256,
              world.walls.allSatisfy({ (3...512).contains($0.count) && $0.allSatisfy(world.contains) }),
              Set(world.places.map(\.name)).count == world.places.count else { throw ContentFault.notComplete(world.name) }
        for record in scenes {
            let scene = record.scene
            guard scene.map == world.name, scene.players.compactMap(\.seat).sorted() == Seat.allCases,
                  scene.players.allSatisfy({ world.contains($0.at) && $0.ours == ($0.seat != nil) }),
                  scene.players.count <= 10, validLevel(record.spotLevel),
                  record.entryAt > 0, record.entryAt < record.roundEndsAt, record.roundEndsAt <= 600,
                  let h = habits.first(where: { $0.id == record.habitId }), h.map == world.name,
                  h.spot == record.spot, h.spotLevel == record.spotLevel, (3...512).contains(record.spot.count),
                  record.spot.allSatisfy(world.contains), let walks = places[scene.id],
                  walks.count == world.places.count, Set(walks.map(\.name)).count == walks.count
            else { throw ContentFault.notComplete(scene.id) }
            for place in walks {
                guard validLevel(place.level ?? 0), world.places.contains(where: { $0.name == place.name && $0.at == place.at && $0.level == place.level })
                else { throw ContentFault.notComplete(place.name) }
                for seat in Seat.allCases {
                    guard let path = place.routeFrom[seat], path.count <= 512, path.first == scene.start(of: seat), path.last == place.at,
                          path.allSatisfy(world.contains), zip(path, path.dropFirst()).allSatisfy({ !world.blocks(from: $0, to: $1) })
                    else { throw ContentFault.notComplete(place.name) }
                }
            }
            // A released round may be the only one in its group. Only practice needs a pair.
            guard let openings else { continue }
            let entries = openings.pairs.filter { $0.rounds.contains(scene.id) }
            guard record.similarId != scene.id, let pair = scenes.first(where: { $0.scene.id == record.similarId }),
                  pair.similarId == scene.id, pair.habitId == record.habitId,
                  entries.count == 1, let entry = entries.first, entry.rounds.count == 2,
                  entry.rounds.contains(record.similarId), !entry.why.isEmpty,
                  entry.place.map({ name in walks.contains { $0.name == name } }) ?? true
            else { throw ContentFault.notComplete(scene.id) }
            let goal: Goal
            switch entry.how {
            case "clear-with-ability": goal = .oneClears
            case "go-around": goal = .goAround
            case "ignore": goal = .ignore
            default: throw ContentFault.notComplete(scene.id)
            }
            self.openings[scene.id] = Opening(first: entry.rounds[0], words: entry.words ?? Sentences.firstWords(h.ability),
                                              why: entry.why, place: entry.place, goal: goal, team: h.team, ability: h.ability, early: h.early)
        }
    }

    func record(_ id: String) -> SceneRecord { scenes.first { $0.scene.id == id }! }
    func habit(_ id: String) -> Habit { habits.first { $0.id == id }! }
}
