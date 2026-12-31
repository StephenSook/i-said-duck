import DuckKit
import NearbyKit
import SwiftUI

extension EnvironmentValues {
    @Entry var nearbyBar: NearbyBar?
}

struct NearbyBar: View {
    var player: PlayerRoom?
    var desk: CoachDesk?
    @State private var confirming = false
    @State private var showingDigits = false
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
    @Environment(\.scenePhase) private var phase
    private var radio: RadioState { player?.state.radio ?? desk?.state.radio ?? .closed }

    var notice: some View {
        Text(player == nil ? "Room with no internet" : nearbyNotice).font(.strong)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            if phase == .background || radio == .paused {
                Text("Phone locked or app paused. Open the app to keep playing.")
            } else if let message = radio.message {
                Text(player != nil && radio == .searching ? "Looking for the coach." : message)
            }
            if radio == .denied {
                Button("Open Settings") {
                    if let url = URL(string: UIApplication.openSettingsURLString) { openURL(url) }
                }.buttonStyle(.quiet)
            }
            if let fault = player?.state.fault ?? desk?.state.fault {
                Text(readable(fault)).font(.strong)
            }
            if let player {
                ForEach(player.state.warnings, id: \.self) { Text(readable($0.text)).font(.strong) }
                if player.state.goals == .changed { Text("The coach's answers changed.") }
                if player.state.own == .notPassedOn { Text("Your arrow was left out.") }
                if player.state.own == .changed { Text("This is not the arrow you locked.") }
                Button("Back") { player.back(); dismiss() }.buttonStyle(.quiet)
                if let seat = player.state.seat {
                    Button("Leave room") { confirming = true }.buttonStyle(.quiet)
                        .confirmLeave(player, seat: seat, showing: $confirming, dismiss: dismiss)
                }
            } else if let desk, desk.state.page != .mismatch {
                if let notice = desk.state.codeNotice { Text(notice).font(.strong) }
                if let digits = desk.state.checkedDigits {
                    Button("Show the six digits") { showingDigits = true }.buttonStyle(.quiet)
                        .sheet(isPresented: $showingDigits) {
                            Page(tone: Look.paleSky, maxWidth: 760) {
                                DigitCard(digits: digits)
                                Text(desk.state.phoneCount).font(.quote)
                            } footer: {
                                Button("Back") { showingDigits = false }.buttonStyle(.main)
                            }
                            .environment(\.nearbyBar, nil)
                        }
                }
                if desk.state.page != .finished {
                    Button("End room") { confirming = true }.buttonStyle(.quiet)
                        .alert("Leave and end the room for everyone?", isPresented: $confirming) {
                            Button("End the room", role: .destructive) { desk.end(); dismiss() }
                            Button("Stay", role: .cancel) {}
                        }
                }
            }
        }
        .preference(key: RoomCovered.self, value: showingDigits)
        .onChange(of: radio) { _, next in
            if let message = next.message { AccessibilityNotification.Announcement(message).post() }
        }
    }
}

private extension View {
    func confirmLeave(_ player: PlayerRoom, seat: Seat, showing: Binding<Bool>, dismiss: DismissAction) -> some View {
        alert("Leave the room you saved as seat \(seat.rawValue)?", isPresented: showing) {
            Button("Leave that room", role: .destructive) {
                player.leave()
                if player.state.fault == nil { dismiss() }
            }
            Button("Keep it", role: .cancel) {}
        }
    }
}

struct SavedNearbyRooms: View {
    @Environment(Game.self) private var game
    @State private var leaving: String?
    @State private var ids: [String] = []
    @State private var fault: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            ForEach(ids, id: \.self) { id in
                VStack(alignment: .leading, spacing: 4) {
                    Text("Room with no internet").font(.strong)
                    if let seat = PlayerRoom.savedSeat(id) {
                        Text("Seat \(seat.rawValue)").font(.quote)
                        Button("Go back to your room") {
                            let player = PlayerRoom()
                            player.comeBack(id)
                            if player.savedID != nil { game.nearby = player }
                            else { fault = player.state.fault }
                        }.buttonStyle(.main)
                    } else {
                        Text(RoomFault.damaged.rawValue)
                    }
                    Button("Leave it") { leaving = id }.buttonStyle(.quiet)
                }.card()
            }
            if let fault { Text(fault).font(.strong) }
        }.onAppear(perform: reload)
        .alert(leaving.flatMap { PlayerRoom.savedSeat($0) }.map { "Leave the room you saved as seat \($0.rawValue)?" }
               ?? "Leave the damaged room saved on this phone?",
               isPresented: Binding(get: { leaving != nil }, set: { if !$0 { leaving = nil } }), presenting: leaving) { id in
            Button("Leave that room", role: .destructive) {
                let player = PlayerRoom()
                player.comeBack(id, active: false)
                player.leave()
                fault = player.state.fault
                reload()
            }
            Button("Keep it", role: .cancel) {}
        }
    }

    private func reload() {
        do { ids = try PlayerRoom.savedRooms() }
        catch { fault = "Unlock this phone to see saved rooms." }
    }
}

