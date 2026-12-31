import DuckKit
import NearbyKit
import SwiftUI

/// One seat draws one arrow. The place and time lists do the whole job without drawing.
struct Draw: View {
    let round: Round
    let seat: Seat
    let locked: [Seat]
    let endsAt: Double
    var soloID: DrawingID?
    var live: RoomLine?
    var nearby: PlayerRoom?
    var guessing = false
    var recording: Recording?
    var play: ((Draft?) -> Void)?
    @Environment(\.dismiss) private var dismiss
    @State private var localFault: Refusal?
    private var refusal: Refusal? { live == nil && nearby == nil && recording == nil ? game.refusal : localFault }
    private var busy: Bool { live?.player.held == true || live?.player.waiting == true }
    @Environment(Game.self) private var game
    @Environment(\.dynamicTypeSize) private var textSize
    @Environment(\.windowWidth) private var window
    @Environment(\.windowHeight) private var windowHeight
    @ScaledMetric(relativeTo: .largeTitle) private var faceRoom: CGFloat = 324
    @State private var stroke: Stroke?
    @State private var shortLine = false
    /// Where the finger came down. The system can end a drag without saying so, so the next one is told apart by this.
    @State private var cameDown: CGPoint?
    @State private var before: (stroke: Stroke?, place: String?, hold: Bool, endLevel: Int)?
    @GestureState private var touching = false
    @State private var began = Date()
    @State private var mapSize = CGSize.zero
    @ScaledMetric(relativeTo: .caption) private var textScale = 1.0
    @State private var place: String?
    @State private var roomPlaces: [Place]?
    @State private var hold = false
    @State private var addingReason = false
    @State private var leaveAt = 0
    @State private var ability: String?
    @State private var choice = ToolChoice()
    private struct Edit: Equatable {
        let draft: Draft
        let choice: ToolChoice
    }
    @State private var endLevel = 0

    private var content: Content {
        if let packed = live?.maps.packed { return packed }
        if nearby != nil { return game.map(for: scene) }
        return soloID == nil ? game.content : game.room.content
    }
    private var floor: LiveMap? { live?.maps.map(for: round) }
    private var world: World { floor?.world ?? content.world }
    private var scene: PublicScene { round.scene }
    private var path: [Point] { stroke?.path ?? [scene.start(of: seat)] }

    private var drawingID: DrawingID {
        soloID ?? DrawingID(round: round.id, seat: live?.player.seat ?? seat, invite: live?.invite, guessingAbout: guessing ? seat : nil)
    }
    private func tooFar(_ second: Int) -> Bool {
        content.constants.isTooFar(path, leavingAt: Double(second), roundEndsAt: endsAt)
    }
    private var useAt: Double {
        choice.position(path, spot: round.notes.spot, constants: floor?.constants ?? content.constants,
                        sameLevel: endLevel == round.notes.spotLevel)
    }

    private var draft: Draft {
        if hold { return scene.staying(seat, using: ability) }
        var draft = Draft(path: stroke?.path ?? [], leaveAt: Double(leaveAt), stamp: ability.map { Stamp(ability: $0, at: useAt) })
        if let stroke, stroke.times.count == draft.path.count { draft.strokeMs = stroke.times }
        draft.endLevel = endLevel
        return draft
    }

    var body: some View {
        ZStack {
            if addingReason {
                OneWord(round: round, beforeLock: ({ lock(nil) }, { addingReason = false }), submit: lock)
            } else {
                drawing
            }
        }
        .onAppear(perform: restore)
        .background {
            if live == nil && nearby == nil { SwitcherCover() }
        }
    }

    private func lock(_ reason: Reason?) {
        addingReason = false
        game.act { room throws(Refusal) in try room.lock(draft, seat: seat, round: round.id, reason: reason) }
    }

