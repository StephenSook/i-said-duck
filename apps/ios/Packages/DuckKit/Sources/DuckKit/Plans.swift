import Foundation

public struct Plan: Equatable, Sendable {
    public let seats: [Seat]
    public let place, time, detail: String
}

private func direction(_ from: Point, _ end: Point) -> String {
    let angle = atan2(from.y - end.y, from.x - end.x)
    let index = (Int(floor(angle * 4 / .pi + 0.5)) + 8) % 8
    return ["right", "bottom right", "below", "bottom left", "left", "top left", "above", "top right"][index]
}

extension Content {
    private func place(_ ends: [Point]) -> String {
        func closest(_ points: [Point], nearOnly: Bool) -> String {
            let distances = world.places.map { p in (p.name, points.map { metres(p.at, $0) }.max()!) }
            guard let (name, distance) = distances.min(by: { $0.1 < $1.1 }), distance < 9 else { return "Open ground" }
            return distance < 4 && !nearOnly ? name : "Near \(name)"
        }
        let names = Set(ends.map { closest([$0], nearOnly: false) })
        return names.count == 1 ? names.first! : closest(ends, nearOnly: true)
    }

    func plans(_ arrows: [Shown.Arrow], used: [Seat], groups: [[Seat]] = [], corrected: Bool = false) -> [Plan] {
        typealias Arrow = Shown.Arrow
        let rule = constants.samePlan
        func approach(_ a: Arrow) -> Point? {
            let length = a.path.metres
            return length > rule.wayIn ? a.path.point(at: 1 - rule.wayIn / length) : nil
        }
        func together(_ a: Arrow, _ b: Arrow) -> Bool {
            guard used.contains(a.seat) == used.contains(b.seat) else { return false }
            if a.hold || b.hold { return a.hold && b.hold }
            guard a.level == b.level, abs(a.thereAt - b.thereAt) <= rule.seconds,
                  metres(a.path.last!, b.path.last!) <= rule.metres else { return false }
            guard let x = approach(a), let y = approach(b) else { return true }
            return metres(x, y) <= rule.wayIn
        }

        // A live room supplies the groups. Solo compares every pair, using stop times.
        var sets: [[Arrow]] = []
        let supplied = groups.filter { !$0.isEmpty }
        let live = supplied.flatMap { $0 }.sorted() == arrows.map(\.seat).sorted()
        if live {
            sets = supplied.map { group in arrows.filter { group.contains($0.seat) } }
        } else {
            for arrow in arrows {
                if let i = sets.firstIndex(where: { $0.allSatisfy { together($0, arrow) } }) {
                    sets[i].append(arrow)
                } else { sets.append([arrow]) }
            }
            sets.sort { $0.count > $1.count }
        }

        struct Row {
            let group: [Arrow]
            let ends: [Point]
            let place: String
            let tools: [String]
            let stop: Double
            var level: Int { group[0].level }
        }
        let rows = sets.map { group in
            let ends = group.map { $0.path.last! }
            let tools = group.compactMap { used.contains($0.seat) ? $0.stamp?.ability : nil }
            return Row(group: group, ends: ends, place: group.allSatisfy(\.hold) ? Sentences.stays : place(ends),
                       tools: tools, stop: group.map(\.thereAt).max()!)
        }
        return rows.enumerated().map { index, row in
            let peers = rows.filter { $0.place == row.place && $0.group[0].seat != row.group[0].seat }
            var detail: [String] = []
            if !row.tools.isEmpty { detail.append(unique(row.tools, ", ") + " at spot") }
            else if peers.contains(where: { !$0.tools.isEmpty }) { detail.append(corrected ? "No ability marked here" : "No ability at spot") }
            if peers.contains(where: { $0.level != row.level }) { detail.append("Level \(row.level)") }
            if !row.group[0].hold && peers.contains(where: {
                $0.level == row.level && $0.tools.isEmpty == row.tools.isEmpty && abs($0.stop - row.stop) <= rule.seconds
            }) {
                if let apart = peers.flatMap(\.ends).first(where: { p in row.ends.contains { metres($0, p) > rule.metres } }) {
                    detail.append("Stops " + direction(row.ends[0], apart))
                } else {
                    let ways = row.group.compactMap { a in approach(a).map { direction($0, a.path.last!) } }
                    if !ways.isEmpty { detail.append("From " + unique(ways, " or ")) }
                }
            }
            let times = row.group.filter { !$0.hold }.map { $0.headAt.rounded() }
            var time = ""
            if let first = times.min(), let last = times.max() {
                time = first == last ? "\(last.whole) s" : "\(first.whole) to \(last.whole) s"
            }
            return Plan(seats: live ? supplied[index] : row.group.map(\.seat), place: row.place, time: time, detail: detail.joined(separator: " · "))
        }
    }
}

private func unique(_ words: [String], _ separator: String) -> String {
    var seen = Set<String>()
    return words.filter { seen.insert($0).inserted }.joined(separator: separator)
}
