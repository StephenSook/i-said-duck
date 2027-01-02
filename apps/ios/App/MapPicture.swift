import DuckKit
import SwiftUI

/// One arrow on the map. A paper gap keeps it readable where lines cross.
struct MapArrow {
    let seat: Seat
    let path: [Point]
    var stamp: Stamp?
    /// Shown beside the arrowhead after the reveal.
    var second: Double?
    var mine = false
    /// Somebody who stays on their dot gets a ring, not an arrow.
    var hold = false
}

/// The made-up map, drawn from the shared file. `drawn` runs every arrow from 0 to 1 at the same time.
struct MapPicture: View, Animatable {
    let world: World
    let scene: PublicScene
    let spot: [Point]
    let spotWord: String
    var me: Seat?
    var arrows: [MapArrow] = []
    var names = false
    /// Seats that gave no answer stay on the map, but faint.
    var missing: [Seat] = []
    var drawn: Double = 1
    /// After the reveal the word makes room for the arrows. While someone draws it stays where it is, under their arrow.
    var revealed = false
    var playback: TableModel.Playback?
    var guess: LiveSeat.Guess?
    @ScaledMetric(relativeTo: .caption) private var textScale = 1.0

    nonisolated var animatableData: Double {
        get { drawn }
        set { drawn = newValue }
    }

    var body: some View {
        Canvas { context, size in
            MapDrawing(map: self, size: size, textScale: min(textScale, 1.5)).draw(in: &context)
        }
        .aspectRatio(world.size.w / world.size.h, contentMode: .fit)
        .background(Look.paper)
        .clipShape(.rect(cornerRadius: 12))
    }
}

/// Everything here is in points on the screen.
@MainActor struct MapDrawing {
    let map: MapPicture
    let unit: CGFloat
    let text: CGFloat
    let frame: CGRect

    init(map: MapPicture, size: CGSize, textScale: CGFloat) {
        self.map = map
        unit = size.width / map.world.size.w
        text = max(12, unit * 1.7) * textScale
        frame = CGRect(origin: .zero, size: size)
    }

    func at(_ p: Point) -> CGPoint { CGPoint(x: p.x * unit, y: p.y * unit) }
    func line(_ points: [Point]) -> Path { Path { $0.addLines(points.map(at)) } }
    func shape(_ corners: [CGPoint]) -> Path {
        var path = Path()
        path.addLines(corners)
        path.closeSubpath()
        return path
    }

    var labels: [CGRect] {
        let players = map.scene.players
        var boxes = players.map { dot(for: $0) }
        let seats = players.indices.filter { players[$0].seat != nil }
        let placed = seatLabels(seats.map { boxes[$0] }, in: frame.insetBy(dx: 2, dy: 2))
        for (index, label) in zip(seats, placed) { boxes[index] = label }
        return boxes
    }

    func moved(_ player: PublicScene.Player, _ box: CGRect) -> Bool {
        player.seat != nil && box != dot(for: player)
    }

