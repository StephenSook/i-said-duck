import DuckKit
import SwiftUI

/// The made-up map lying flat, with the drawn paths standing up from it. Higher is later.
struct TablePicture: View, Animatable {
    let table: TableModel
    /// In radians.
    var turn: Double
    let second: Double
    let following: Seat?
    let onTurn: (Double) -> Void
    let onFollow: (Seat) -> Void
    @ScaledMetric(relativeTo: .caption) private var textScale = 1.0

    nonisolated var animatableData: Double {
        get { turn }
        set { turn = newValue }
    }

    var body: some View {
        GeometryReader { box in
            let picture = TableProjection(table: table, size: box.size, turn: turn)
            // Lines, dots and numbers grow with the picture, and the numbers also with the person's own text size.
            let big = min(max(box.size.width / 420, 1), 1.6)
            let side = 28 * max(min(textScale, 1.5), big)
            let labels = picture.labels(side)
            Canvas { context, _ in
                TableDrawing(table: table, picture: picture, labels: labels, second: second, following: following, text: side * 0.54, big: big).draw(in: context)
            }
            .contentShape(.rect)
            .gesture(SpatialTapGesture().onEnded { tap in
                if let seat = picture.seat(at: tap.location, labels: labels, second: second) { onFollow(seat) }
            })
            // The near edge follows the finger.
            .gesture(SidewaysDrag { onTurn(-$0 / 120) })
        }
        .accessibilityElement()
        .accessibilityLabel("\(TableWords.title). \(TableWords.window(table))")
        .accessibilityAddTraits(.isImage)
        .accessibilityIdentifier("table")
    }
}

/// A drag to the side. One that goes up or down is left to the page, so the page still scrolls.
private struct SidewaysDrag: UIGestureRecognizerRepresentable {
    let moved: (Double) -> Void

    func makeCoordinator(converter: CoordinateSpaceConverter) -> Judge { Judge() }

    func makeUIGestureRecognizer(context: Context) -> UIPanGestureRecognizer {
        let pan = UIPanGestureRecognizer()
        pan.maximumNumberOfTouches = 1
        pan.delegate = context.coordinator
        return pan
    }

    func handleUIGestureRecognizerAction(_ pan: UIPanGestureRecognizer, context: Context) {
        guard pan.state == .changed else { return }
        moved(pan.translation(in: pan.view).x)
        pan.setTranslation(.zero, in: pan.view)
    }

    final class Judge: NSObject, UIGestureRecognizerDelegate {
        func gestureRecognizerShouldBegin(_ recognizer: UIGestureRecognizer) -> Bool {
            guard let pan = recognizer as? UIPanGestureRecognizer else { return true }
            let speed = pan.velocity(in: pan.view)
            return abs(speed.x) > abs(speed.y)
        }

        /// The page waits until it is clear that this drag is not for the table.
        func gestureRecognizer(_ recognizer: UIGestureRecognizer, shouldBeRequiredToFailBy other: UIGestureRecognizer) -> Bool {
            other is UIPanGestureRecognizer
        }
    }
}

enum TableInk {
    static let early = Color(hex: 0x829CB9)
    static func ribbon(_ seat: Seat, following: Seat?) -> Color {
        following == nil ? Look.deepSky : seat == following ? Look.ink : Color(hex: 0x4F7391)
    }

    static func stripes(_ table: TableModel, secondsPerStripe: Double) -> [ClosedRange<Double>] {
        let open = table.covered - table.start
        guard open > 0 else { return [] }
        let count = max(2, ceil(open / secondsPerStripe))
        let pitch = open / (count - 0.5)
        return (0..<Int(count)).map {
            let start = table.start + Double($0) * pitch
            return start...(start + pitch / 2)
        }
    }
}

@MainActor private struct TableDrawing {
    let table: TableModel
    let picture: TableProjection
    let labels: [CGRect]
    let second: Double
    let following: Seat?
    let text: CGFloat
    let big: CGFloat

    private static let inside = Color(hex: 0x3A4A66)
    private static let walls = Color(hex: 0xBDCFE2)

