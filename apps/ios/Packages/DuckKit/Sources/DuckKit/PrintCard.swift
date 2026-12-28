import CoreText
import Foundation
import ImageIO
import UniformTypeIdentifiers

/// Use the same page as Print, at two pixels per point.
public func cardPicture(_ card: Card, world: World) throws -> Data {
    let paper = CGRect(x: 0, y: 0, width: 612, height: 792)
    let data = NSMutableData()
    guard card.shown != nil,
          let context = CGContext(data: nil, width: 1224, height: 1584, bitsPerComponent: 8, bytesPerRow: 0,
                                  space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue),
          let output = CGImageDestinationCreateWithData(data, UTType.png.identifier as CFString, 1, nil)
    else { throw CocoaError(.fileWriteUnknown) }
    context.scaleBy(x: 2, y: 2)
    context.setFillColor(gray: 1, alpha: 1)
    context.fill(paper)
    context.setFillColor(gray: 0, alpha: 1)
    context.translateBy(x: 0, y: paper.height)
    context.scaleBy(x: 1, y: -1)
    drawCard(card, world: world, in: context, paper: paper, printable: paper)
    guard let image = context.makeImage() else { throw CocoaError(.fileWriteUnknown) }
    CGImageDestinationAddImage(output, image, nil)
    guard CGImageDestinationFinalize(output) else { throw CocoaError(.fileWriteUnknown) }
    return data as Data
}

/// Draw in paper points, with the origin at the top left, just like UIKit.
public func drawCard(_ card: Card, world: World, in context: CGContext, paper: CGRect, printable: CGRect) {
    let area = printable.intersection(paper.insetBy(dx: 36, dy: 36)).insetBy(dx: 3, dy: 3)
    guard let shown = card.shown, !area.isEmpty else { return }
    let width = max(520, area.width)
    let habit = card.habit
    func place(_ name: String) -> String { name.hasPrefix("The ") ? "the " + name.dropFirst(4) : name }
    let spot = place(world.nearestPlace(to: shown.round.notes.middle))
    let facts = shown.reveal
    let called = facts.calledNotClearing
    let group = shown.missing.isEmpty ? "1 person alone. \(TableWords.all) 1 round." : facts.groupLine(alone: true)
    let seen = card.seenBefore ? "You saw this round before." : "Your first look in this session."
    let title = card.line.leftOpen ? "Still open" : habit.state == .dead ? "These notes are old"
        : card.line.team != nil ? "Team plan" : "One job. One person."
    let playerLines = card.playerLines(in: world)

    // Measure first. Keep the map and small type readable when the plan is long.
    var lines: [(CTLine, CGFloat)] = []
    var height: CGFloat = 0
    var map = CGRect.zero
    for size: CGFloat in [24, 20, 17, 15] {
        lines.removeAll()
        height = 0
        func add(_ words: String, _ points: CGFloat = 12, bold: Bool = false, gap: CGFloat = 4) {
            let string = printText(words, points, bold)
            let setter = CTTypesetterCreateWithAttributedString(string)
            var start = 0
            while start < string.length {
                let count = CTTypesetterSuggestLineBreak(setter, start, width)
                guard count > 0 else { break }
                let line = CTTypesetterCreateLine(setter, CFRange(location: start, length: count))
                var ascent: CGFloat = 0, descent: CGFloat = 0
                CTLineGetTypographicBounds(line, &ascent, &descent, nil)
                lines.append((line, height + ascent))
                height += ceil(ascent + descent + points * 0.18)
                start += count
            }
            height += gap
        }
        add("I Said Duck   /   \(world.name)   /   \(title)", 12, bold: true, gap: 10)
        if facts.coachReading == nil && card.result == .uncertain { add(TableWords.unsure, 14, bold: true) }
        add(card.text, size, bold: true, gap: 10)
        for line in facts.caption { add(line) }
        if habit.state == .dead && !card.line.newPlan { add(card.line.leftOpen ? card.line.text : "The plan was: \(card.line.text)") }
        add("Coach: \(shown.round.wording)", 14, gap: 10)
        add("\(group) \(seen)", 11)
        let wide: CGFloat = size >= 20 ? 300 : 240
        map = CGRect(x: (width - wide) / 2, y: height + 8, width: wide, height: wide * world.size.h / world.size.w)
        height = map.maxY + 12
        for row in playerLines { add(row) }
        for seat in Seat.allCases where !card.line.newPlan {
            let arrow = shown.arrows.first { $0.seat == seat }
            let action: String
            let job = "Check \(spot) as the plan says."
            let hasJob = card.line.assignedSeat == seat && habit.state != .dead
            if let arrow {
                let there = !arrow.hold && place(arrow.endsNear) == spot
                let go = arrow.hold ? "Stay where you start." : "Go to \(place(arrow.endsNear))."
                if habit.state == .dead {
                    action = there ? "You drew \(spot). Skip that check unless you see it." : "Skip the check at \(spot) unless you see it. \(go)"
                }
                else if card.line.leftOpen { action = go }
                else if hasJob { action = job }
                else if there { action = card.handOff(spot) }
                else if facts.clears.contains(seat) { action = card.handOff(spot, go: go) }
                else if called == seat { action = go }
                else { action = "No change for you. \(go)" }
            } else { action = hasJob ? "No answer. \(job)" : "No answer." }
            add("Seat \(seat.rawValue). \(action)")
        }
        height += 10
        add(habit.stillTrue, 12, bold: true)
        for line in habit.countLines { add(line) }
        height += 10
        add("For the day before. Players may not bring it into an official match.", 11)
        add("Made-up teams, map, counts and dates. The coach locked the choices before anyone drew.", 10)
        if height <= area.height { break }
    }
    context.saveGState()
    defer { context.restoreGState() }
    let scale = min(1, area.width / width, area.height / height)
    context.translateBy(x: area.midX - width * scale / 2, y: area.minY)
    context.scaleBy(x: scale, y: scale)
    context.textMatrix = CGAffineTransform(scaleX: 1, y: -1)
    for (line, y) in lines {
        context.textPosition = CGPoint(x: 0, y: y)
        CTLineDraw(line, context)
    }
    context.translateBy(x: map.minX, y: map.minY)
    drawMap(shown, world, context, map.width / world.size.w)
}

