import DuckKit
import SwiftUI

struct Reveal: View {
    let now: Shown
    let before: Shown?
    @Environment(Game.self) private var game
    @Environment(\.dynamicTypeSize) private var textSize
    @State private var position: Double?

    var body: some View {
        Page(tone: Look.paleSky) {
            RevealBoard(now: now.reveal, clock: TableModel(content: game.room.content, shown: now), position: $position) {
                CoachRead(answered: now.arrows.map(\.seat), corrected: now.coachReading != nil) { reading in
                    game.act { room throws(Refusal) in try room.readRound(now.id, reading) }
                    if case .revealed(let shown, _) = game.room.view {
                        AccessibilityNotification.Announcement(shown.reveal.title).post()
                    }
                }.id(now.id)
                let side = textSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading)) : AnyLayout(HStackLayout(spacing: 24))
                side {
                    Button(TableWords.open) { game.open(.table) }
                    if before == nil {
                        Button(now.lastAction) { game.open(.lastLine) }
                    } else if game.room.canChangeWords {
                        Button(Sentences.again) { game.act { room throws(Refusal) in try room.next() } }
                    } else {
                        Button("Put both side by side") { game.open(.compare) }
                    }
                }
                .buttonStyle(.quiet)
            }
        } footer: {
            if !game.room.canChangeWords {
                Button(now.lastAction) { game.open(.lastLine) }.buttonStyle(.main)
            } else if before == nil {
                Button("Change the words") { game.act { room throws(Refusal) in try room.next() } }.buttonStyle(.main)
            } else {
                Button("Put both side by side") { game.open(.compare) }.buttonStyle(.main)
            }
        }
    }
}

struct CoachRead: View {
    private enum Choice: String, CaseIterable {
        case one = "One seat", many = "Two or more seats", nobody = "Nobody", unsure = "I cannot tell"
    }

    let answered: [Seat]
    let corrected: Bool
    var busy = false
    let save: (CoachReading?) -> Void
    private enum Target { case button, question }
    @AccessibilityFocusState private var spokenFocus: Target?
    @FocusState private var focus: Target?
    @State private var open = false
    @State private var choice: Choice?
    @State private var seats: Set<Seat> = []

    private var ready: Bool {
        switch choice {
        case .one: seats.count == 1
        case .many: seats.count >= 2
        case .nobody, .unsure: true
        case nil: false
        }
    }

    private func close() {
        open = false
        choice = nil
        seats.removeAll()
    }

    var body: some View {
        if !answered.isEmpty {
            Button(corrected ? "Use our reading" : "I read it differently") {
                if corrected { save(nil) }
                else if open { close() }
                else { open = true }
            }
            .buttonStyle(.quiet).disabled(busy)
            .accessibilityValue(corrected ? "" : open ? "Expanded" : "Collapsed")
            .accessibilityFocused($spokenFocus, equals: .button)
            .focused($focus, equals: .button)
            .onChange(of: corrected) { if corrected { close() } }
            .onChange(of: open) {
                spokenFocus = open ? .question : .button
                focus = open ? .question : .button
            }
            if open && !corrected {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Who clears the spot?").font(.strong).accessibilityAddTraits(.isHeader)
                        .accessibilityFocused($spokenFocus, equals: .question)
                        .focusable().focused($focus, equals: .question)
                    ForEach(Choice.allCases, id: \.self) { item in
                        let enabled = item != .many || answered.count >= 2
                        Toggle(item.rawValue, isOn: Binding(get: { choice == item }, set: { _ in
                            if choice != item { choice = item; seats.removeAll() }
                        }))
                        .disabled(!enabled).opacity(enabled ? 1 : 0.5)
                    }
                    if choice == .one || choice == .many {
                        Text(choice == .one ? Sentences.whichSeat : "Which seats?").font(.strong).accessibilityAddTraits(.isHeader)
                        ForEach(answered, id: \.self) { seat in
                            Toggle("Seat \(seat.rawValue)", isOn: Binding(get: { seats.contains(seat) }, set: { on in
                                if choice == .one { seats = [seat] }
                                else if on { seats.insert(seat) }
                                else { seats.remove(seat) }
                            }))
                        }
                    }
                    Button("Use my reading") { save(choice == .unsure ? .unsure : .seats(seats.sorted())) }
                        .buttonStyle(.main).disabled(!ready)
                    Button("Cancel", action: close).buttonStyle(.quiet).keyboardShortcut(.cancelAction)
                }
                .toggleStyle(CheckStyle())
                .card()
                .disabled(busy)
                .accessibilityAction(.escape, close)
            }
        }
    }
}

struct ResultHeading: View {
    let facts: RevealFacts
    var detail: String?

    var body: some View {
        if facts.coachReading != nil { Text(Sentences.coachCredit).font(.small) }
        Title(text: facts.title)
        if facts.coachReading == nil && facts.callLine != nil { Text(facts.headline(alone: false)).font(.quote) }
        if let line = facts.countLine ?? detail { Text(line) }
    }
}