    func draw(in context: inout GraphicsContext) {
        for wall in map.world.walls { context.fill(line(wall), with: .color(Look.wall)) }

        var ring = line(map.spot)
        ring.closeSubpath()
        let dots = labels
        let rings = map.arrows.filter(\.hold).compactMap { arrow in
            zip(map.scene.players, dots).first { $0.0.seat == arrow.seat }.map { (arrow, $0.1.insetBy(dx: -ringGap, dy: -ringGap)) }
        }
        let wordSize = context.resolve(label(map.spotWord, .white)).measure(in: CGSize(width: .greatestFiniteMagnitude, height: frame.height))
        let size = CGSize(width: wordSize.width + text * 1.4, height: wordSize.height + 4)
        let people = dots + map.scene.players.map { dot(for: $0) }
        let word = freeFrame(size, by: ring.boundingRect, avoiding: people + rings.map(\.1))
        let scale = word.width / size.width
        if map.names { drawNames(in: context, avoiding: dots + rings.map(\.1) + [ring.boundingRect, word]) }

        if !word.isEmpty {
            // Ties the word to the ring when it had to move away.
            let middle = CGPoint(x: ring.boundingRect.midX, y: ring.boundingRect.midY)
            context.stroke(Path { $0.addLines([middle, CGPoint(x: word.midX, y: word.midY)]) }, with: .color(Look.ink), lineWidth: max(2, unit * 0.5))
            context.fill(ring, with: .color(Look.paper))
        }
        context.fill(ring, with: .color(.white.opacity(0.7)))
        if map.playback?.status == .open {
            var stripes = context
            stripes.clip(to: ring)
            let area = ring.boundingRect
            for x in stride(from: area.minX - area.height, to: area.maxX, by: 8) {
                let stripe = Path { $0.addLines([CGPoint(x: x, y: area.maxY), CGPoint(x: x + area.height, y: area.minY)]) }
                stripes.stroke(stripe, with: .color(Look.deepCoral), lineWidth: 4)
            }
        } else if map.playback?.status == .covered {
            context.fill(ring, with: .color(Look.deepSky))
        }
        context.stroke(ring, with: .color(Look.ink), style: StrokeStyle(lineWidth: max(2, unit * 0.5), lineJoin: .round))
        let short = shortMoves(dots)
        if !map.revealed { pill(word, scale: scale, in: context) }
        var trails: [(MapArrow, ArrowShape)] = []
        for arrow in map.arrows where !arrow.hold {
            if let trail = drawTrail(arrow, in: context) { trails.append((arrow, trail)) }
        }
        for (player, box) in zip(map.scene.players, dots) where moved(player, box) {
            var leader = context
            if let seat = player.seat, map.missing.contains(seat) { leader.opacity = 0.4 }
            let start = at(player.at)
            let link = Path { $0.addLines([start, CGPoint(x: box.midX, y: box.midY)]) }
            leader.stroke(link, with: .color(Look.ink), lineWidth: 2)
            leader.fill(Path(ellipseIn: CGRect(x: start.x - 3, y: start.y - 3, width: 6, height: 6)), with: .color(Look.ink))
        }
        for (arrow, trail) in trails {
            finish(arrow, trail, withHead: short[arrow.seat] == nil, in: context)
        }
        if let guess = map.guess {
            let path: Path
            if guess.draft.hold, let index = map.scene.players.firstIndex(where: { $0.seat == guess.about }) {
                let box = dots[index].insetBy(dx: -2 * ringGap, dy: -2 * ringGap)
                path = Path(roundedRect: box, cornerRadius: box.height / 2)
            } else {
                path = line(guess.draft.path)
            }
            for (colour, width) in [(Look.paper, 5.0), (Look.ink, 3.0)] {
                context.stroke(path, with: .color(colour), style: StrokeStyle(lineWidth: width, lineJoin: .round, dash: [6, 5]))
            }
        }
        if map.revealed { pill(word, scale: scale, in: context) }
        for (player, box) in zip(map.scene.players, dots) {
            if let seat = player.seat, let move = short[seat] { draw(move, of: seat, at: at(player.at), in: context) } else { draw(player, box, in: context) }
        }
        for (arrow, box) in rings { stay(arrow, box, in: context) }
        if map.drawn >= 1 && map.playback == nil { drawSeconds(in: context, avoiding: dots + rings.map(\.1) + [word, ring.boundingRect]) }
    }

    private func label(_ words: String, _ colour: Color) -> Text {
        Text(words).font(.custom("Nunito-Black", fixedSize: text)).foregroundStyle(colour)
    }

    private func pill(_ box: CGRect, scale: CGFloat, in context: GraphicsContext) {
        guard !box.isEmpty else { return }
        var context = context
        context.fill(Path(roundedRect: box, cornerRadius: box.height / 2), with: .color(Look.ink))
        context.translateBy(x: box.midX, y: box.midY)
        context.scaleBy(x: scale, y: scale)
        context.draw(label(map.spotWord, .white), at: .zero)
    }

    /// Under the ring when that is free. When arrows are in the way, the closest free place. Asked of whole paths, so it stays still while they run.
    private func freeFrame(_ size: CGSize, by ring: CGRect, avoiding people: [CGRect]) -> CGRect {
        let walks = map.arrows.filter { map.revealed && !$0.hold && $0.path.count > 1 }
        let heads = walks.map { shape(shape(of: $0, along: $0.path).head).boundingRect }
        let tiles = walks.compactMap { arrow in arrow.stamp.flatMap { arrow.path.point(at: $0.at) }.map { tile(at: at($0)) } }
        let trails = walks.flatMap { arrow in (0...40).compactMap { arrow.path.point(at: Double($0) / 40).map(at) } }
        return spotLabel(by: ring, size: size, in: frame.insetBy(dx: 4, dy: 4), people: people,
                         avoiding: heads + tiles, trails: trails)
    }

