import CoreText
import Foundation
import ImageIO
import UniformTypeIdentifiers

/// Only display fields go to the share and print controls.
public struct CardSheet: Sendable {
    public let title, text, shareText: String
    public let habit: Habit
    public let shown: Shown?
    public let caption, playerLines: [String]
    public let lockLine: String?

    public init(_ card: Card, world: World) {
        title = card.title
        text = card.text
        shareText = card.shareText
        habit = card.habit
        shown = card.shown
        caption = card.caption + [card.oldPlan].compactMap { $0 }
        playerLines = card.playerLines(in: world)
        lockLine = card.lockLine
    }

    public init(nearby words: String, habit: Habit, shown: Shown?) {
        self.init(nearby: words, habit: habit, shown: shown, doneMeans: shown?.nearbyDoneMeans(words))
    }

    public init(nearby words: String, habit: Habit, shown: Shown?, doneMeans: String?) {
        title = "Room with no internet"
        text = words
        self.habit = habit
        self.shown = shown
        caption = [doneMeans].compactMap { $0 }
        playerLines = []
        lockLine = nil
        shareText = ([title, text] + caption + [Sentences.counts] + habit.countLines + [Sentences.cardGuide, Sentences.madeUp] + habit.watchLines)
            .joined(separator: "\n")
    }
}

/// Use the same page as Print, at two pixels per point.
public func cardPicture(_ card: CardSheet, world: World) throws -> Data {
    let paper = CGRect(x: 0, y: 0, width: 612, height: 792)
    let data = NSMutableData()
    guard let context = CGContext(data: nil, width: 1224, height: 1584, bitsPerComponent: 8, bytesPerRow: 0,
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
public func drawCard(_ card: CardSheet, world: World, in context: CGContext, paper: CGRect, printable: CGRect) {
    let area = printable.intersection(paper.insetBy(dx: 36, dy: 36)).insetBy(dx: 3, dy: 3)
    guard !area.isEmpty else { return }
    let width = max(520, area.width)
    let habit = card.habit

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
        add("I Said Duck   /   \(world.name)   /   \(card.title)", 12, bold: true, gap: 10)
        add(card.text, size, bold: true, gap: 10)
        for line in card.caption { add(line) }
        if let shown = card.shown {
            if !card.playerLines.isEmpty { add("Coach: \(shown.round.wording)", 14, gap: 10) }
            let wide: CGFloat = size >= 20 ? 300 : 240
            map = CGRect(x: (width - wide) / 2, y: height + 8, width: wide, height: wide * world.size.h / world.size.w)
            height = map.maxY + 12
        }
        add(Sentences.counts, 12, bold: true)
        add(habit.stillTrue)
        for line in habit.countLines { add(line) }
        height += 10
        if !card.playerLines.isEmpty {
            add(Sentences.players, 12, bold: true)
            for row in card.playerLines { add(row) }
            height += 10
        }
        add(Sentences.cardGuide, 11)
        if let lock = card.lockLine { add(lock, 10) }
        add(Sentences.madeUp, 10)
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
    guard let shown = card.shown else { return }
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
    let shapes = shown.arrows.filter { !$0.hold }.map { ArrowShape(path: $0.path, wide: 1.5, unit: unit, world: world) }
    for shape in shapes where !shape.line.isEmpty {
        c.addLines(between: shape.line)
        c.strokePath()
    }
    c.setFillColor(gray: 0, alpha: 1)
    for shape in shapes {
        c.addLines(between: shape.head)
        c.fillPath()
    }
    for arrow in shown.arrows {
        let start = at(shown.round.scene.start(of: arrow.seat))
        let dot = CGRect(x: start.x - 6, y: start.y - 6, width: 12, height: 12)
        if arrow.hold { c.strokeEllipse(in: dot.insetBy(dx: -3, dy: -3)) }
        c.setFillColor(gray: 1, alpha: 1)
        c.fillEllipse(in: dot)
        c.strokeEllipse(in: dot)
        let label = CTLineCreateWithAttributedString(printText(String(arrow.seat.rawValue), 9, true))
        c.textPosition = CGPoint(x: start.x - 2.5, y: start.y + 3)
        CTLineDraw(label, c)
    }
}
