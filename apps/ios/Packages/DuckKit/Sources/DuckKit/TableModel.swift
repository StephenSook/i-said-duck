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

    init(_ arrow: Shown.Arrow, from answer: Answer, reading: SpotReading, tableEnd: Double) {
        self.arrow = arrow
        atSpot = reading.arrival(of: answer)
        used = reading.used(by: answer)
        clears = reading.clears(answer)
        var moments = [Moment(point: arrow.path[0], second: 0)]
        if arrow.path.metres == 0 {
            moments.append(Moment(point: arrow.path[0], second: tableEnd))
        } else {
            if arrow.leavesAt > 0 { moments.append(Moment(point: arrow.path[0], second: arrow.leavesAt)) }
            var walked = 0.0
            for (a, b) in zip(arrow.path, arrow.path.dropFirst()) where a != b {
                walked += metres(a, b)
                moments.append(Moment(point: b, second: arrow.leavesAt + walked / reading.constants.runSpeed))
            }
        }
        self.moments = moments
    }

    /// Where they are at this second. After the run they stand at its end.
    public func at(_ second: Double) -> Moment {
        guard let next = moments.firstIndex(where: { $0.second >= second }) else { return Moment(point: end.point, second: second) }
        guard next > 0 else { return Moment(point: moments[0].point, second: second) }
        let (a, b) = (moments[next - 1], moments[next])
        return Moment(point: between(a.point, b.point, (second - a.second) / (b.second - a.second)), second: second)
    }

    /// The piece of the ribbon between two seconds. Empty when the run is over before it starts.
    public func piece(from low: Double, to high: Double) -> [Moment] {
        let high = min(high, end.second)
        guard low < high else { return [] }
        return [at(low)] + moments.filter { $0.second > low && $0.second < high } + [at(high)]
    }
}

/// The finished round with the map lying flat and time going up. The same numbers as web/src/table/model.ts.
/// It is made from a round that was shown, and only `Room.reveal` makes one of those.
public struct TableModel: Sendable {
    public let world: World
    public let spot: [Point]
    /// The second the entry comes.
    public let start: Double
    /// The second the spot is covered, or the end of the check.
    public let covered: Double
    /// The second the check ends.
    public let limit: Double
    /// The top of the table.
    public let end: Double
    /// False when it is too close to call.
    public let sure: Bool
    public let ribbons: [Ribbon]

    public init(content: Content, shown: Shown) {
        world = content.world
        spot = shown.round.notes.spot
        start = content.record(shown.round.scene.id).entryAt
        limit = start + content.constants.openWindow
        let end = shown.arrows.reduce(limit) { max($0, $1.thereAt) }
        self.end = end
        let reading = SpotReading(spot: spot, entryAt: start, constants: content.constants)
        covered = reading.covered(by: shown.answers)
        sure = reading.isSure(shown.answers)
        ribbons = zip(shown.arrows, shown.answers).map { Ribbon($0, from: $1, reading: reading, tableEnd: end) }
    }

    public enum Status: String, Sendable { case before = "Before entry", open = "Open", covered = "Covered", after = "After the check" }

    public func status(at second: Double) -> Status {
        second < start ? .before : second >= limit ? .after : second < covered ? .open : .covered
    }

    public func ribbon(of seat: Seat?) -> Ribbon? { ribbons.first { $0.id == seat } }
}