    private var drawing: some View {
        Page(tone: Look.sun, refused: localFault) {
            SideBySide(share: 0.6) {
                VStack(alignment: .leading, spacing: 8) {
                    if let recording {
                        Button { dismiss() } label: { Text("Back").frame(minWidth: 48) }.buttonStyle(.quiet)
                        Text(recording.label).font(.strong).accessibilityAddTraits(.isHeader)
                    } else { titleRow }
                    Text("\"\(live == nil && nearby == nil ? round.wording : readable(round.wording))\"").font(.quote)
                    if guessing {
                        Text("Where will seat \(seat.rawValue) go? Only you see this guess.")
                        Button("Skip") { live?.handle(.submit(.skipGuess(round.id))) }.buttonStyle(.quiet)
                    } else if let play {
                        Button("Skip drawing, show the five") { play(nil) }.buttonStyle(.quiet)
                    } else if live != nil || nearby != nil {
                        let note = readable(round.notes.text)
                        Text(note)
                        if !note.contains(round.notes.early.dates) { Text(round.notes.early.dates).font(.small) }
                    } else {
                        Text("All five are you. Nobody else has answered.")
                    }
                    // Keep the full line, even when large text wraps above the map.
                    let drag = guessing ? "Drag where they go" : "Drag where you go"
                    let show = PhoneHints.showDrag(points: path.count, holding: hold)
                    Text(drag).font(.strong).opacity(show ? 1 : 0).accessibilityHidden(!show)
                    map.accessibilityHint(drag, isEnabled: !show)
                    MapSource(madeUp: scene.madeUp)
                    When(twoColumns: false) { status }
                }
            } right: {
                When(twoColumns: true) { status }
                choices
                if soloID != nil {
                    Button("Lock with a reason") { addingReason = true }.buttonStyle(.quiet)
                        .disabled(touching || content.constants.fault(in: draft, roundEndsAt: endsAt) != nil)
                }
            }
            .disabled(busy)
        } footer: {
            // With very large text the map is far above the button. The reason stands with the button, so nothing comes between them.
            if textSize.isAccessibilitySize, let refusal { Fault(why: refusal.why, fix: refusal.fix) }
            Button(guessing ? "Keep my guess" : "Lock my arrow") {
                if let recording, let play {
                    do throws(Refusal) {
                        try recording.check(draft)
                        play(draft)
                    } catch {
                        localFault = error
                        AccessibilityNotification.Announcement("\(error.why) \(error.fix)").post()
                    }
                } else if let nearby {
                    guard nearby.state.round?.round.id == round.id else { return }
                    localFault = content.constants.fault(in: draft, roundEndsAt: endsAt)
                    if localFault == nil { nearby.askReason(draft, choice: choice) }
                } else if let live {
                    localFault = content.constants.fault(in: draft, roundEndsAt: endsAt)
                    if localFault == nil {
                        live.handle(.submit(guessing ? .guess(round.id, seat, draft) : .lock(round.id, draft)))
                    }
                } else {
                    lock(nil)
                }
            }
            .buttonStyle(.main)
            .disabled(busy)
        }
        .task(id: drawingID) {
            roomPlaces = nil
            var named: [Place]
            if let floor { named = await floor.walks() }
            else { named = storedPlaces ?? [] }
            guard !Task.isCancelled else { return }
            roomPlaces = named
            if let extra = await world.markedSpot(in: scene, seat: seat, spot: round.notes.spot,
                                                  level: round.notes.spotLevel, places: named) {
                named.append(extra)
            }
            guard !Task.isCancelled else { return }
            roomPlaces = named
            if let stroke, place == nil {
                place = named.first { ($0.level ?? 0) == endLevel && $0.routeFrom[seat] == stroke.path }?.name
            }
        }
        .onChange(of: cameDown) { _, point in
            if point == nil { saveNearby(draft) }
        }
        .onChange(of: Edit(draft: draft, choice: choice)) { _, edit in
            let next = edit.draft
            clearFault()
            if nearby != nil {
                if cameDown == nil { saveNearby(next) }
                return
            }
            guard recording == nil else { return }
            var drawing = next
            if drawing.path.isEmpty { drawing.path = [scene.start(of: seat)] }
            if let live {
                live.maps.save(drawing, for: drawingID, player: live.player, saved: game.saved, choice: choice)
            } else if drawingID == game.room.drawingID {
                game.saved.save(drawing, for: drawingID, choice: choice)
            }
        }
        .onChange(of: ability) { stroke?.clearWall() }
        .onChange(of: choice) { stroke?.clearWall() }
        .onChange(of: shortLine) { _, show in
            if show { AccessibilityNotification.Announcement("\(Refusal.wall.why) \(Refusal.wall.fix)").post() }
        }
        .onChange(of: stroke?.atLimit) { _, full in
            if full == true { AccessibilityNotification.Announcement(Sentences.pointLimit).post() }
        }
    }

    private func saveNearby(_ draft: Draft) {
        guard let nearby, nearby.state.round?.round.id == round.id, nearby.state.page == .draw else { return }
        var next = draft
        if next.path.isEmpty { next.path = [scene.start(of: seat)] }
        if next != nearby.state.drawing || choice != nearby.toolChoice { nearby.draw(next, choice: choice) }
    }

