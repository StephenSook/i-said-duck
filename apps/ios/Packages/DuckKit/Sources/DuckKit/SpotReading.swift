import Foundation

/// One reading for the reveal, the card and the table. Missing seats have no visit.
struct SpotReading: Sendable {
    struct Visit: Sendable {
        let arrival: Double?
        let used: Double?
        let reaches: Bool
        let timely: Bool
        let clears: Bool

        init(_ draft: Draft, record: SceneRecord, constants: Constants, grow: Double) {
            self.init(draft, arrival: draft.arrival(in: record, running: constants.runSpeed, grow: grow),
                      spot: record.spot, level: record.spotLevel, entry: record.entryAt, constants: constants, grow: grow)
        }

        init(_ draft: Draft, arrival: Double?, spot: [Point], level: Int, entry: Double, constants: Constants, grow: Double = 0) {
            self.arrival = arrival
            used = draft.stamp.map { draft.leaveAt + $0.at * draft.path.metres / constants.runSpeed }
            if draft.endLevel == level, let stamp = draft.stamp, let place = draft.path.point(at: stamp.at) {
                reaches = spot.containsSpotPoint(place, grow: constants.abilityReach + grow + 1e-9)
            } else {
                reaches = false
            }
            timely = reaches && (used ?? .infinity) <= entry
            clears = timely && draft.stamp?.ability.lowercased() == "drone"
        }
    }

    let visits: [Visit]
    let owners: [Seat]
    let covered: Double
    let goalsMet: [Bool]
    private let readerMarks: [Bool]

    init(record: SceneRecord, constants: Constants, answers: [Answer], goals: [Goal], grow: Double = 0) {
        let visits = answers.map { Visit($0.draft, record: record, constants: constants, grow: grow) }
        self.visits = visits
        owners = zip(answers, visits).compactMap { answer, visit in
            (visit.arrival ?? .infinity) <= record.entryAt + 1e-9 ? answer.seat : nil
        }
        let clears = visits.count(where: \.clears)
        let answered = answers.contains { $0.draft.hold || $0.draft.path.metres >= constants.minimumWalk }
        let unspent = answered && !visits.contains(where: \.reaches)
        // The reader checks confidence using all timely abilities.
        let timely = visits.count(where: \.timely)
        let marks = goals.map { goal in
            switch goal {
            case .oneClears: timely == 1
            case .ignore: unspent
            case .goAround: unspent && !visits.contains { $0.arrival != nil }
            }
        }

        readerMarks = marks
        goalsMet = zip(goals, marks).map { $0 == .oneClears ? clears == 1 : $1 }
        covered = clears > 0 ? record.entryAt : Self.walkCover(visits, paths: answers.map(\.draft.path),
            spot: record.spot, entry: record.entryAt, window: constants.openWindow)
    }

    static func walkCover(_ visits: [Visit], paths: [[Point]], spot: [Point], entry: Double, window: Double) -> Double {
        var cover = entry + window
        for (path, visit) in zip(paths, visits) {
            guard let time = visit.arrival, let end = path.last else { continue }
            // A pass before entry that ends outside leaves the spot open.
            if time > entry || spot.containsSpotPoint(end) { cover = min(cover, max(time, entry)) }
        }
        return cover
    }

    /// Could a drone at the edge of its reach change the answer the coach marked?
    func isSteady(record: SceneRecord, constants: Constants, answers: [Answer], goals: [Goal]) -> Bool {
        guard goals.contains(.oneClears) else { return true }
        let plain = visits.count(where: \.clears) == 1
        return [constants.spotSlack, -constants.spotSlack].allSatisfy { grow in
            let other = SpotReading(record: record, constants: constants, answers: answers, goals: goals, grow: grow)
            return (other.visits.count(where: \.clears) == 1) == plain
        }
    }

    func isSure(record: SceneRecord, constants: Constants, answers: [Answer], goals: [Goal]) -> Bool {
        let deadline = record.entryAt + 1e-9
        let plain = min(2, owners.count)
        for grow in [constants.spotSlack, -constants.spotSlack] {
            let other = SpotReading(record: record, constants: constants, answers: answers, goals: goals, grow: grow)
            if min(2, other.owners.count) != plain || other.readerMarks != readerMarks { return false }
        }
        var random = Shake(seed: constants.seed)
        let changed = (0..<constants.shakes).count { _ in
            let count = answers.count { answer in
                let draft = random.shaken(answer.draft, width: constants.fingerWidth)
                return (draft.arrival(in: record, running: constants.runSpeed) ?? .infinity) <= deadline
            }
            return min(2, count) != plain
        }
        return Double(changed) / Double(constants.shakes) <= constants.unsureAbove
    }
}

/// The same random numbers as the reader: xoshiro128**, seeded by splitmix32.
struct Shake {
    private var a, b, c, d: UInt32

    init(seed: Int32) {
        var s = UInt32(bitPattern: seed)
        func next() -> UInt32 {
            s &+= 0x9E37_79B9
            var z = s
            z = (z ^ (z >> 16)) &* 0x21F0_AAAD
            z = (z ^ (z >> 15)) &* 0x735A_2D97
            return z ^ (z >> 15)
        }
        (a, b, c, d) = (next(), next(), next(), next())
    }

    mutating func shaken(_ original: Draft, width: Double) -> Draft {
        let angle = next() * 2 * .pi
        let far = next().squareRoot() * width / 2
        let length = original.path.metres
        guard length > 0 else { return original }
        var draft = original
        var walked = 0.0
        for i in original.path.indices.dropFirst() {
            walked += metres(original.path[i - 1], original.path[i])
            let shift = far * walked / length
            draft.path[i].x += cos(angle) * shift
            draft.path[i].y += sin(angle) * shift
        }
        return draft
    }

    /// 0 up to 1.
    mutating func next() -> Double {
        func turn(_ x: UInt32, _ k: UInt32) -> UInt32 { (x << k) | (x >> (32 - k)) }
        let out = turn(b &* 5, 7) &* 9
        let t = b << 9
        c ^= a
        d ^= b
        b ^= c
        a ^= d
        c ^= t
        d = turn(d, 11)
        return Double(out) / 4_294_967_296
    }
}
