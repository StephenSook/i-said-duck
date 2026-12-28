import DuckKit
import NearbyKit
import SwiftUI

extension EnvironmentValues {
    @Entry var nearbyBar: NearbyBar?
}

struct NearbyBar: View {
    var player: PlayerRoom?
    var desk: CoachDesk?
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
                Button("Leave room") { leave(player) }.buttonStyle(.quiet)
            } else if let desk, desk.state.page != .finished && desk.state.page != .mismatch {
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
                Button("End room") { desk.end(); dismiss() }.buttonStyle(.quiet)
            }
        }
        .onChange(of: radio) { _, next in
            if let message = next.message { AccessibilityNotification.Announcement(message).post() }
        }
    }

    func leave(_ player: PlayerRoom) {
        player.leave()
        if player.state.fault == nil { dismiss() }
    }
}

struct SavedNearbyRooms: View {
    @Environment(Game.self) private var game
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
                    Button("Leave it") {
                        let player = PlayerRoom()
                        player.comeBack(id, active: false)
                        player.leave()
                        fault = player.state.fault
                        reload()
                    }.buttonStyle(.quiet)
                }.card()
            }
            if let fault { Text(fault).font(.strong) }
        }.onAppear(perform: reload)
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
    @Environment(\.scenePhase) private var phase
    @State private var asking = false
    private var state: PlayerState { player.state }

    var body: some View {
        page
            .environment(\.nearbyBar, NearbyBar(player: player))
            .onChange(of: state.page) { AccessibilityNotification.ScreenChanged().post() }
            .onChange(of: phase) { _, next in
                if next != .inactive { player.setActive(next == .active) }
            }
    }

    @ViewBuilder private var page: some View {
        if let seat = state.seat {
            if state.page == .reopen, let id = player.savedID {
                Page(tone: Look.sun) {
                    Title(text: "Seat \(seat.rawValue)")
                } footer: {
                    Button("Open the room again") { player.comeBack(id) }.buttonStyle(.main)
                }
            } else if state.page == .digits, let digits = state.digits {
                RoomDigits(digits: digits, match: player.sameDigits) {
                    player.leave()
                    if player.state.fault == nil { dismiss() }
                }
            } else if let current = state.round, state.confirmed {
                round(current, seat: seat).id(current.round.id)
            } else {
                Page(tone: Look.sun) {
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
        switch state.page {
        case .draw:
            Draw(round: current.round, seat: seat, locked: [], endsAt: current.roundEndsAt, nearby: player)
        case .reason:
            let confirm: (Reason?) -> Void = { reason in
                if player.state.round?.round.id == current.round.id { player.confirm(reason) }
            }
            OneWord(current: current, beforeLock: ({ confirm(nil) }, player.backToArrow), submit: confirm)
        case .ask:
            Page(tone: Look.sun, maxWidth: 640) {
                Title(text: "Fewer than three phones signed.")
                if let missing = state.missing {
                    Text(missing.isEmpty ? "All phones here signed." :
                            "Still missing: " + missing.map { "Seat \($0)" }.joined(separator: ", ")).font(.quote)
                }
            } footer: {
                Button(state.openLabel) { asking = true }.buttonStyle(.main)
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
            Page(tone: Look.paleSky) {
                if state.goals == .notOpened { Text("The coach's answers have not opened.") }
                NearbyArrows(round: current.round, me: seat, answers: state.answers,
                             rows: state.rows, shown: game.nearbyExample?.read(state))
            } footer: { EmptyView() }
        default:
            LockedArrow(round: current.round, seat: seat, draft: state.locked ? state.drawing : nil, locked: state.locked)
        }
    }
}

struct NearbyArrows: View {
    let round: Round
    var me: Seat?
    let answers: [LiveAnswer]
    let rows: [String]
    let shown: Shown?
    var reasons: [Seat: Reason] = [:]
    @Environment(Game.self) private var game

    var body: some View {
        if answers.isEmpty { Title(text: "Nobody answered.") }
        else if let shown { Title(text: shown.reveal.title) }
        SideBySide {
            VStack(alignment: .leading, spacing: 12) {
                if let shown {
                    ShownMap(shown: shown.reveal, me: me)
                } else {
                    MapPicture(world: game.content.world, scene: round.scene, spot: round.notes.spot,
                               spotWord: "They set up here", me: me, arrows: answers.map {
                        MapArrow(seat: $0.seat, path: $0.draft.path, stamp: $0.draft.stamp,
                                 mine: $0.seat == me, hold: $0.draft.hold)
                    }, missing: Seat.allCases.filter { seat in !answers.contains { $0.seat == seat } }, revealed: true)
                    .accessibilityElement().accessibilityLabel(rows.joined(separator: " ")).accessibilityAddTraits(.isImage)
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