    private func restore() {
        guard recording == nil, live == nil || live?.maps.packed != nil else { return }
        let drawing: Draft
        if let nearby {
            guard let saved = nearby.state.drawing else { return }
            drawing = saved
            choice = nearby.toolChoice ?? saved.legacyChoice
        } else {
            guard let saved = game.saved.editing(drawingID, scene: scene, endsAt: endsAt, content: content) else { return }
            drawing = saved.draft
            choice = saved.choice
        }
        hold = drawing.hold
        leaveAt = Int(drawing.leaveAt)
        ability = drawing.stamp?.ability
        endLevel = drawing.endLevel
        if !hold && drawing.path.count > 1 {
            var line = newLine
            line.take(drawing.path, times: drawing.strokeMs)
            stroke = line
            place = places?.first { ($0.level ?? 0) == endLevel && $0.routeFrom[seat] == drawing.path }?.name
        }
    }

    /// After the first lock she may stop early. The empty seats then say that nobody answered.
    private var titleRow: some View {
        let layout = textSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4)) : AnyLayout(HStackLayout())
        return layout {
            // The face stays only when the title and the button still fit on one line with it.
            let face = !textSize.isAccessibilitySize && window - 32 >= faceRoom
            if face { Head(seat: seat) }
            Title(text: "Seat \(seat.rawValue) of 5", size: face ? 32 : 40)
            if !locked.isEmpty {
                if !textSize.isAccessibilitySize { Spacer(minLength: 8) }
                Button("Show it now") { game.act { room throws(Refusal) in try room.reveal() } }.buttonStyle(.quiet)
                    .accessibilityLabel("Show it now, with \(locked.count) of 5")
            }
        }
    }

    // MARK: the map

    private var map: some View {
        let picture = MapPicture(
            world: world, scene: scene, spot: round.notes.spot, spotWord: "They set up here", me: seat,
            arrows: [MapArrow(seat: seat, path: path, stamp: draft.stamp, mine: true, hold: hold)], names: true
        )
        let drawing = MapDrawing(map: picture, size: mapSize, textScale: min(textScale, 1.5))
        let boxes = zip(scene.players, drawing.labels)
        let moved = boxes.compactMap { drawing.moved($0, $1) ? $0.seat.map { String($0.rawValue) } : nil }
        let ownLabel = boxes.first { $0.0.seat == seat }.map { $0.1 } ?? .zero
        return picture
        .onGeometryChange(for: CGSize.self) { $0.size } action: { mapSize = $0 }
        .overlay {
            // A swipe away from the dot or its label scrolls the page.
            GeometryReader { box in
                let dot = CGPoint(x: path[0].x / world.size.w * box.size.width, y: path[0].y / world.size.h * box.size.height)
                let near = Path(ellipseIn: CGRect(x: dot.x - 56, y: dot.y - 56, width: 112, height: 112)).union(Path(ownLabel)).intersection(Path(CGRect(origin: .zero, size: box.size)))
                Color.clear.contentShape(.rect)
                    .gesture(SpatialTapGesture().onEnded { tap in begin(at: point(tap.location, on: box.size), tap: true) })
                Color.clear.contentShape(near).gesture(
                    DragGesture(minimumDistance: 0)
                        .updating($touching) { _, touching, _ in touching = true }
                        .onChanged { touch in
                            // The system also hands us a finger that lands a little beside the map.
                            guard CGRect(origin: .zero, size: box.size).contains(touch.startLocation) else { return }
                            let spot = point(touch.location, on: box.size)
                            if cameDown == touch.startLocation {
                                let ms = (touch.time.timeIntervalSince(began) * 1000).rounded()
                                stroke?.move(to: spot, metresPerPixel: world.size.w / box.size.width, ms: ms)
                            } else {
                                began = touch.time
                                before = (stroke, place, hold, endLevel)
                                begin(at: ownLabel.contains(touch.startLocation) ? path[0] : spot)
                            }
                            cameDown = touch.startLocation
                        }
                        .onEnded { touch in
                            guard cameDown == touch.startLocation else { return }
                            if touch.location != touch.startLocation || path.count > 1 {
                                stroke?.clearWall()
                                shortLine = stroke?.stoppedShort(at: point(touch.location, on: box.size)) == true
                            }
                            cameDown = nil
                            before = nil
                        }
                )
                // The page took the finger to scroll. Then nothing was drawn, and the last choice comes back.
                .onChange(of: touching) {
                    guard !touching, let last = before else { return }
                    (stroke, place, hold, endLevel) = last
                    before = nil
                    cameDown = nil
                }
            }
        }
        .accessibilityElement()
        .accessibilityLabel(round.mapLabel(world: world, seat: seat))
        .accessibilityValue(moved.isEmpty ? "" : "Lines point to seats \(moved.formatted(.list(type: .and))).")
        .accessibilityAddTraits(.isImage)
        .accessibilityIdentifier("map")
    }

    private func point(_ spot: CGPoint, on size: CGSize) -> Point {
        Point(x: spot.x / size.width * world.size.w, y: spot.y / size.height * world.size.h)
    }

    private var newLine: Stroke { Stroke(start: scene.start(of: seat), world: world, most: content.constants.maxPoints) }

    private func clearFault() {
        if live == nil && nearby == nil && recording == nil { game.forgetRefusal() }
        localFault = nil
    }

    private func begin(at point: Point, tap: Bool = false) {
        shortLine = false
        var line = tap ? stroke ?? newLine : newLine
        line.begin(at: point)
        stroke = line
        if tap && line.touchedWall {
            clearFault()
            return
        }
        place = nil
        hold = false
        // Not the level of a saved arrow. A new line starts on the level of the player, like on the website.
        endLevel = scene.players.first { $0.seat == seat }?.level ?? 0
    }

    /// One line that always says where things stand. A tall phone keeps room for the longest one, so nothing jumps.
    /// On a small phone that empty room would push the choices under the button, so there they move down when a line needs more.
    private var status: some View {
        ZStack(alignment: .leading) {
            if windowHeight >= 700 { Fault(why: Refusal.wall.why, fix: Refusal.wall.fix).hidden().accessibilityHidden(true) }
            statusText
        }
    }

    @ViewBuilder private var statusText: some View {
        if stroke?.atLimit == true {
            Text(Sentences.pointLimit).font(.strong)
        } else if let fault {
            Fault(why: fault.why, fix: fault.fix)
        } else if hold {
            Text(Sentences.staying).font(.strong)
        } else {
            Text("You leave at \(leaveAt) s and get there at \(draft.thereAt(running: content.constants.runSpeed).whole) s.")
                .font(.strong).monospacedDigit()
                .opacity(path.count > 1 ? 1 : 0).accessibilityHidden(path.count <= 1)
        }
    }

    /// What is wrong now. A wall or a late second is said before anyone tries to lock.
    private var fault: Refusal? {
        if !textSize.isAccessibilitySize, let refusal { return refusal }
        if shortLine || (cameDown == nil && stroke?.touchedWall == true) { return .wall }
        return tooFar(leaveAt) ? .tooFar : nil
    }

    // MARK: the lists

    private var choices: some View {
        VStack(alignment: .leading, spacing: 8) {
            let routes = places?.filter { $0.routeFrom[seat] != nil } ?? []
            let prompt = places == nil ? "Finding walks" : routes.isEmpty ? "No walk found" : "Choose a place"
            Choice(name: "Go to", value: place ?? prompt, hint: "Or choose a place.") {
                Picker("Go to", selection: Binding(get: { place }, set: choose)) {
                    ForEach(routes, id: \.name) { Text($0.name).tag(Optional($0.name)) }
                }
            }
            .disabled(routes.isEmpty)
            Toggle(Sentences.stay, isOn: Binding(get: { hold }, set: stay)).toggleStyle(CheckStyle())
                .padding(.bottom, 12)
            if !hold {
                Choice(name: "Leave", value: Self.when(leaveAt)) {
                    // Rows and not a Picker, because a Picker in a menu does not show the heading.
                    let seconds = Array(0...Int(endsAt))
                    let late = seconds.filter(tooFar)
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
                Choice(name: "Use it", value: toolPosition(useAt)) {
                    ForEach(ToolChoice.steps, id: \.self) { at in
                        Button(toolPosition(at)) { choice.at = at }
                    }
                }
            }
        }
    }

    private func leaveRow(_ second: Int) -> some View {
        Toggle(Self.when(second), isOn: Binding(get: { leaveAt == second }, set: { _ in
            stroke?.clearWall()
            leaveAt = second
        }))
    }

    /// Staying forgets the walk and its time.
    private func stay(_ on: Bool) {
        shortLine = false
        hold = on
        stroke = nil
        guard on else { return }
        place = nil
        leaveAt = 0
    }

    private var places: [Place]? { roomPlaces ?? storedPlaces }

    private var storedPlaces: [Place]? {
        if live != nil { return floor?.stored }
        return recording?.places ?? content.places[scene.id]
    }

    private func choose(_ name: String?) {
        guard let name, let destination = places?.first(where: { $0.name == name }),
              let walk = destination.routeFrom[seat] else { return }
        endLevel = destination.level ?? 0
        shortLine = false
        var line = newLine
        line.take(walk)
        stroke = line
        place = name
        hold = false
    }

    private static func when(_ second: Int) -> String { second == 0 ? "Right away" : second == 1 ? "After 1 second" : "After \(second) seconds" }
}

/// A name and a list that opens from the whole field.
struct Choice<List: View>: View {
    let name: String
    let value: String
    var hint: String? = nil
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
            .accessibilityHint(hint ?? "", isEnabled: hint != nil)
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
