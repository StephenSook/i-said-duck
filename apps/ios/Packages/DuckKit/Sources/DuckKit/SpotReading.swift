import Foundation

/// How long the spot stays open after the entry. It follows reader/ts/read.ts step by step, and a test holds it to that file's own answers.
/// The shared Rust reader replaces this when it is here. It does not say who owns the spot.
struct SpotReading {
    let spot: [Point]
    let entryAt: Double
    let constants: Constants
    private let box: (left: Double, right: Double, top: Double, bottom: Double)

    init(spot: [Point], entryAt: Double, constants: Constants) {
        self.spot = spot
        self.entryAt = entryAt
        self.constants = constants
        let xs = spot.map(\.x), ys = spot.map(\.y)
        box = (xs.min()!, xs.max()!, ys.min()!, ys.max()!)
    }

    /// The second somebody covers the spot, or the end of the check.
    func covered(by answers: [Answer]) -> Double {
        if answers.contains(where: clears) { return entryAt }
        let covers = answers.compactMap { answer -> Double? in
            guard let there = arrival(of: answer) else { return nil }
            // Somebody who only passed by before the entry does not cover it.
            return there > entryAt || contains(answer.draft.path[answer.draft.path.count - 1]) ? max(there, entryAt) : nil
        }
        return min(covers.min() ?? .infinity, entryAt + constants.openWindow)
    }

    /// The second this seat first stands in the spot, or nil.
    func arrival(of answer: Answer) -> Double? {
        metresToSpot(along: answer.draft.path).map { answer.draft.leaveAt + $0 / constants.runSpeed }
    }

    /// False when a slightly bigger or smaller spot, or a slip of the finger, would change how many are there at the entry.
    func isSure(_ answers: [Answer]) -> Bool {
        func owners(_ answers: [Answer], grow: Double = 0) -> Int {
            min(2, answers.count { answer in
                metresToSpot(along: answer.draft.path, grow: grow, limit: (entryAt + 1e-9 - answer.draft.leaveAt) * constants.runSpeed) != nil
            })
        }
        let plain = owners(answers)
        guard owners(answers, grow: constants.spotSlack) == plain, owners(answers, grow: -constants.spotSlack) == plain else { return false }
        var random = Shake(seed: constants.seed)
        let changed = (0..<constants.shakes).count { _ in owners(answers.map { shaken($0, &random) }) != plain }
        return Double(changed) / Double(constants.shakes) <= constants.unsureAbove
    }

    /// The second the ability is used, or nil when there is none.
    func used(by answer: Answer) -> Double? {
        answer.draft.stamp.map { answer.draft.leaveAt + $0.at * answer.draft.path.metres / constants.runSpeed }
    }

    /// True when an ability is used within reach of the spot, at the entry or before it. That covers the spot.
    func clears(_ answer: Answer) -> Bool {
        guard let stamp = answer.draft.stamp, let used = used(by: answer), used <= entryAt, let place = answer.draft.path.point(at: stamp.at) else { return false }
        return contains(place, grow: constants.abilityReach)
    }

    /// `grow` widens the spot in metres, or narrows it when negative. A point on the edge is inside.
    private func contains(_ p: Point, grow: Double = 0) -> Bool {
        var inside = false
        var edge = Double.infinity
        var a = spot[spot.count - 1]
        for b in spot {
            defer { a = b }
            if (a.y > p.y) != (b.y > p.y), p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x { inside.toggle() }
            edge = min(edge, metres(from: p, toLine: a, b))
        }
        if edge < 1e-9 { return grow >= 0 }
        return inside ? edge >= -grow : edge <= grow
    }

    /// Small steps along the path, then the edge is found by halving. Nil when they never get there, or only after `limit` metres.
    /// With a limit the edge is found only when it decides the answer. A thousand slips are read this way, so it has to be quick.
    private func metresToSpot(along path: [Point], grow: Double = 0, limit: Double = .infinity) -> Double? {
        guard limit >= 0 else { return nil }
        let room = max(0, grow) + 1e-6
        func near(_ p: Point) -> Bool { p.x >= box.left - room && p.x <= box.right + room && p.y >= box.top - room && p.y <= box.bottom + room }
        if near(path[0]), contains(path[0], grow: grow) { return 0 }
        var walked = 0.0
        for (a, b) in zip(path, path.dropFirst()) {
            let step = metres(a, b)
            if walked > limit { return nil }
            // Most of a path is nowhere near the spot.
            if max(a.x, b.x) >= box.left - room, min(a.x, b.x) <= box.right + room, max(a.y, b.y) >= box.top - room, min(a.y, b.y) <= box.bottom + room {
                let pieces = max(1, (step / 0.25).rounded(.up))
                for k in 1...Int(pieces) {
                    var (low, high) = (Double(k - 1) / pieces, Double(k) / pieces)
                    let place = between(a, b, high)
                    guard near(place), contains(place, grow: grow) else { continue }
                    if limit < .infinity, walked + high * step <= limit { return walked + high * step }
                    for _ in 0..<24 {
                        let middle = (low + high) / 2
                        if contains(between(a, b, middle), grow: grow) { high = middle } else { low = middle }
                    }
                    let there = walked + high * step
                    return there <= limit ? there : nil
                }
            }
            walked += step
        }
        return nil
    }

    /// Moves the far end by up to half a finger. The start stays on the dot.
    private func shaken(_ answer: Answer, _ random: inout Shake) -> Answer {
        let angle = random.next() * 2 * .pi
        let far = random.next().squareRoot() * constants.fingerWidth / 2
        var draft = answer.draft
        let last = Double(max(1, draft.path.count - 1))
        draft.path = draft.path.enumerated().map { i, p in
            Point(x: p.x + cos(angle) * far * Double(i) / last, y: p.y + sin(angle) * far * Double(i) / last)
        }
        return Answer(seat: answer.seat, draft: draft)
    }
}

/// The same random numbers as the reader: xoshiro128**, seeded by splitmix32.
private struct Shake {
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
