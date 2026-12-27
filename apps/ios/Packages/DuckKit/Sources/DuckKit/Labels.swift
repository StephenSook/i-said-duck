import CoreGraphics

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
