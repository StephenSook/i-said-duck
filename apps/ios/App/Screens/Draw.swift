import DuckKit
import SwiftUI

/// One seat draws one arrow. The place and time lists do the whole job without drawing.
struct Draw: View {
    let drawing: Room.Drawing
    let seat: Seat
    @Environment(Game.self) private var game
    @Environment(\.dynamicTypeSize) private var textSize
    @Environment(\.windowWidth) private var window
    @ScaledMetric(relativeTo: .largeTitle) private var faceRoom: CGFloat = 324
    @State private var stroke: Stroke?
    /// Where the finger came down. The system can end a drag without saying so, so the next one is told apart by this.
    @State private var cameDown: CGPoint?
    @State private var place: String?
    @State private var hold = false
    @State private var leaveAt = 0
    @State private var ability: String?
    @State private var useAt = 0.8

    private var world: World { game.content.world }
    private var scene: PublicScene { drawing.round.scene }
    private var path: [Point] { stroke?.path ?? [scene.start(of: seat)] }
    private var opponent: Point { scene.players.first { $0.seat == nil }?.at ?? drawing.round.notes.spot.middle }
    private var tooFar: Bool { game.room.isTooFar(path, leavingAt: Double(leaveAt)) }
    private var draft: Draft {
        if hold { return .staying(at: scene.start(of: seat), using: ability) }
        return Draft(path: stroke?.path ?? [], leaveAt: Double(leaveAt), stamp: ability.map { Stamp(ability: $0, at: useAt) })
    }

    var body: some View {
        Page(tone: Look.sun) {
            SideBySide(share: 0.6) {
                VStack(alignment: .leading, spacing: 8) {
                    titleRow
                    Text("\"\(drawing.round.wording)\"").font(.quote)
                    Text("All five are you. Nobody else has answered.")
                    map
                    When(twoColumns: false) { status }
                }
            } right: {
                When(twoColumns: true) { status }
                choices
            }
            // With very large text the map is far above the button, so the reason is said beside the button.
            if textSize.isAccessibilitySize, let refusal = game.refusal { Fault(why: refusal.why, fix: refusal.fix) }
        } footer: {
            Button("Lock my arrow") {
                game.act { room throws(Refusal) in try room.lock(draft, seat: seat, round: drawing.round.id) }
            }
            .buttonStyle(.main)
        }
        .onChange(of: draft) { game.forgetRefusal() }
    }

