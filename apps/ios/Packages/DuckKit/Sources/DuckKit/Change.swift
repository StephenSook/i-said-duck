import Foundation

public func jobChange(_ before: RevealFacts, _ after: RevealFacts, control: RevealFacts? = nil) -> String {
    func clause(_ facts: RevealFacts) -> String {
        let line = facts.jobLine
        return line.prefix(1).lowercased() + line.dropFirst()
    }
    let first = clause(before), last = clause(after)
    if control == nil && first == last {
        if before.arrows.isEmpty { return "Nobody answered either time." }
        let same = before.goals == after.goals && before.clearOne == after.clearOne
        if same && before.result != .uncertain { return "No change: " + last }
        if same && first == "too close to call." && before.goals.contains(.oneClears) { return "Neither round tells us who has the job." }
    }
    let past = first.replacing(" has the job.", with: " had the job.").replacing(" have the job.", with: " had the job.")
    func next(_ line: String) -> String {
        first.hasSuffix(" the job.") ? line.replacing(" the job.", with: " it.") : line
    }
    let middle = control.map { " Same words again: " + next(clause($0)) } ?? ""
    return "Before: \(past)\(middle) After: \(next(last))"
}

// Compare the two spot sizes against the actual reading, including a live room's arrival times.
func closeCall(_ arrows: [Shown.Arrow], spot: [Point], level: Int, entry: Double, madeUp: Bool, goals: [Goal],
               owners: [Seat], arrivals: [Seat: Double], constants c: Constants) -> String {
    let paths = arrows.filter { $0.level == level }
    let around = goals.contains(.goAround) && !paths.contains { $0.stamp != nil }
    let general = "A small wobble could change which arrows reach the spot."
    for grow in [c.spotSlack, -c.spotSlack] {
        var visits: [Seat: Double] = [:]
        for arrow in paths {
            if let distance = arrow.path.distanceToSpot(spot, grow: grow) {
                visits[arrow.seat] = arrow.leavesAt + distance / c.runSpeed
            }
        }
        let timely = visits.filter { $0.value <= entry + 1e-9 }
        let timing = min(2, timely.count) != min(2, owners.count)
        guard timing || (around && visits.isEmpty != arrivals.isEmpty) else { continue }
        let changed = paths.filter { arrow in
            let seat = arrow.seat
            return timing ? (timely[seat] != nil) != owners.contains(seat) : (visits[seat] != nil) != (arrivals[seat] != nil)
        }
        guard changed.count == 1, let arrow = changed.first, let end = arrow.path.last else {
            return timing ? "A small wobble could change who reaches the spot in time." : general
        }
        let seat = arrow.seat.rawValue
        if timing, let at = arrivals[arrow.seat], abs(at - entry) <= c.spotSlack / c.runSpeed {
            return "Seat \(seat) reaches the spot at \(TableWords.seconds(at)), close to when the first attacker goes in at \(TableWords.entry(entry, madeUp: madeUp))."
        }
        if arrow.hold { return "Seat \(seat) stands near the edge of the spot." }
        let near = spot.containsSpotPoint(end, grow: c.spotSlack) && !spot.containsSpotPoint(end, grow: -c.spotSlack)
        return "Seat \(seat)'s arrow \(near ? "ends" : "passes") near the edge of the spot."
    }
    let casts = paths.filter { arrow in
        guard let stamp = arrow.stamp, let point = arrow.path.point(at: stamp.at) else { return false }
        func reaches(_ grow: Double) -> Bool { spot.containsSpotPoint(point, grow: c.abilityReach + grow + 1e-9) }
        guard reaches(c.spotSlack) != reaches(-c.spotSlack) else { return false }
        let inTime = arrow.leavesAt + stamp.at * (arrow.path.metres / c.runSpeed) <= entry
        return goals.contains { $0 == .ignore || ($0 == .oneClears ? inTime : arrivals.isEmpty) }
    }
    if casts.count == 1 { return "Seat \(casts[0].seat.rawValue)'s ability is near the limit of its reach." }
    return casts.isEmpty ? general : "A small wobble could change whether an ability reaches the spot."
}