struct RevealBoard<Actions: View>: View {
    let now: RevealFacts
    var me: Seat?
    var onlineCoach = false
    private var alone: Bool { me == nil && !onlineCoach }
    var guess: LiveSeat.Guess?
    let clock: TableModel
    let position: Binding<Double?>
    @ViewBuilder let actions: Actions

    var body: some View {
        ResultHeading(facts: now)
        SideBySide(share: 0.62) {
            VStack(alignment: .leading, spacing: 12) {
                if !now.arrows.isEmpty {
                    Replay(shown: now, me: me, clock: clock, position: position, guess: guess)
                    if let guess {
                        Text("The dashed line is your guess for seat \(guess.about.rawValue). It does not count toward the result.").font(.small)
                            .accessibilityLabel(guess.spoken(in: clock.world))
                    }
                } else {
                    ShownMap(shown: now, me: me)
                }
                Text("\"\(me == nil ? now.round.wording : readable(now.round.wording))\"").font(.strong)
            }
            .card()
            .lookedOverByAll()
        } right: {
            VStack(alignment: .leading, spacing: 8) {
                if alone && now.missing.isEmpty { Tag(TableWords.all) }
                else { Text(now.groupLine(alone: alone)).font(.small) }
                if !now.arrows.isEmpty {
                    let headline = now.headline(alone: alone)
                    if (now.callLine == nil || now.coachReading != nil) && !headline.isEmpty { Text(headline).font(.quote) }
                    PlanTable(now: now, me: me)
                    if now.closeCall == nil && now.countLine == nil && now.spotLine != headline { Text(now.spotLine).font(.strong) }
                    if now.showVerdict && now.goalLine != headline { Text(now.goalLine) }
                    if let original = now.ourLine { Text(original).font(.small) }
                }
                if let line = now.missingLine { Text(line) }
                PlayersSaid(facts: now)
            }.card()
            actions
        }
    }
}

struct PlayersSaid: View {
    let facts: RevealFacts

    var body: some View {
        if !facts.reasons.isEmpty { Text(Sentences.playersSaid).font(.strong) }
        if let line = facts.feelLine { Text(line) }
        ForEach(facts.reasons, id: \.seat) { choice in
            let why = choice.reason.basis == .took ? "I took it this way" : "I chose this"
            Text("Seat \(choice.seat.rawValue), \"\(readable(choice.reason.word))\". \(why).")
        }
    }
}

struct ShownMap: View {
    let shown: RevealFacts
    var me: Seat?
    var drawn = 1.0
    var playback: TableModel.Playback?
    var spotWord: String?
    var guess: LiveSeat.Guess?
    @Environment(RoomLine.self) private var live: RoomLine?
    @Environment(Game.self) private var game

    var body: some View {
        MapPicture(
            world: live?.maps.map(for: shown.round)?.world ?? game.map(for: shown.round.scene).world,
            scene: shown.round.scene, spot: shown.round.notes.spot, spotWord: spotWord ?? playback?.status.rawValue ?? shown.spotWord,
            me: me, arrows: shown.arrows.map {
                MapArrow(seat: $0.seat, path: $0.path, stamp: $0.stamp, second: $0.hold ? nil : $0.headAt,
                         mine: $0.seat == me, hold: $0.hold)
            }, missing: shown.missing, drawn: drawn, revealed: true, playback: playback, guess: guess
        )
        .accessibilityElement()
        .accessibilityLabel(readable(shown.spoken))
        .accessibilityAddTraits(.isImage)
        MapSource(madeUp: shown.round.scene.madeUp)
    }
}

private struct PlanTable: View {
    let now: RevealFacts
    let me: Seat?
    @Environment(\.dynamicTypeSize) private var textSize
    @State private var explain = false