    /// The eye looks down, so everything above the sheet is in front of it, and everything below is seen through it.
    func draw(in context: GraphicsContext) {
        context.fill(shape(picture.sheet(at: 0)), with: .color(.white))
        for wall in table.world.walls { context.fill(shape(wall.map { picture.place($0) }), with: .color(Self.walls)) }
        // The one we follow comes last, so it is on top.
        let ribbons = table.ribbons.filter { $0.id != following } + table.ribbons.filter { $0.id == following }

        for ribbon in ribbons where ribbon.arrow.hold { foot(of: ribbon, in: context) }
        column(from: 0, to: second, in: context)
        for ribbon in ribbons { draw(ribbon.piece(from: 0, to: second), of: ribbon, in: context) }
        context.fill(shape(picture.sheet(at: second)), with: .color(Color(hex: 0x00AEEF).opacity(0.24)))
        context.stroke(shape(picture.sheet(at: second)), with: .color(Look.deepSky.opacity(0.5)), lineWidth: 1)
        column(from: second, to: table.limit, in: context)
        for ribbon in ribbons {
            draw(ribbon.piece(from: second, to: .infinity), of: ribbon, in: context)
            wait(after: ribbon, in: context)
        }
        for ribbon in ribbons { leader(ribbon, in: context) }
        for ribbon in ribbons { number(ribbon, in: context) }
        dots(ribbons, in: context)
    }

    private func shape(_ corners: [CGPoint]) -> Path {
        var path = Path()
        path.addLines(corners)
        path.closeSubpath()
        return path
    }

    private func label(_ words: String, _ colour: Color) -> Text { Text(words).font(.custom("Nunito-Black", fixedSize: text)).foregroundStyle(colour) }

    // MARK: the ring

    /// A hollow column. Before the entry it is only glass. After that it is striped while open and solid while covered.
    private func column(from low: Double, to high: Double, in context: GraphicsContext) {
        let (front, back) = (picture.ring(front: true), picture.ring(front: false))
        func band(_ half: [Point], _ from: Double, _ to: Double, _ colour: Color) {
            let (from, to) = (max(from, low), min(to, high))
            guard from < to else { return }
            context.fill(shape(half.map { picture.place($0, at: from) } + half.reversed().map { picture.place($0, at: to) }), with: .color(colour))
        }
        func rim(_ second: Double, _ colour: Color, _ wide: CGFloat) {
            guard second >= low, second <= high else { return }
            context.stroke(shape(table.spot.map { picture.place($0, at: second) }), with: .color(colour), style: StrokeStyle(lineWidth: wide, lineJoin: .round))
        }
        if low == 0 { context.fill(shape(table.spot.map { picture.place($0) }), with: .color(TableInk.early.opacity(0.5))) }
        band(back, 0, table.start, TableInk.early.opacity(0.35))
        band(front, 0, table.start, TableInk.early.opacity(0.55))

        guard table.coachWord == nil else { return }
        let stripes = TableInk.stripes(table, secondsPerStripe: 10 / picture.perSecond)
        if !stripes.isEmpty {
            for stripe in stripes { band(back, stripe.lowerBound, stripe.upperBound, Look.deepCoral.opacity(0.35)) }
            for stripe in stripes { band(front, stripe.lowerBound, stripe.upperBound, Look.deepCoral) }
            for side in [front[0], front[front.count - 1]] {
                let (from, to) = (max(table.start, low), min(table.covered, high))
                if from < to { context.stroke(Path { $0.addLines([picture.place(side, at: from), picture.place(side, at: to)]) }, with: .color(Look.deepCoral), lineWidth: 2) }
            }
        }
        band(back, table.covered, table.limit, Self.inside)
        band(front, table.covered, table.limit, Look.ink)
        rim(table.limit, table.covered < table.limit ? Look.ink : Look.deepCoral, 2.5)
    }

    // MARK: the paths

    private func colour(_ ribbon: Ribbon) -> Color { TableInk.ribbon(ribbon.id, following: following) }