private struct DigitCard: View {
    let digits: String

    var body: some View {
        Text(verbatim: digits)
            .font(.system(size: 154, weight: .black, design: .rounded)).monospacedDigit()
            .lineLimit(1).minimumScaleFactor(0.2).frame(maxWidth: .infinity)
            .accessibilityLabel(digits.map(String.init).joined(separator: " "))
            .card()
    }
}

struct RoomDigits: View {
    let digits: String
    var coach = false
    let match, mismatch: () -> Void

    var body: some View {
        Page(tone: coach ? Look.paleSky : Look.sun, maxWidth: 760) {
            DigitCard(digits: digits)
            if coach { Text("Read these out loud. Each player checks them.").font(.quote) }
            Button("They do not match", action: mismatch).buttonStyle(.quiet)
        } footer: {
            Button(coach ? "They all match" : "They match", action: match).buttonStyle(.main)
        }
    }
}

struct NearbyPlayer: View {
    let player: PlayerRoom
    @Environment(Game.self) private var game
    @Environment(\.dismiss) private var dismiss
    @State private var leaving = false
    @State private var asking = false
    @State private var visibleRound: String?
    private var state: PlayerState { player.state }

    var body: some View {
        page
            .modifier(RoomExtras(player: state.notice(visibleRound: visibleRound), nearby: player))
            .background {
                if state.card == nil && (state.page != .reveal || visibleRound != state.round?.round.id) { SwitcherCover() }
            }
            .environment(\.nearbyBar, NearbyBar(player: player))
            .preference(key: RoomActivity.self, value: state.wake)
            .onChange(of: state.card) { AccessibilityNotification.ScreenChanged().post() }
            .onChange(of: state.page) { AccessibilityNotification.ScreenChanged().post() }
    }

    @ViewBuilder private var page: some View {
        if let seat = state.seat {
            if let current = state.round, state.card != nil {
                round(current, seat: seat)
            } else if state.page == .reopen, let id = player.savedID {
                Page(tone: Look.sun) {
                    Title(text: "Seat \(seat.rawValue)")
                } footer: {
                    Button("Open the room again") { player.comeBack(id) }.buttonStyle(.main)
                }
            } else if state.page == .digits, let digits = state.digits {
                RoomDigits(digits: digits, match: player.sameDigits) { leaving = true }
                    .confirmLeave(player, seat: seat, showing: $leaving, dismiss: dismiss)
            } else if let current = state.round, state.confirmed {
                round(current, seat: seat).id(current.round.id)
            } else {
                Page(tone: Look.sun, waitingForRoom: state.confirmed && !state.canLookAgain) {
                    Head(seat: seat)
                    Title(text: "You are seat \(seat.rawValue)")
                    Text(state.confirmed ? "Waiting for the coach's words." : "Waiting for the coach.").font(.quote)
                    if state.canLookAgain {
                        Text("Is your seat counted on the coach's screen? If not, look again.")
                        Button("Look again", action: player.lookAgain).buttonStyle(.main)
                    }
                } footer: { EmptyView() }
            }
        }
    }

    @ViewBuilder private func round(_ current: LiveRound, seat: Seat) -> some View {
        switch state.card == nil ? state.page : .reveal {
        case .draw:
            Draw(round: current.round, seat: seat, locked: [], endsAt: current.roundEndsAt, nearby: player)
        case .reason:
            let confirm: (Reason?) -> Void = { reason in
                if player.state.round?.round.id == current.round.id { player.confirm(reason) }
            }
            OneWord(round: current.round, allowsFeel: Reason.nearbySupportsFeel,
                    beforeLock: ({ confirm(nil) }, player.backToArrow), submit: confirm)
        case .ask:
            Page(tone: Look.sun, maxWidth: 640) {
                Title(text: "Fewer than three phones signed.")
                if let missing = state.missing, !missing.isEmpty {
                    Text("Still missing: " + missing.map { "Seat \($0)" }.joined(separator: ", ")).font(.quote)
                }
            } footer: {
                Button(state.locked ? "Open my arrow" : state.openLabel) {
                    guard player.state.page == .ask, player.state.round?.round.id == current.round.id else { return }
                    if player.state.missing?.isEmpty == true { player.openAnyway() }
                    else { asking = true }
                }.buttonStyle(.main)
                    .alert(state.openQuestion, isPresented: $asking) {
                        Button("Wait", role: .cancel) {}
                        Button(state.openLabel) {
                            if player.state.missing != nil, player.state.round?.round.id == current.round.id {
                                player.openAnyway()
                            }
                        }
                    }
            }
        case .reveal:
            let map = game.map(for: current.round.scene)
            if let card = state.card {
                let mine = card.line(for: seat, locked: state.locked)
                if let record = map.scenes.first(where: { $0.scene.id == current.round.scene.id }),
                   let habit = map.habits.first(where: { $0.id == record.habitId }) {
                    let done = game.nearbyExample(for: current.round.scene)?.cardGoal(state)
                    CardPage(nearby: CardSheet(nearby: card.text, habit: habit, shown: nil, doneMeans: done), mine: mine)
                } else {
                    Page(tone: Look.night) {
                        VStack(alignment: .leading) {
                            Text(mine).font(.quote)
                            Text(card.text)
                            Text(Sentences.madeUp)
                        }.card()
                    } footer: { EmptyView() }
                }
            } else {
                NearbyArrows(round: current.round, me: seat, answers: state.answers, emptyTitle: state.emptyTitle,
                             rows: state.rows(in: map.world),
                             shown: game.nearbyExample(for: current.round.scene)?.read(state), countdown: state.countdown,
                             visibleRound: $visibleRound, unopened: state.goals == .notOpened) {} footer: { EmptyView() }
            }
        default:
            LockedArrow(round: current.round, seat: seat, draft: state.locked ? state.drawing : nil, locked: state.locked)
        }
    }
}

