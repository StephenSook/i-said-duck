import Foundation

/// What the website says about a drawing it cannot use. A test fails if the words stop matching.
extension Refusal {
    static let noPath = Refusal(why: "There is no path yet.", fix: "Drag from your dot to where you would go.")
    static let tooShort = Refusal(why: "That path is too short to read.", fix: "Drag a little further.")
    static let loops = Refusal(why: "That path loops too much to read.", fix: "Draw one line to where you would go.")
    static let notAtTheDot = Refusal(why: "The path must start at your dot.", fix: "Drag from your dot.")
    public static let tooFar = Refusal(why: "That takes more than the usual top speed.", fix: "Leave earlier or go somewhere closer.")
    public static let wall = Refusal(why: "That is behind a wall.", fix: "Drag from your dot and go around it.")
}

extension Constants {
    var minimumWalk: Double { minPath - 1e-9 }

    /// Why nobody could read this drawing, or nil when it can be read. The same rule as isUsable in reader/ts/read.ts, in the same order.
    /// It never says if the answer is a good one.
    public func fault(in draft: Draft, roundEndsAt end: Double) -> Refusal? {
        let path = draft.path
        // Also anything that is not a real drawing: bad numbers, impossible times, or a flood of points.
        guard path.count >= 1, path.count <= maxPoints, (0...end).contains(draft.leaveAt) else { return .noPath }
        if let stamp = draft.stamp, !(0...1).contains(stamp.at) { return .noPath }
        let map = -maxCoordinate...maxCoordinate
        guard path.allSatisfy({ map.contains($0.x) && map.contains($0.y) }) else { return .noPath }
        if draft.hold { return path.count == 1 && draft.leaveAt == 0 ? nil : .noPath }
        if path.metres < minimumWalk { return .tooShort }
        if isScribble(path) { return .loops }
        return isTooFar(path, leavingAt: draft.leaveAt, roundEndsAt: end) ? .tooFar : nil
    }

    /// True when nobody could run this path before the round ends. With no path yet, it is true when there is no time for any path.
    public func isTooFar(_ path: [Point], leavingAt second: Double, roundEndsAt end: Double) -> Bool {
        max(path.metres, minPath) > topSpeed * max(0, end - max(0, second))
    }

    private func isScribble(_ path: [Point]) -> Bool {
        let xs = path.map(\.x), ys = path.map(\.y)
        let size = hypot(xs.max()! - xs.min()!, ys.max()! - ys.min()!)
        var turned = 0.0
        for (a, (b, c)) in zip(path, zip(path.dropFirst(), path.dropFirst(2))) {
            let u = Point(x: b.x - a.x, y: b.y - a.y), v = Point(x: c.x - b.x, y: c.y - b.y)
            turned += abs(atan2(u.x * v.y - u.y * v.x, u.x * v.x + u.y * v.y))
        }
        return turned > scribble.turns * 2 * .pi && path.metres > scribble.ratio * size
    }
}