    private func draw(_ piece: [Moment], of ribbon: Ribbon, in context: GraphicsContext) {
        guard piece.count > 1 else { return }
        let wide = (ribbon.id == following ? 8 : 5) * big
        let line = Path { $0.addLines(piece.map(picture.place)) }
        context.stroke(line, with: .color(.white), style: StrokeStyle(lineWidth: wide + 3, lineCap: .butt, lineJoin: .round))
        context.stroke(line, with: .color(colour(ribbon)), style: StrokeStyle(lineWidth: wide, lineCap: .round, lineJoin: .round))
    }

    /// Somebody who stays has a ring on the floor, as on the flat map, and a post on it.
    private func foot(of ribbon: Ribbon, in context: GraphicsContext) {
        let middle = picture.place(ribbon.moments[0])
        let ring = Path(ellipseIn: CGRect(x: middle.x - 14 * big, y: middle.y - 6 * big, width: 28 * big, height: 12 * big))
        context.fill(ring, with: .color(.white))
        context.stroke(ring, with: .color(colour(ribbon)), lineWidth: 3 * big)
    }

    /// They stand at the end of their path until the second on the slider.
    private func wait(after ribbon: Ribbon, in context: GraphicsContext) {
        guard second > ribbon.end.second else { return }
        let line = Path { $0.addLines([picture.place(ribbon.end), picture.place(ribbon.at(second))]) }
        context.stroke(line, with: .color(colour(ribbon)), style: StrokeStyle(lineWidth: 3 * big, dash: [3 * big, 5 * big]))
    }

    private func box(of ribbon: Ribbon) -> CGRect { zip(table.ribbons, labels).first { $0.0.id == ribbon.id }!.1 }

    /// From the end of a path to its number.
    private func leader(_ ribbon: Ribbon, in context: GraphicsContext) {
        let box = box(of: ribbon)
        let end = picture.place(ribbon.end)
        let middle = CGPoint(x: box.midX, y: box.midY)
        // The white around them keeps a dark line readable on the dark column.
        let line = Path { $0.addLines([end, middle]) }
        let tip = (ribbon.id == following ? 6 : 4) * big
        let point = Path(ellipseIn: CGRect(x: end.x - tip, y: end.y - tip, width: tip * 2, height: tip * 2))
        context.stroke(line, with: .color(.white), lineWidth: 4 * big)
        context.stroke(point, with: .color(.white), lineWidth: 3 * big)
        context.stroke(line, with: .color(colour(ribbon)), lineWidth: 2 * big)
        context.fill(point, with: .color(colour(ribbon)))
    }

    private func number(_ ribbon: Ribbon, in context: GraphicsContext) {
        let box = box(of: ribbon)
        let circle = Path(ellipseIn: box)
        context.fill(circle, with: .color(colour(ribbon)))
        context.stroke(circle, with: .color(.white), lineWidth: 2)
        context.draw(label("\(ribbon.id.rawValue)", .white), at: CGPoint(x: box.midX, y: box.midY))
    }

    /// One yellow dot for each seat, all at the same second. Dots that are too close become one with a count.
    private func dots(_ ribbons: [Ribbon], in context: GraphicsContext) {
        var left = ribbons.filter { following == nil || $0.id == following }.map { picture.place($0.at(second)) }
        while let first = left.first {
            let near = left.filter { hypot($0.x - first.x, $0.y - first.y) < 12 * big }
            left.removeAll { near.contains($0) }
            let round = near.count == 1 ? 7 * big : text * 0.8
            let dot = Path(ellipseIn: CGRect(x: first.x - round, y: first.y - round, width: round * 2, height: round * 2))
            context.stroke(dot, with: .color(.white), lineWidth: 6)
            context.fill(dot, with: .color(Look.sun))
            context.stroke(dot, with: .color(Look.ink), lineWidth: 2.5)
            if near.count > 1 { context.draw(Text("x\(near.count)").font(.custom("Nunito-Black", fixedSize: text * 0.85)).foregroundStyle(Look.ink), at: first) }
        }
    }
}