    var body: some View {
        if !now.stayedPut {
            Button("What counts as one plan?") { explain.toggle() }
                .buttonStyle(.quiet)
                .accessibilityValue(explain ? "Expanded" : "Collapsed")
            if explain { Text(Sentences.rule).font(.small) }
        }
        let stacked = textSize >= .xxLarge
        if !stacked {
            HStack {
                Text("Who").frame(maxWidth: .infinity, alignment: .leading)
                Text("Goes to").frame(maxWidth: .infinity, alignment: .leading)
                Text(Sentences.header).frame(maxWidth: .infinity, alignment: .trailing)
            }.font(.small)
        }
        ForEach(now.plans, id: \.seats) { plan in
            let single = me == nil && plan.seats.count == 1 ? now.arrows.first { $0.seat == plan.seats.first } : nil
            let seats = plan.seats.map { "\($0.rawValue)" + ($0 == me ? " (you)" : "") }.joined(separator: ", ")
            let layout = stacked ? AnyLayout(VStackLayout(alignment: .leading, spacing: 2)) : AnyLayout(HStackLayout(alignment: .firstTextBaseline))
            layout {
                Text((plan.seats.count == 1 ? "Seat " : "Seats ") + seats).font(.strong)
                    .frame(maxWidth: .infinity, alignment: .leading)
                VStack(alignment: .leading, spacing: 2) {
                    Text(plan.place)
                    if !plan.detail.isEmpty { Text(plan.detail).font(.small) }
                }.frame(maxWidth: .infinity, alignment: .leading)
                if !stacked || !plan.time.isEmpty {
                    Text((stacked ? Sentences.header + " " : "") + plan.time).font(.strong).monospacedDigit()
                        .frame(maxWidth: .infinity, alignment: stacked ? .leading : .trailing)
                }
            }
            .accessibilityElement(children: .combine)
            .accessibilityLabel(readable(single?.spoken ?? ""), isEnabled: single != nil)
            .accessibilityValue(plan.detail, isEnabled: single != nil)
        }
    }
}

struct Replay: View {
    let shown: RevealFacts
    let me: Seat?
    let clock: TableModel
    /// Kept by the page around it, so a look at the table does not lose the place.
    @Binding var position: Double?
    var rows: [String] = []
    var guess: LiveSeat.Guess?
    @Environment(\.dynamicTypeSize) private var textSize
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(CoachBoard.self) private var board: CoachBoard?
    @Environment(\.scenePhase) private var phase
    @Environment(\.covered) private var covered
    @State private var drawn = 0.0
    @State private var playing = false
    @State private var pulse = 0

    private var still: Bool {
        #if DEBUG
        if ProcessInfo.processInfo.environment["DUCK_TEST_STILL"] == "1" { return true }
        #endif
        return reduceMotion
    }

    private var second: Double { position ?? clock.end }
    private var frame: TableModel.Playback { clock.playback(at: second) }

    var body: some View {
        ShownMap(shown: shown, me: me, drawn: position == nil ? drawn : 1, playback: position == nil ? nil : frame, guess: guess)
            .accessibilityLabel(rows.joined(separator: " "), isEnabled: !rows.isEmpty)
            .modifier(PencilMarks())
            .onChange(of: position, initial: true) { board?.playback = position == nil ? nil : frame }
            .onChange(of: clock.coachWord) { board?.playback = position == nil ? nil : frame }
            .sensoryFeedback(.impact(weight: .light), trigger: drawn) { _, _ in me == nil && rows.isEmpty }
            .onAppear {
                if still || !rows.isEmpty { drawn = 1 }
                else { withAnimation(.easeOut(duration: 0.6).delay(0.25)) { drawn = 1 } }
            }
        // One row or one column of the same three things, so the button stays the same button when the text grows.
        (textSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading)) : AnyLayout(HStackLayout())) { controls }
        Slider(value: Binding(get: { second }, set: seek), in: 0...clock.end)
            .frame(minHeight: 48)
            .accessibilityLabel("Replay time")
            .accessibilityValue(TableWords.spoken(clock, at: second, following: nil, status: frame.status))
            .accessibilityAdjustableAction { seek(second + ($0 == .increment ? 1 : -1)) }
            .onChange(of: phase) { if phase != .active { playing = false } }
            .onChange(of: covered) { if covered { playing = false } }
            .onChange(of: reduceMotion) { if reduceMotion { playing = false } }
            .onDisappear { playing = false }
            // A running task holds the old clock. Resume at the same second with the new tick rules.
            .task(id: playing ? [clock.coachWord ?? ""] + rows : nil) { if playing { await run() } }
            .sensoryFeedback(.impact(flexibility: .soft, intensity: 0.35), trigger: pulse)
    }

    @ViewBuilder private var controls: some View {
        Button(playing ? "Pause" : "Play it back") {
            if second >= clock.end { position = 0 }
            playing.toggle()
        }.buttonStyle(.quiet)
        Text(TableWords.seconds(second)).monospacedDigit()
        if position != nil {
            Text(frame.status.rawValue).font(.strong)
                .foregroundStyle(frame.status == .open ? Look.deepCoral : Look.ink)
        }
    }

    private func seek(_ value: Double) {
        playing = false
        position = max(0, min(value, clock.end))
    }

    private func run() async {
        let start = ContinuousClock.now
        let from = second
        var nextTick = from
        while playing && !Task.isCancelled && phase == .active {
            let elapsed = start.duration(to: .now).components
            position = min(clock.end, from + Double(elapsed.seconds) + Double(elapsed.attoseconds) / 1e18)
            if second >= clock.end {
                playing = false
                return
            }
            if second >= nextTick && frame.tick(playing: playing, reducedMotion: still) {
                pulse += 1
                nextTick = second + 0.5
            }
            do { try await Task.sleep(for: .milliseconds(33)) } catch { return }
        }
    }
}
