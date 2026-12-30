import Foundation

// The part of contracts/src/types.ts that one practice round needs. 1 unit is 1 metre. x goes right, y goes down.

public enum Seat: Int, Codable, CaseIterable, Comparable, Sendable, CodingKeyRepresentable {
    case one = 1, two, three, four, five
    public static func < (a: Seat, b: Seat) -> Bool { a.rawValue < b.rawValue }
}

public struct Point: Codable, Hashable, Sendable {
    public var x: Double
    public var y: Double
    public init(x: Double, y: Double) { self.x = x; self.y = y }
}

/// Where on the path an ability is used, 0 to 1.
public struct Stamp: Codable, Hashable, Sendable {
    public var ability: String
    public var at: Double
    public static let destination = 1.0
    public init(ability: String, at: Double = Stamp.destination) { self.ability = ability; self.at = at }
}

public struct Draft: Hashable, Sendable {
    public var path: [Point]
    /// Seconds after the freeze.
    public var leaveAt: Double
    public var stamp: Stamp?
    public var strokeMs: [Double]?
    public var endLevel = 0
    /// They chose to stay on their dot. The path is then only the dot.
    public var hold = false
    public init(path: [Point], leaveAt: Double = 0, stamp: Stamp? = nil) { self.path = path; self.leaveAt = leaveAt; self.stamp = stamp }

    /// The answer "Stay here". Any ability is used at once, from the dot.
    public static func staying(at dot: Point, using ability: String? = nil) -> Draft {
        var draft = Draft(path: [dot], stamp: ability.map { Stamp(ability: $0, at: 0) })
        draft.hold = true
        return draft
    }
}

public enum Goal: String, CaseIterable, Sendable {
    case oneClears = "One person clears it with an ability"
    case goAround = "Everyone goes around it"
    case ignore = "Nobody spends anything on it"
}

public struct Answer: Hashable, Sendable {
    public let seat: Seat
    public let draft: Draft
}

public struct Count: Codable, Hashable, Sendable {
    var series: Int?
    public let hits: Int
    public let rounds: Int
    public let from: String
    public let to: String
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        hits = try c.decode(Int.self, forKey: .hits)
        rounds = try c.decode(Int.self, forKey: .rounds)
        series = try c.decodeIfPresent(Int.self, forKey: .series)
        from = try c.decode(String.self, forKey: .from)
        to = try c.decode(String.self, forKey: .to)
        guard (0...10_000_000).contains(rounds), (0...rounds).contains(hits),
              (0...rounds).contains(series ?? 0), from.utf16.count <= 10, to.utf16.count <= 10 else {
            throw DecodingError.dataCorruptedError(forKey: .rounds, in: c, debugDescription: "Invalid count")
        }
    }

    public init(hits: Int, rounds: Int, from: String, to: String) { self.hits = hits; self.rounds = rounds; self.from = from; self.to = to }
}

public struct Habit: Codable, Hashable, Sendable {
    struct Example: Codable, Hashable, Sendable {
        let hit: Bool
        let match: String
        let date, opponent: String?
        let roundNumber: Int?
    }
    let boxes: [Example]?
    public enum State: String, Codable, Sendable { case alive, unclear, dead }
    public let id: String
    let map: String?
    let spot: [Point]?
    let spotLevel: Int?
    public let team: String
    public let ability: String
    public let early: Count
    public let later: Count
    public let others: Count
    public let state: State
    public let range: [Double]?

    var validNumbers: Bool {
        validLevel(spotLevel ?? 0) && (spot.map { (3...512).contains($0.count) && $0.allSatisfy(validPoint) } ?? true)
            && (range.map { $0.count == 2 && $0.allSatisfy { (0...1).contains($0) } } ?? true)
    }
}

public struct Place: Codable, Hashable, Sendable {
    public let name: String
    public let at: Point
    public internal(set) var level: Int?
    public let routeFrom: [Seat: [Point]]
}

public struct PublicScene: Codable, Hashable, Sendable {
    public struct Player: Codable, Hashable, Sendable {
        /// Nobody's seat for an enemy.
        public let seat: Seat?
        public let ours: Bool
        public let x: Double
        public let y: Double
        public internal(set) var level: Int?
        public var at: Point { Point(x: x, y: y) }
    }
    public let id: String
    public let madeUp: Bool
    public let players: [Player]
    var map: String?

    /// Every scene is checked for five seats when it is read, so a dot is always there.
    public func start(of seat: Seat) -> Point { players.first { $0.seat == seat }!.at }

    public func staying(_ seat: Seat, using ability: String? = nil) -> Draft {
        let player = players.first { $0.seat == seat }!
        var draft = Draft.staying(at: player.at, using: ability)
        draft.endLevel = player.level ?? 0
        return draft
    }
}

public struct SceneRecord: Codable, Hashable, Sendable {
    public let scene: PublicScene
    public let habitId: String
    public let spot: [Point]
    public let spotLevel: Int
    public let similarId: String
    /// The second the entry comes. The spot has to be covered from here.
    public let entryAt: Double
    /// Seconds after the freeze. Every round has its own.
    public let roundEndsAt: Double
}

public struct World: Codable, Hashable, Sendable {
    public struct Size: Codable, Hashable, Sendable {
        public let w: Double
        public let h: Double
        public init(w: Double, h: Double) { self.w = w; self.h = h }
    }
    public struct Name: Codable, Hashable, Sendable {
        public let name: String
        public let at: Point
        var level: Int?
    }
    public let madeUp: Bool
    public let name: String
    public let size: Size
    public let walls: [[Point]]
    public let places: [Name]
    public init(madeUp: Bool, name: String, size: Size, walls: [[Point]], places: [Name]) {
        self.madeUp = madeUp; self.name = name; self.size = size; self.walls = walls; self.places = places
    }
}

public struct Constants: Codable, Hashable, Sendable {
    public struct Scribble: Codable, Hashable, Sendable {
        public let turns: Double
        public let ratio: Double
    }
    struct SamePlan: Codable, Hashable, Sendable {
        let metres, seconds, wayIn: Double
    }
    let samePlan: SamePlan
    public let runSpeed: Double
    public let topSpeed: Double
    public let tolerance: Double
    public let minPath: Double
    public let scribble: Scribble
    public let maxPoints: Int
    public let maxCoordinate: Double
    /// How long after the entry the spot is watched, in seconds.
    public let openWindow: Double
    /// An ability used this close to the spot clears it, in metres.
    public let abilityReach: Double
    // How far a drawing may be off before the page says it is too close to call.
    public let fingerWidth: Double
    public let spotSlack: Double
    public let shakes: Int
    public let unsureAbove: Double
    public let seed: Int32
}