    /// After the first lock she may stop early. The empty seats then say that nobody answered.
    private var titleRow: some View {
        let layout = textSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4)) : AnyLayout(HStackLayout())
        return layout {
            // The face stays only when the title and the button still fit on one line with it.
            let face = !textSize.isAccessibilitySize && window - 32 >= faceRoom
            if face { Head(seat: seat) }
            Title(text: "Seat \(seat.rawValue) of 5", size: face ? 32 : 40)
            if !drawing.locked.isEmpty {
                if !textSize.isAccessibilitySize { Spacer(minLength: 8) }
                Button("Show it now") { game.act { room throws(Refusal) in try room.reveal() } }.buttonStyle(.quiet)
                    .accessibilityLabel("Show it now, with \(drawing.locked.count) of 5")
            }
        }
    }

    // MARK: the map

    private var map: some View {
        MapPicture(
            world: world, scene: scene, spot: drawing.round.notes.spot, spotWord: "They set up here", me: seat,
            arrows: [MapArrow(seat: seat, path: path, stamp: draft.stamp, mine: true, hold: hold)], names: true
        )
        .overlay {
            // A drag draws only when it starts near the dot. Anywhere else it scrolls the page, and a tap walks straight there.
            GeometryReader { box in
                let dot = CGPoint(x: path[0].x / world.size.w * box.size.width, y: path[0].y / world.size.h * box.size.height)
                let near = Path(ellipseIn: CGRect(x: dot.x - 56, y: dot.y - 56, width: 112, height: 112)).intersection(Path(CGRect(origin: .zero, size: box.size)))
                Color.clear.contentShape(.rect)
                    .gesture(SpatialTapGesture().onEnded { tap in begin(at: point(tap.location, on: box.size)) })
                Color.clear.contentShape(near).gesture(
                    DragGesture(minimumDistance: 0)
                        .onChanged { touch in
                            let spot = point(touch.location, on: box.size)
                            if cameDown == touch.startLocation { stroke?.move(to: spot) } else { begin(at: spot) }
                            cameDown = touch.startLocation
                        }
                        .onEnded { _ in cameDown = nil }
                )
            }
        }
        .accessibilityElement()
        .accessibilityLabel(
            "Map of \(world.name). You are seat \(seat.rawValue), near \(world.nearestPlace(to: scene.start(of: seat))). "
                + "You know about one opponent, near \(world.nearestPlace(to: opponent)). They set up at \(world.nearestPlace(to: drawing.round.notes.spot.middle)). Use the lists below to choose a place and a time."
        )
        .accessibilityAddTraits(.isImage)
        .accessibilityIdentifier("map")
    }

    private func point(_ spot: CGPoint, on size: CGSize) -> Point {
        Point(x: spot.x / size.width * world.size.w, y: spot.y / size.height * world.size.h)
    }

    private var newLine: Stroke { Stroke(start: scene.start(of: seat), world: world, most: game.content.constants.maxPoints) }

    /// A new line forgets the old one, and a stored walk from the list.
    private func begin(at point: Point) {
        var line = newLine
        line.begin(at: point)
        stroke = line
        place = nil
        hold = false
    }

    /// One line that always says where things stand, so nothing jumps.
    @ViewBuilder private var status: some View {
        if let fault {
            Fault(why: fault.why, fix: fault.fix)
        } else if hold {
            Text(Sentences.staying).font(.strong)
        } else if path.count > 1 {
            Text("You leave at \(leaveAt) s and get there at \(draft.thereAt(running: game.content.constants.runSpeed).whole) s.").font(.strong).monospacedDigit()
        } else {
            Text("Drag from your dot, or choose a place.").font(.strong)
        }
    }

    /// What is wrong now. A wall or a late second is said before anyone tries to lock.
    private var fault: Refusal? {
        if !textSize.isAccessibilitySize, let refusal = game.refusal { return refusal }
        if stroke?.touchedWall == true { return .wall }
        return tooFar ? .tooFar : nil
    }

    // MARK: the lists

    private var choices: some View {
        VStack(alignment: .leading, spacing: 8) {
            Choice(name: "Go to", value: place ?? "Choose a place") {
                Picker("Go to", selection: Binding(get: { place }, set: choose)) {
                    ForEach(game.content.places[scene.id] ?? [], id: \.name) { Text($0.name).tag(Optional($0.name)) }
                }
            }
            Toggle(Sentences.stay, isOn: Binding(get: { hold }, set: stay)).toggleStyle(StayStyle())
            if !hold {
                Choice(name: "Leave", value: Self.when(leaveAt)) {
                    // Rows and not a Picker, because a Picker in a menu does not show the heading.
                    let seconds = Array(0...Int(game.room.endsAt))
                    let late = seconds.filter { game.room.isTooFar(path, leavingAt: Double($0)) }
                    ForEach(seconds.dropLast(late.count), id: \.self, content: leaveRow)
                    if !late.isEmpty { Section(Refusal.tooFar.why) { ForEach(late, id: \.self, content: leaveRow) } }
                }
            }
            Choice(name: "Ability", value: ability ?? "None") {
                Picker("Ability", selection: $ability) {
                    Text("None").tag(String?.none)
                    ForEach(Sentences.abilities, id: \.self) { Text($0).tag(Optional($0)) }
                }
            }
            if ability != nil, !hold {
                Choice(name: "Use it", value: Self.uses.first { $0.at == useAt }!.say) {
                    Picker("Use it", selection: $useAt) { ForEach(Self.uses, id: \.at) { Text($0.say).tag($0.at) } }
                }
            }
        }
    }

    private func leaveRow(_ second: Int) -> some View {
        Toggle(Self.when(second), isOn: Binding(get: { leaveAt == second }, set: { _ in leaveAt = second }))
    }

    /// Staying forgets the walk and its time.
    private func stay(_ on: Bool) {
        hold = on
        guard on else { return }
        stroke = nil
        place = nil
        leaveAt = 0
    }

    private func choose(_ name: String?) {
        guard let name, let walk = game.content.places[scene.id]?.first(where: { $0.name == name })?.routeFrom[seat] else { return }
        var line = newLine
        line.take(walk)
        stroke = line
        place = name
        hold = false
    }

    private static func when(_ second: Int) -> String { second == 0 ? "Right away" : second == 1 ? "After 1 second" : "After \(second) seconds" }
    private static let uses = [(say: "At the start", at: 0.0), (say: "Halfway", at: 0.5), (say: "Near the end", at: 0.8), (say: "At the end", at: 1.0)]
}

/// The same field as the lists, filled when it is on.
private struct StayStyle: ToggleStyle {
    func makeBody(configuration: Configuration) -> some View {
        Button { configuration.isOn.toggle() } label: {
            HStack(spacing: 8) {
                Image(systemName: configuration.isOn ? "checkmark.circle.fill" : "circle").accessibilityHidden(true)
                configuration.label
                Spacer(minLength: 0)
            }
            .font(.strong)
            .foregroundStyle(configuration.isOn ? .white : Look.ink)
            .padding(.horizontal, 12).padding(.vertical, 8)
            .frame(minHeight: 48)
            .background(configuration.isOn ? Look.ink : .white, in: .rect(cornerRadius: 12))
            .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Look.ink, lineWidth: 2))
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(.isToggle)
    }
}

/// A name and a list that opens from the whole field.
private struct Choice<List: View>: View {
    let name: String
    let value: String
    @ViewBuilder let list: List
    @Environment(\.dynamicTypeSize) private var textSize

    var body: some View {
        let layout = textSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4)) : AnyLayout(HStackLayout(spacing: 12))
        layout {
            Text(name).font(.strong).frame(minWidth: 64, alignment: .leading).accessibilityHidden(true)
            Menu { list.pickerStyle(.inline) } label: {
                HStack(spacing: 8) {
                    Text(value).font(.strong).multilineTextAlignment(.leading)
                    Spacer(minLength: 0)
                    Image(systemName: "chevron.down").font(.strong).accessibilityHidden(true)
                }
                .foregroundStyle(Look.ink)
                .padding(.horizontal, 12).padding(.vertical, 8)
                .frame(minHeight: 48)
                .background(.white, in: .rect(cornerRadius: 12))
                .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Look.ink, lineWidth: 2))
                .contentShape(.rect)
            }
            .accessibilityLabel(name)
            .accessibilityValue(value)
        }
    }
}

struct AllLocked: View {
    @Environment(Game.self) private var game

    var body: some View {
        Page(tone: Look.sun, five: true) {
            Title(text: "Five arrows locked", size: 48)
            Text("Same sentence, five seats. Now see them together.").font(.quote)
        } footer: {
            Button("Show all five") { game.act { room throws(Refusal) in try room.reveal() } }.buttonStyle(.main)
        }
    }
}