    private func drawNames(in context: GraphicsContext, avoiding taken: [CGRect]) {
        var taken = taken
        for place in map.world.places {
            let name = context.resolve(Text(place.name).font(.custom("Nunito-ExtraBold", fixedSize: text)).foregroundStyle(Look.quietText))
            let size = name.measure(in: frame.size)
            let middle = at(place.at)
            let box = CGRect(x: middle.x - size.width / 2, y: middle.y - size.height / 2, width: size.width, height: size.height)
            // A name that would sit under something else is left out. The list always has all of them.
            guard frame.insetBy(dx: 2, dy: 2).contains(box), !taken.contains(where: { $0.intersects(box) }) else { continue }
            context.draw(name, at: middle)
            taken.append(box.insetBy(dx: -4, dy: 0)) // Two names never touch.
        }
    }

    // MARK: people

    private func dot(for player: PublicScene.Player) -> CGRect {
        let high = text * 1.75
        let wide = player.seat != nil && player.seat == map.me ? text * 2.8 : high
        let middle = at(player.at)
        return CGRect(x: middle.x - wide / 2, y: middle.y - high / 2, width: wide, height: high)
    }

    private func draw(_ player: PublicScene.Player, _ box: CGRect, in context: GraphicsContext) {
        let middle = CGPoint(x: box.midX, y: box.midY)
        guard let seat = player.seat else {
            let far = box.height * 0.62
            let diamond = shape([CGPoint(x: middle.x, y: middle.y - far), CGPoint(x: middle.x + far, y: middle.y), CGPoint(x: middle.x, y: middle.y + far), CGPoint(x: middle.x - far, y: middle.y)])
            context.fill(diamond, with: .color(Look.deepCoral))
            context.stroke(diamond, with: .color(.white), lineWidth: 2)
            context.draw(label("E", .white), at: middle)
            return
        }
        var context = context
        if map.missing.contains(seat) { context.opacity = 0.4 }
        let pill = Path(roundedRect: box, cornerRadius: box.height / 2)
        context.fill(pill, with: .color(seat == map.me ? Look.ink : Look.deepSky))
        context.stroke(pill, with: .color(.white), lineWidth: 2)
        context.draw(label(seat == map.me ? "You" : "\(seat.rawValue)", .white), at: middle)
    }

    /// Arrows too short for the name on their start. Asked of the whole path, so nothing changes while an arrow runs.
    private func shortMoves(_ dots: [CGRect]) -> [Seat: ShortMove] {
        var moves: [Seat: ShortMove] = [:]
        for arrow in map.arrows where !arrow.hold && arrow.path.count > 1 {
            guard let (player, box) = zip(map.scene.players, dots).first(where: { $0.0.seat == arrow.seat }) else { continue }
            if moved(player, box) { continue }
            moves[arrow.seat] = ShortMove(from: at(player.at), head: shape(of: arrow, along: arrow.path).head, text: text, name: box.size)
        }
        return moves
    }

    /// The start of a short arrow: the number of the seat, with the head on top once the arrow is there.
    private func draw(_ move: ShortMove, of seat: Seat, at start: CGPoint, in context: GraphicsContext) {
        let colour = seat == map.me || map.arrows.contains { $0.seat == seat && $0.mine } ? Look.ink : Look.deepSky
        let round = text * 0.875
        let dot = Path(ellipseIn: CGRect(x: start.x - round, y: start.y - round, width: round * 2, height: round * 2))
        context.fill(dot, with: .color(colour))
        context.stroke(dot, with: .color(.white), lineWidth: 2)
        context.draw(label("\(seat.rawValue)", .white), at: move.number)
        guard (map.playback?.shares[seat] ?? map.drawn) >= 1 else { return }
        let mark = shape(move.mark)
        context.stroke(mark, with: .color(move.isTick ? colour : Look.paper), style: StrokeStyle(lineWidth: move.isTick ? text * 0.12 : 3, lineJoin: .round))
        context.fill(mark, with: .color(move.isTick ? .white : colour))
    }

    /// How far the ring of somebody who stays is from their dot.
    private var ringGap: CGFloat { text * 0.45 }

    private func stay(_ arrow: MapArrow, _ box: CGRect, in context: GraphicsContext) {
        var context = context
        context.opacity = map.drawn
        let wide = max(arrow.mine ? 4 : 3, unit * (arrow.mine ? 0.7 : 0.5))
        let ring = Path(roundedRect: box, cornerRadius: box.height / 2)
        context.stroke(ring, with: .color(Look.paper), lineWidth: wide + 4)
        context.stroke(ring, with: .color(arrow.mine ? Look.ink : Look.deepSky), lineWidth: wide)
        // On the corner of the ring, so the tile does not cover the number.
        if arrow.stamp != nil { bolt(at: CGPoint(x: box.maxX, y: box.minY), in: context) }
    }

