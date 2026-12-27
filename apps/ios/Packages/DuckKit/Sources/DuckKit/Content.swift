import Foundation

public enum ContentFault: Error, Equatable {
    /// A file did not say it was made up, so this app will not show it.
    case notMadeUp(String)
    case notComplete(String)
}

/// Everything the app shows. It is read from the website's own made-up files, never typed again here.
public struct Content: Sendable {
    public let world: World
    public let habits: [Habit]
    public let scenes: [SceneRecord]
    public let places: [String: [Place]]
    public let constants: Constants

    public init(folder: URL, constants file: URL) throws {
        struct Habits: Decodable { let madeUp: Bool; let habits: [Habit] }
        func read<T: Decodable>(_ type: T.Type, _ url: URL) throws -> T {
            try JSONDecoder().decode(type, from: Data(contentsOf: url))
        }
        world = try read(World.self, folder.appending(path: "world.json"))
        let season = try read(Habits.self, folder.appending(path: "habits.json"))
        scenes = try read([SceneRecord].self, folder.appending(path: "scenes.json"))
        places = try read([String: [Place]].self, folder.appending(path: "places.json"))
        constants = try read(Constants.self, file)
        habits = season.habits

        guard world.madeUp else { throw ContentFault.notMadeUp("world.json") }
        guard season.madeUp else { throw ContentFault.notMadeUp("habits.json") }
        guard scenes.allSatisfy(\.scene.madeUp) else { throw ContentFault.notMadeUp("scenes.json") }
        guard !scenes.isEmpty else { throw ContentFault.notComplete("scenes.json") }
        for record in scenes {
            let id = record.scene.id
            guard record.scene.players.compactMap(\.seat).sorted() == Seat.allCases,
                  record.similarId != id, scenes.contains(where: { $0.scene.id == record.similarId }),
                  habits.contains(where: { $0.id == record.habitId }), places[id]?.isEmpty == false
            else { throw ContentFault.notComplete(id) }
        }
    }

    func record(_ id: String) -> SceneRecord { scenes.first { $0.scene.id == id }! }
    func habit(_ id: String) -> Habit { habits.first { $0.id == id }! }
}
