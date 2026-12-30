import DuckKit
import RealityKit
import SwiftUI

@MainActor struct PaperBoard {
    let table: TableModel
    let paper: PaperTable

    func draw(in model: Entity, following: Seat?) {
        model.children.removeAll()
        let box = MeshResource.generateBox(size: 1)
        // A narrow strip for each edge keeps the actual shape of the spot.
        func band(_ low: Double, _ high: Double, _ colour: Color) {
            guard low < high, let first = table.spot.first else { return }
            var material = UnlitMaterial(color: UIColor(colour))
            if low == 0 { material.blending = .transparent(opacity: .init(floatLiteral: 0.45)) }
            for (a, b) in zip(table.spot, table.spot.dropFirst() + [first]) {
                let start = paper.place(a, at: (low + high) / 2)
                let end = paper.place(b, at: (low + high) / 2)
                let edge = ModelEntity(mesh: box, materials: [material])
                edge.position = (start + end) / 2
                edge.scale = [distance(start, end), Float((high - low) * paper.perSecond), 0.0006]
                edge.orientation = simd_quatf(angle: atan2(start.z - end.z, end.x - start.x), axis: [0, 1, 0])
                model.addChild(edge)
            }
        }
        band(0, table.start, TableInk.early)
        if table.coachWord == nil {
            for stripe in TableInk.stripes(table, secondsPerStripe: 0.006 / paper.perSecond) {
                band(stripe.lowerBound, stripe.upperBound, Look.deepCoral)
            }
            band(table.covered, table.limit, Look.ink)
        }
        for ribbon in table.ribbons {
            let colour = TableInk.ribbon(ribbon.id, following: following)
            let material = UnlitMaterial(color: UIColor(colour))
            let width: Float = following == ribbon.id ? 0.0045 : 0.0028
            let points = ribbon.moments.map(paper.place)
            for (a, b) in zip(points, points.dropFirst()) where a != b {
                let piece = ModelEntity(mesh: box, materials: [material])
                piece.position = (a + b) / 2
                piece.scale = [width, distance(a, b) + width / 3, width]
                piece.orientation = simd_quatf(from: [0, 1, 0], to: normalize(b - a))
                model.addChild(piece)
            }
        }
    }
}

/// Project the numbers into the viewer's plane. They stay upright and can move apart even for identical paths.
@MainActor final class PaperLabels: UIView {
    private var boxes: [CGRect] = []
    private var board: PaperBoard?
    private var second = 0.0
    private var following: Seat?
    private weak var model: Entity?

    func update(_ board: PaperBoard, second: Double, following: Seat?, model: Entity) {
        self.board = board
        self.second = second
        self.following = following
        self.model = model
        setNeedsDisplay()
    }

    private func project(_ moment: Moment) -> CGPoint? {
        guard let board, let model, let view = superview as? ARView else { return nil }
        return view.project(model.convert(position: board.paper.place(moment), to: nil))
    }

    func seat(at tap: CGPoint) -> Seat? {
        board?.table.seat(at: tap, labels: boxes, second: second, project: project)
    }

    override func draw(_ rect: CGRect) {
        guard let board, let ctx = UIGraphicsGetCurrentContext() else { return }
        let ribbons = board.table.ribbons
        let ends = ribbons.map { project($0.end) }
        let dots = ribbons.map { project($0.at(second)) }
        let visible = ends.indices.filter { ends[$0].map(bounds.contains) == true }
        let avoid = dots.compactMap { $0 }.map { CGRect(origin: $0, size: .zero).insetBy(dx: -10, dy: -10) }
        let places = placeLabels(at: visible.compactMap { ends[$0] }, size: CGSize(width: 36, height: 36),
                                 in: bounds.insetBy(dx: 2, dy: 2), avoiding: avoid)
        boxes = Array(repeating: .null, count: ribbons.count)
        for (index, box) in zip(visible, places) {
            guard let end = ends[index] else { continue }
            boxes[index] = box
            let seat = ribbons[index].id
            let colour = UIColor(TableInk.ribbon(seat, following: following))
            let middle = CGPoint(x: box.midX, y: box.midY)
            ctx.setStrokeColor(colour.cgColor)
            ctx.setLineWidth(2)
            ctx.strokeLineSegments(between: [end, middle])
            ctx.setFillColor(colour.cgColor)
            ctx.fillEllipse(in: box)
            ctx.setStrokeColor(UIColor.white.cgColor)
            ctx.strokeEllipse(in: box)
            let text = NSAttributedString(string: String(seat.rawValue), attributes: [
                .font: UIFont(name: "Nunito-Black", size: 20) ?? .systemFont(ofSize: 20, weight: .black),
                .foregroundColor: UIColor.white,
            ])
            text.draw(at: CGPoint(x: middle.x - text.size().width / 2, y: middle.y - text.size().height / 2))
        }
        for i in ribbons.indices where following == nil || following == ribbons[i].id {
            guard let dot = dots[i] else { continue }
            ctx.setLineWidth(2)
            ctx.setStrokeColor(UIColor(Look.ink).cgColor)
            if second > ribbons[i].end.second, let end = ends[i] {
                ctx.setLineDash(phase: 0, lengths: [3, 5])
                ctx.strokeLineSegments(between: [end, dot])
                ctx.setLineDash(phase: 0, lengths: [])
            }
            let circle = CGRect(origin: dot, size: .zero).insetBy(dx: -7, dy: -7)
            ctx.setFillColor(UIColor(Look.sun).cgColor)
            ctx.fillEllipse(in: circle)
            ctx.strokeEllipse(in: circle)
        }
    }
}