private func printText(_ words: String, _ size: CGFloat, _ bold: Bool) -> NSAttributedString {
    let font = CTFontCreateWithName((bold ? "Helvetica-Bold" : "Helvetica") as CFString, size, nil)
    let text = words.components(separatedBy: .newlines).joined(separator: " ")
    return NSAttributedString(string: text, attributes: [NSAttributedString.Key(kCTFontAttributeName as String): font])
}

private func drawMap(_ shown: Shown, _ world: World, _ c: CGContext, _ unit: CGFloat) {
    func at(_ p: Point) -> CGPoint { CGPoint(x: p.x * unit, y: p.y * unit) }
    c.setLineJoin(.round)
    c.setLineWidth(1)
    c.setStrokeColor(gray: 0.55, alpha: 1)
    for wall in world.walls {
        c.addLines(between: wall.map(at))
        c.closePath()
        c.strokePath()
    }
    c.setStrokeColor(gray: 0, alpha: 1)
    c.setLineWidth(1.5)
    c.addLines(between: shown.round.notes.spot.map(at))
    c.closePath()
    c.strokePath()
    for arrow in shown.arrows {
        let start = at(shown.round.scene.start(of: arrow.seat))
        let dot = CGRect(x: start.x - 6, y: start.y - 6, width: 12, height: 12)
        if arrow.hold {
            c.strokeEllipse(in: dot.insetBy(dx: -3, dy: -3))
        } else {
            let shape = ArrowShape(path: arrow.path, wide: 1.5, unit: unit, world: world)
            if !shape.line.isEmpty {
                c.addLines(between: shape.line)
                c.strokePath()
            }
            c.setFillColor(gray: 0, alpha: 1)
            c.addLines(between: shape.head)
            c.fillPath()
        }
        c.setFillColor(gray: 1, alpha: 1)
        c.fillEllipse(in: dot)
        c.strokeEllipse(in: dot)
        let label = CTLineCreateWithAttributedString(printText(String(arrow.seat.rawValue), 9, true))
        c.textPosition = CGPoint(x: start.x - 2.5, y: start.y + 3)
        CTLineDraw(label, c)
    }
}
