import CoreGraphics

/// Try the measured size first. Keep the whole label inside the map and clear of every player.
public func spotLabel(by ring: CGRect, size: CGSize, in map: CGRect, people: [CGRect],
                      avoiding: [CGRect] = [], trails: [CGPoint] = []) -> CGRect {
    let center = CGPoint(x: ring.midX, y: ring.midY)
    var scale = min(1, (map.width - 1) / size.width, (map.height - 1) / size.height)
    for _ in 0..<12 {
        let fit = CGSize(width: size.width * scale, height: size.height * scale)
        let box = placeLabels(at: [center], size: fit, in: map, avoiding: people + [ring] + avoiding,
                              trails: trails, gap: ring.height / 2 + 4)[0]
        if !people.contains(where: { $0.intersects(box) }) { return box }
        scale *= 0.9
    }
    return .zero
}

/// Finds a free place for one label beside each arrow end, so five arrows to one spot stay readable.
/// Every label stays on the map, and no label covers another one or an area in `avoiding` unless there is no room left.
/// `trails` are points along the lines. A label moves off a line when it can. `gap` is the space between a label and its arrow.
public func placeLabels(at ends: [CGPoint], size: CGSize, in map: CGRect, avoiding: [CGRect], trails: [CGPoint] = [], gap: CGFloat = 12) -> [CGRect] {
    var placed: [CGRect] = []
    for end in ends {
        var best = CGRect.zero
        var bestCost = CGFloat.infinity
        for ring in 0..<12 {
            for step in 0..<16 {
                let angle = CGFloat(step) * .pi / 8
                let reach = CGSize(width: size.width / 2 + gap + CGFloat(ring) * 14, height: size.height / 2 + gap + CGFloat(ring) * 14)
                let box = CGRect(
                    x: min(max(end.x + cos(angle) * reach.width - size.width / 2, map.minX), map.maxX - size.width),
                    y: min(max(end.y + sin(angle) * reach.height - size.height / 2, map.minY), map.maxY - size.height),
                    width: size.width, height: size.height
                )
                // Every other cost only adds to this one.
                let far = hypot(box.midX - end.x, box.midY - end.y)
                guard far < bestCost else { continue }
                let near = box.insetBy(dx: -2, dy: -2)
                let cost = placed.reduce(0) { $0 + area(near, $1) * 100 } + avoiding.reduce(0) { $0 + area(near, $1) * 10 }
                    + ends.reduce(0) { $0 + (near.contains($1) ? 400 : 0) } + trails.reduce(0) { $0 + (near.contains($1) ? 12 : 0) } + far
                if cost < bestCost { (best, bestCost) = (box, cost) }
            }
        }
        placed.append(best)
    }
    return placed
}

private func area(_ a: CGRect, _ b: CGRect) -> CGFloat {
    let both = a.intersection(b)
    return both.isNull ? 0 : both.width * both.height
}

/// Only crowded seats move. Start opposite the nearest neighbour and try short leaders first.
public func seatLabels(_ dots: [CGRect], in bounds: CGRect) -> [CGRect] {
    func distance(_ a: CGRect, _ b: CGRect) -> CGFloat {
        let extra = (a.width - a.height + b.width - b.height) / 2
        return hypot(max(0, abs(a.midX - b.midX) - extra), a.midY - b.midY)
    }
    let crowded = dots.indices.filter { i in
        dots.indices.contains { j in j != i && distance(dots[i], dots[j]) < dots[i].height * 0.68 }
    }
    var result = dots
    var placed = dots.indices.filter { !crowded.contains($0) }.map { dots[$0] }
    for i in crowded {
        let a = dots[i]
        let others = dots.indices.filter { $0 != i }
        guard let j = others.min(by: { distance(a, dots[$0]) < distance(a, dots[$1]) }) else { continue }
        let away = atan2(a.midY - dots[j].midY, a.midX - dots[j].midX)
        let unit = a.height / 1.7
        search: for radius in stride(from: 1.15, through: 6.0, by: 0.25) {
            for k in 0..<16 {
                let turn = away + CGFloat(k.isMultiple(of: 2) ? k / 2 : -(k + 1) / 2) * .pi / 8
                var box = a.offsetBy(dx: cos(turn) * radius * unit, dy: sin(turn) * radius * unit)
                box.origin.x = max(bounds.minX, min(bounds.maxX - box.width, box.minX))
                box.origin.y = max(bounds.minY, min(bounds.maxY - box.height, box.minY))
                if dots.contains(where: { distance(box, $0.insetBy(dx: ($0.width - $0.height) / 2, dy: 0)) < unit * 1.08 }) { continue }
                if placed.contains(where: { box.intersects($0) }) { continue }
                result[i] = box
                break search
            }
        }
        placed.append(result[i])
    }
    return result
}
