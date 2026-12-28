import Foundation

public enum ContentFault: Error, Equatable {
    case notMadeUp(String)
    case notComplete(String)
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
    private(set) var isExtra = false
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
        try self.init(world: read(World.self, "world.json"), habits: season.habits,
                      scenes: read([SceneRecord].self, "scenes.json"), places: read([String: [Place]].self, "places.json"),
                      constants: JSONDecoder().decode(Constants.self, from: load(file)))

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
              var next = try? Content(world: floors[0], habits: matching, scenes: pair.scenes,
                                      places: pair.places, constants: constants),
              PracticeIndex.Entry(next) == entry else { return }
        next.isExtra = true
        extra = [next]
    }

    private init(world: World, habits: [Habit], scenes: [SceneRecord], places: [String: [Place]], constants: Constants) throws {
        self.world = world
        self.habits = habits
        self.scenes = scenes
        self.places = places
        self.constants = constants
        guard world.madeUp else { throw ContentFault.notMadeUp("world.json") }
        guard scenes.allSatisfy(\.scene.madeUp) else { throw ContentFault.notMadeUp("scenes.json") }
        guard !scenes.isEmpty, places.count == scenes.count, Set(scenes.map(\.scene.id)).count == scenes.count,
              world.size.w > 0, world.size.h > 0, !world.places.isEmpty,
              world.walls.allSatisfy({ $0.count >= 3 && $0.allSatisfy(world.contains) }),
              Set(world.places.map(\.name)).count == world.places.count else { throw ContentFault.notComplete(world.name) }
        for record in scenes {
            let scene = record.scene
            guard scene.map == world.name, scene.players.compactMap(\.seat).sorted() == Seat.allCases,
                  scene.players.allSatisfy({ world.contains($0.at) && $0.ours == ($0.seat != nil) }),
                  record.entryAt > 0, record.entryAt < record.roundEndsAt,
                  record.similarId != scene.id, let pair = scenes.first(where: { $0.scene.id == record.similarId }),
                  pair.similarId == scene.id, pair.habitId == record.habitId,
                  let h = habits.first(where: { $0.id == record.habitId }), h.map == world.name,
                  h.spot == record.spot, h.spotLevel == record.spotLevel, record.spot.count >= 3,
                  record.spot.allSatisfy(world.contains), let walks = places[scene.id],
                  walks.count == world.places.count, Set(walks.map(\.name)).count == walks.count
            else { throw ContentFault.notComplete(scene.id) }
            for place in walks {
                guard world.places.contains(where: { $0.name == place.name && $0.at == place.at && $0.level == place.level })
                else { throw ContentFault.notComplete(place.name) }
                for seat in Seat.allCases {
                    guard let path = place.routeFrom[seat], path.first == scene.start(of: seat), path.last == place.at,
                          path.allSatisfy(world.contains), zip(path, path.dropFirst()).allSatisfy({ !world.blocks(from: $0, to: $1) })
                    else { throw ContentFault.notComplete(place.name) }
                }
            }
        }
    }

    func record(_ id: String) -> SceneRecord { scenes.first { $0.scene.id == id }! }
    func habit(_ id: String) -> Habit { habits.first { $0.id == id }! }
}