    // MARK: arrows

    private func wide(_ arrow: MapArrow) -> CGFloat { max(arrow.mine ? 5 : 3.5, unit * (arrow.mine ? 0.9 : 0.6)) }
    private func shape(of arrow: MapArrow, along path: [Point]) -> ArrowShape { ArrowShape(path: path, wide: wide(arrow), unit: unit, world: map.world) }

    private func drawTrail(_ arrow: MapArrow, in context: GraphicsContext) -> ArrowShape? {
        let share = map.playback?.shares[arrow.seat] ?? map.drawn
        let walked = arrow.path.first(share: share)
        guard walked.count > 1, share > 0 else { return nil }
        let wide = wide(arrow)
        let colour = arrow.mine ? Look.ink : Look.deepSky
        let arrowShape = shape(of: arrow, along: walked)
        let trail = Path { $0.addLines(arrowShape.line) }
        context.stroke(trail, with: .color(Look.paper), style: StrokeStyle(lineWidth: wide + 4, lineCap: .round, lineJoin: .round))
        context.stroke(trail, with: .color(colour), style: StrokeStyle(lineWidth: wide, lineCap: .round, lineJoin: .round))

        return arrowShape
    }

    private func finish(_ arrow: MapArrow, _ arrowShape: ArrowShape, withHead: Bool, in context: GraphicsContext) {
        let share = map.playback?.shares[arrow.seat] ?? map.drawn
        if withHead {
            let colour = arrow.mine ? Look.ink : Look.deepSky
            let head = shape(arrowShape.head)
            context.stroke(head, with: .color(Look.paper), style: StrokeStyle(lineWidth: 3, lineJoin: .round))
            context.fill(head, with: .color(colour))
        }

        if let stamp = arrow.stamp, share >= stamp.at, let used = arrow.path.point(at: stamp.at) {
            bolt(at: at(used), in: context)
        }
    }

    /// Where an ability is used. The tile stays whole near an edge.
    private func tile(at middle: CGPoint) -> CGRect {
        let side = text * 1.5
        let room = frame.insetBy(dx: side / 2 + 2, dy: side / 2 + 2)
        let middle = CGPoint(x: min(max(middle.x, room.minX), room.maxX), y: min(max(middle.y, room.minY), room.maxY))
        return CGRect(x: middle.x - side / 2, y: middle.y - side / 2, width: side, height: side)
    }

    private func bolt(at middle: CGPoint, in context: GraphicsContext) {
        let box = tile(at: middle)
        let side = box.width
        let tile = Path(roundedRect: box, cornerRadius: 5)
        context.fill(tile, with: .color(Look.sun))
        context.stroke(tile, with: .color(Look.ink), lineWidth: 2)
        var bolt = context.resolve(Image(systemName: "bolt.fill"))
        bolt.shading = .color(Look.ink)
        context.draw(bolt, in: box.insetBy(dx: side * 0.26, dy: side * 0.16))
    }

    /// Each label holds the seat and its second, so five arrows to one place can still be told apart.
    private func drawSeconds(in context: GraphicsContext, avoiding taken: [CGRect]) {
        let timed = map.arrows.filter { $0.second != nil }
        guard !timed.isEmpty else { return }
        let high = text * 1.6
        let widest = timed.map { context.resolve(label("\($0.second!.whole) s", Look.ink)).measure(in: frame.size).width }.max()!
        let size = CGSize(width: high + widest + text * 0.9, height: high)
        let trails = timed.flatMap { arrow in (0...40).compactMap { arrow.path.point(at: Double($0) / 40).map(at) } }
        let boxes = placeLabels(at: timed.map { at($0.path[$0.path.count - 1]) }, size: size, in: frame.insetBy(dx: 3, dy: 3), avoiding: taken, trails: trails)
        for (arrow, box) in zip(timed, boxes) {
            context.fill(Path(roundedRect: box, cornerRadius: high / 2), with: .color(.white))
            context.stroke(Path(roundedRect: box, cornerRadius: high / 2), with: .color(Look.deepSky), lineWidth: 1.5)
            let seat = CGRect(x: box.minX, y: box.minY, width: high, height: high)
            context.fill(Path(ellipseIn: seat), with: .color(Look.deepSky))
            context.draw(label("\(arrow.seat.rawValue)", .white), at: CGPoint(x: seat.midX, y: seat.midY))
            context.draw(label("\(arrow.second!.whole) s", Look.ink), at: CGPoint(x: (seat.maxX + box.maxX) / 2 - 1, y: box.midY))
        }
    }
}
