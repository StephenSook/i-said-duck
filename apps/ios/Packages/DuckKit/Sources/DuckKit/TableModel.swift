/// A place on the map at one second.
public struct Moment: Hashable, Sendable {
    public let point: Point
    public let second: Double
    public init(point: Point, second: Double) { self.point = point; self.second = second }
}

/// One drawn path with time going up. It waits on the dot, then follows the path somebody drew, corner by corner.
/// Somebody who stays is a straight post.
public struct Ribbon: Identifiable, Sendable {
    public let arrow: Shown.Arrow
    /// Only at the corners of the path. Between two of them the run is straight, at one speed.
    public let moments: [Moment]
    /// The second they first stand in the spot, or nil.
    public let atSpot: Double?
    /// The second they use their ability, or nil.
    public let used: Double?
    /// Their ability covers the spot at the entry.
    public let clears: Bool
    public var id: Seat { arrow.seat }
    public var end: Moment { moments[moments.count - 1] }

    private let speed: Double
    init(_ arrow: Shown.Arrow, visit: SpotReading.Visit, speed: Double, tableEnd: Double, timed: Bool = true) {
        self.arrow = arrow
        self.speed = speed
        atSpot = visit.arrival
        used = visit.used
        clears = timed && visit.clears
        var moments = [Moment(point: arrow.path[0], second: 0)]
        if arrow.path.metres == 0 {
            moments.append(Moment(point: arrow.path[0], second: tableEnd))
        } else {
            if arrow.leavesAt > 0 { moments.append(Moment(point: arrow.path[0], second: arrow.leavesAt)) }
            var walked = 0.0
            for (a, b) in zip(arrow.path, arrow.path.dropFirst()) where a != b {
                walked += metres(a, b)
                moments.append(Moment(point: b, second: arrow.leavesAt + walked / speed))
            }
        }
        self.moments = moments
    }

    /// Where they are at this second. After the run they stand at its end.
    public func at(_ second: Double) -> Moment {
        Moment(point: arrow.path.point(at: share(at: second)) ?? end.point, second: second)
    }

    fileprivate func share(at second: Double) -> Double {
        if second >= arrow.thereAt || arrow.hold { return 1 }
        return max(0, (second - arrow.leavesAt) * speed / arrow.path.metres)
    }

    /// The piece of the ribbon between two seconds. Empty when the run is over before it starts.
    public func piece(from low: Double, to high: Double) -> [Moment] {
        let high = min(high, end.second)
        guard low < high else { return [] }
        return [at(low)] + moments.filter { $0.second > low && $0.second < high } + [at(high)]
    }
}

/// The finished round with the map lying flat and time going up. The same numbers as web/src/table/model.ts.
public struct TableModel: Sendable {
    public let world: World
    let madeUpMap: String?
    let madeUp: Bool
    public let spot: [Point]
    /// The second the entry comes.
    public let start: Double
    /// The second the spot is covered, or the end of the check.
    public let covered: Double
    /// The second the check ends.
    public let limit: Double
    /// The top of the table.
    public let end: Double
    public let result: GoalResult
    let reason: String?
    public let ribbons: [Ribbon]
    public let coachWord: String?
    public let feelLine: String?

    public init(content: Content, shown: Shown) {
        self.init(content: content, reveal: shown.reveal, entry: content.record(shown.round.scene.id).entryAt,
                  covered: shown.reading.covered, visits: shown.reading.visits)
    }

    public init(content: some PlayingMap, live: LiveShown) {
        // Live scene IDs need not exist in the solo files. Use the room's reading, matched by seat.
        let visits = live.answers.sorted { $0.seat < $1.seat }.map { answer in
            let arrival = live.reading.arrivals.first { $0.seat == answer.seat }?.at
            return SpotReading.Visit(answer.draft, arrival: arrival, spot: live.round.notes.spot,
                                     level: live.spotLevel, entry: live.entryAt, constants: content.constants)
        }
        let facts = live.reveal(in: content)
        let needsWalks = live.reading.uncoveredFor == 0 && facts.clears.isEmpty && live.reading.arrivals.contains { $0.cleared == true }
        let covered = needsWalks ? SpotReading.walkCover(visits, paths: facts.arrows.map(\.path),
            spot: live.round.notes.spot, entry: live.entryAt, window: content.constants.openWindow)
            : live.entryAt + live.reading.uncoveredFor
        self.init(content: content, reveal: facts, entry: live.entryAt, covered: covered, visits: visits)
    }

    private init(content: some PlayingMap, reveal: RevealFacts, entry: Double, covered: Double, visits: [SpotReading.Visit]) {
        world = content.world
        let scene = reveal.round.scene
        madeUp = scene.madeUp
        madeUpMap = scene.madeUp && world.madeUp ? (scene.map ?? world.name) : nil
        spot = reveal.round.notes.spot
        start = entry
        limit = start + content.constants.openWindow
        let end = reveal.arrows.reduce(limit) { max($0, $1.thereAt) }
        self.end = end
        self.covered = covered
        result = reveal.result
        reason = reveal.reason
        feelLine = reveal.feelLine
        coachWord = reveal.coachReading == nil ? nil : reveal.spotWord
        ribbons = zip(reveal.arrows, visits).map {
            Ribbon($0, visit: $1, speed: content.constants.runSpeed, tableEnd: end, timed: reveal.coachReading == nil && reveal.clears.contains($0.seat))
        }
    }

    /// All that decides the solid shapes. A coach can correct a reading while somebody looks, and then these change.
    public struct Shapes: Equatable, Sendable {
        let spot: [Point]
        let start, covered, limit: Double
        let coachWord: String?
        let timed: Bool
        let paths: [[Moment]]
    }

    public var shapes: Shapes {
        Shapes(spot: spot, start: start, covered: covered, limit: limit, coachWord: coachWord, timed: timed, paths: ribbons.map(\.moments))
    }

    public struct Status: Equatable, Sendable {
        public let rawValue: String
        public static let before = Status(rawValue: "Before they go in")
        public static let open = Status(rawValue: "Open")
        public static let covered = Status(rawValue: "Covered")
        public static let after = Status(rawValue: "After the check")
        public static let unsure = Status(rawValue: TableWords.unsure)
    }

    /// False after a correction or a close call. Then the table gives no time and draws no wall.
    public var timed: Bool { coachWord == nil && (result != .uncertain || ribbons.isEmpty) }

    public func status(at second: Double) -> Status {
        if let coachWord { return Status(rawValue: coachWord) }
        return second < start ? .before : second >= limit ? .after : second < covered ? .open : .covered
    }

    /// A close call is never called open or covered, in the replay or in the table.
    public func replayStatus(at second: Double) -> Status { coachWord == nil && result == .uncertain ? .unsure : status(at: second) }

    public func ribbon(of seat: Seat?) -> Ribbon? { ribbons.first { $0.id == seat } }
}

extension TableModel {
    public struct Playback: Sendable {
        public let shares: [Seat: Double]
        public let status: Status

        public func tick(playing: Bool, reducedMotion: Bool) -> Bool {
            playing && !reducedMotion && status == .covered && !shares.isEmpty
        }
    }

    public func playback(at second: Double) -> Playback {
        var shares: [Seat: Double] = [:]
        for ribbon in ribbons {
            shares[ribbon.id] = ribbon.share(at: second)
        }
        return Playback(shares: shares, status: replayStatus(at: second))
    }
}