struct NearbyArrows<Actions: View, Footer: View>: View {
    let round: Round
    var me: Seat?
    let answers: [LiveAnswer]
    let emptyTitle: String
    let rows: [String]
    let shown: Shown?
    var reasons: [Seat: Reason] = [:]
    let countdown: RevealCountdown?
    @Binding var visibleRound: String?
    var unopened = false
    @ViewBuilder let actions: Actions
    @ViewBuilder let footer: Footer
    @Environment(Game.self) private var game
    @Environment(\.accessibilityReduceMotion) private var still
    @State private var table = false
    @State private var position: Double?
    @State private var skipped = false

    private var reducedMotion: Bool {
        #if DEBUG
        if ProcessInfo.processInfo.environment["DUCK_STILL"] == "1" { return true }
        #endif
        return still
    }

    var body: some View {
        if let countdown, !skipped, countdown.number(at: .now, reducedMotion: reducedMotion) != nil {
            PickUp(countdown: countdown) { skipped = true }
        } else {
            let clock = shown.flatMap { game.nearbyExample(for: round.scene)?.clock($0) }
            if table, let clock {
                TableScreen(table: clock, solo: false, rows: rows) { table = false }
            } else {
                Page(tone: Look.paleSky) {
                    if unopened { Text("The coach's answers have not opened.") }
                    board(clock)
                    actions
                } footer: { footer }
                .onAppear { visibleRound = round.id }
            }
        }
    }

    @ViewBuilder private func board(_ clock: TableModel?) -> some View {
        if answers.isEmpty { Title(text: emptyTitle) }
        else if let shown { Title(text: shown.reveal.title) }
        SideBySide {
            VStack(alignment: .leading, spacing: 12) {
                if let shown, let clock {
                    Replay(shown: shown.reveal, me: me, clock: clock, position: $position, rows: rows)
                    Button(TableWords.open) {
                        position = position ?? clock.end
                        table = true
                    }.buttonStyle(.quiet)
                } else {
                    MapPicture(world: game.map(for: round.scene).world, scene: round.scene, spot: round.notes.spot,
                               spotWord: "They set up here", me: me, arrows: answers.map {
                        MapArrow(seat: $0.seat, path: $0.draft.path, stamp: $0.draft.stamp,
                                 mine: $0.seat == me, hold: $0.draft.hold)
                    }, missing: Seat.allCases.filter { seat in !answers.contains { $0.seat == seat } }, revealed: true)
                    .accessibilityElement().accessibilityLabel(rows.joined(separator: " ")).accessibilityAddTraits(.isImage)
                    .modifier(PencilMarks())
                }
                Text(readable(round.wording)).font(.strong)
            }.card()
        } right: {
            VStack(alignment: .leading, spacing: 10) {
                if let shown { Text(shown.goalLine).font(.quote) }
                ForEach(rows, id: \.self) { Text($0) }
                if shown != nil {
                    ForEach(reasons.keys.sorted(), id: \.self) { seat in
                        if let why = reasons[seat] {
                            Text("Seat \(seat.rawValue), \"\(readable(why.word))\". \(why.basis == .took ? "I took it this way" : "I chose this").")
                        }
                    }
                }
            }.card()
        }
    }
}

struct PickUpPrompt: View {
    static let title = "Pick up your phones"
    let number: Int

    var body: some View {
        VStack(spacing: 16) {
            Title(text: Self.title)
            Text(String(number)).font(.title(96)).monospacedDigit().accessibilityHidden(true)
        }
        .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
    }
}

private struct PickUp: View {
    let countdown: RevealCountdown
    let skip: () -> Void
    @State private var number = 3

    var body: some View {
        Button(action: skip) {
            PickUpPrompt(number: number)
                .padding()
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .contentShape(.rect)
                .background(Look.paleSky.ignoresSafeArea())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(PickUpPrompt.title)
        .keyboardShortcut(.defaultAction)
        .task {
            for beat in 1...3 {
                let next = countdown.began + RevealCountdown.beat * beat
                do { try await Task.sleep(until: next, clock: .continuous) } catch { return }
                guard let value = countdown.number(at: .now, reducedMotion: false) else { skip(); return }
                number = value
            }
        }
    }
}
