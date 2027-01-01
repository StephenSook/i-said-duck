import CoreImage.CIFilterBuiltins
import DuckKit
import NearbyKit
import SwiftUI

struct NearbyHost: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var phase
    @State private var desk: CoachDesk?
    @State private var failed = false
    #if DEBUG
    @State private var table: NearbyTestTable?
    #endif

    private func restart() {
        guard desk?.state.canRestart(at: .now) == true else { return }
        desk?.end()
        desk = try? CoachDesk()
        failed = desk == nil
    }

    var body: some View {
        ZStack {
            if let desk {
                #if DEBUG
                if let table {
                    TestScreens(table: table, desk: desk)
                } else { NearbyCoach(desk: desk, restart: restart).id(ObjectIdentifier(desk)) }
                #else
                NearbyCoach(desk: desk, restart: restart).id(ObjectIdentifier(desk))
                #endif
            } else if failed {
                Page(tone: Look.paleSky) {
                    Title(text: "Room with no internet")
                    Text("Could not open the room.")
                } footer: { Button("Back") { dismiss() }.buttonStyle(.main) }
            } else { ProgressView() }
        }
        .task {
            guard desk == nil else { return }
            do {
                #if DEBUG
                if let mode = ProcessInfo.processInfo.environment["DUCK_NEARBY_TEST"], ["1", "2"].contains(mode) {
                    let table = NearbyTestTable(small: mode == "2")
                    self.table = table
                    desk = try CoachDesk(line: table.host)
                    return
                }
                #endif
                desk = try CoachDesk()
            } catch { failed = true }
        }
        .onChange(of: phase) { _, next in
            if next != .inactive { desk?.setActive(next == .active) }
        }
        .onDisappear { desk?.end() }
    }
}

struct NearbyCoach: View {
    let desk: CoachDesk
    var restart: (() -> Void)?
    @State private var canRestart = false
    @State private var askingRestart = false
    @Environment(\.dismiss) private var dismiss
    @Environment(Game.self) private var game
    @State private var seat = 0
    @State private var sceneID: String?
    @State private var sentence: String?
    @State private var edited = false
    @State private var visibleRound: String?
    @State private var goals: [Goal]?
    @State private var refusal: Refusal?
    @State private var finishing = false
    @State private var line = LastLine()
    @State private var allowSkip = false
    private var state: DeskState { desk.state }
    private var example: NearbyExample? { game.nearbyExample(for: game.room.scene) }

    private func choose(_ id: String) {
        sceneID = id
        goals = nil
        sentence = nil
        edited = false
        refusal = nil
    }

    var body: some View {
        let display = state.page == .mismatch || state.radio == .closed && state.page != .finished
            ? nil : example?.bigScreen(desk, visibleRound: visibleRound).hidingEdits(edited)
        screen
            .modifier(RoomExtras(screen: display, locked: Int(state.lockedCount), total: Int(state.phonesIn)))
            .onChange(of: display?.finishedLine) { _, line in
                if let line { LastCardFile.save(line) }
            }
            .background { if state.page == .codes { SwitcherCover() } }
            .environment(\.nearbyBar, NearbyBar(desk: desk))
            .preference(key: RoomActivity.self, value: refusal == nil ? state.wake : .outside)
            .onChange(of: finishing) { AccessibilityNotification.ScreenChanged().post() }
            .onChange(of: state.page) { AccessibilityNotification.ScreenChanged().post() }
    }

    @ViewBuilder private var screen: some View {
        switch state.page {
        case .codes:
            Page(tone: Look.paleSky, maxWidth: 600) {
                Title(text: "Seat \(seat + 1)")
                if desk.taken.contains(seat + 1) {
                    Text("Seat taken.")
                } else {
                    let code = desk.codes[seat]
                    SeatCode(text: code, name: "Seat \(seat + 1)")
                    ShareLink(item: code, preview: SharePreview("Join the room")) {
                        Text("Send this code")
                    }.buttonStyle(.quiet).id(seat)
                }
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 28) { changeSeat }
                    VStack(alignment: .leading) { changeSeat }
                }.buttonStyle(.quiet)
                Text(state.phoneCount).font(.quote)
                if let missing = state.missingText { Text(missing) }
            } footer: {
                Button("Everyone is in", action: desk.closeJoining).buttonStyle(.main).disabled(state.phonesIn == 0)
            }
        case .digits:
            if let digits = state.digits {
                RoomDigits(digits: digits, coach: true, match: desk.match, mismatch: desk.mismatch)
            } else {
                Page(tone: Look.paleSky, waitingForRoom: true) {
                    Title(text: state.missingText ?? "Waiting for the phones.")
                    if canRestart, !state.missing.isEmpty, let restart {
                        Button("Open a new room") { askingRestart = true }.buttonStyle(.quiet)
                            .alert("End this room and open a new one?", isPresented: $askingRestart) {
                                Button("End the room", role: .destructive, action: restart)
                                Button("Stay", role: .cancel) {}
                            } message: { Text("Everyone must join again.") }
                    }
                } footer: { EmptyView() }
                .task(id: state.waitingSince) {
                    guard let since = state.waitingSince else { return }
                    do { try await Task.sleep(until: since + .seconds(30), clock: .continuous) } catch { return }
                    canRestart = desk.state.canRestart(at: .now)
                }
            }
        case .writing:
            writing
        case .waiting:
            Page(tone: Look.paleSky, maxWidth: 760, waitingForRoom: true) {
                Title(text: "\(state.lockedCount) of \(state.phonesIn) locked")
                if state.closedAt != nil { Text("Round closed. Waiting for the phones.").font(.quote) }
            } footer: {
                if state.closedAt == nil {
                    Button("Close the round", action: desk.closeRound).buttonStyle(.main)
                } else if allowSkip {
                    Button("Go on without them") {
                        if desk.state.canGoOn(at: .now) { desk.goOn() }
                    }.buttonStyle(.main)
                }
            }
            .task(id: state.closedAt) {
                allowSkip = false
                guard let closed = state.closedAt else { return }
                do { try await Task.sleep(until: closed + .seconds(30), clock: .continuous) } catch { return }
                allowSkip = desk.state.canGoOn(at: .now)
            }
        case .reveal:
            if finishing, let example {
                WriteLastLine(shown: example.read(state), line: $line,
                              nearbyFinish: { try desk.finish(example, plan: $0) },
                              nearbyBack: { finishing = false },
                              emptyTitle: state.answers.isEmpty ? state.emptyTitle : Sentences.leftOpen)
            } else if let current = state.round, let example {
                let shown = example.read(state)
                let finish = {
                    line = shown?.suggestedLine ?? LastLine()
                    finishing = true
                }
                let exhausted = example.choices(state).isEmpty
                NearbyArrows(round: current.round, answers: state.answers, emptyTitle: state.emptyTitle,
                             rows: state.rows(in: game.map(for: current.round.scene).world),
                             shown: shown, reasons: state.reasons, countdown: state.countdown,
                             visibleRound: $visibleRound) {
                    if exhausted {
                        Text("You have played every round. Finish here.").font(.strong)
                    } else {
                        Button("Finish", action: finish).buttonStyle(.quiet)
                    }
                } footer: {
                    if exhausted {
                        Button("Finish", action: finish).buttonStyle(.main)
                    } else {
                        Button("Change the words") {
                            guard let next = example.choices(state).first else { return }
                            let map = game.room.content
                            if map.opening(next.scene.id).first == map.opening(current.round.scene.id).first {
                                sceneID = next.scene.id
                                sentence = current.round.wording
                                goals = shown?.goals ?? goals
                            } else {
                                choose(next.scene.id)
                            }
                            desk.changeWords(example)
                        }.buttonStyle(.main)
                    }
                }
            }
        case .finished:
            if let card = state.card { CardPage(nearby: card) }
        case .mismatch:
            Page(tone: Look.paleSky) {
                Title(text: "Start a new room.")
            } footer: { Button("Back") { dismiss() }.buttonStyle(.main) }
        }
    }

    @ViewBuilder private var changeSeat: some View {
        Button("Back") { seat -= 1 }.disabled(seat == 0)
        Button("Next seat") { seat += 1 }.disabled(seat + 1 == desk.codes.count)
    }

    @ViewBuilder private var writing: some View {
        let map = game.room.content
        let choices = example?.choices(state) ?? []
        if let scene = choices.first(where: { $0.scene.id == (sceneID ?? game.room.scene.id) }) ?? choices.first,
           let room = Room(content: map, sceneID: scene.scene.id), case .writing(let form) = room.view {
            formPage(form, choices: choices)
        } else {
            Text("Could not read the example. Start a new room.")
        }
    }

    private func formPage(_ form: Room.Writing, choices: [SceneRecord]) -> some View {
        let map = game.room.content
        let words = sentence ?? form.firstWords
        let marked = goals ?? form.goals
        return Page(tone: Look.paleSky) {
            if let current = state.round {
                Button("Back to the arrows") {
                    choose(current.round.scene.id)
                    sentence = current.round.wording
                    desk.cancelRewrite()
                }.buttonStyle(.quiet)
            }
            if state.phonesIn < 3 {
                Text("With fewer than three players, each player opens their own arrow.").font(.strong)
            }
            SideBySide {
                VStack(alignment: .leading, spacing: 8) {
                    PairChoice(map: map, choices: choices, selected: form.opening, pick: choose)
                    MapPicture(world: map.world, scene: form.scene, spot: form.notes.spot, spotWord: form.opening.ability)
                        .accessibilityElement().accessibilityLabel("They set up at \(map.world.nearestPlace(to: form.notes.middle)).")
                    Text(form.notes.text).accessibilityAddTraits(.isHeader)
                    Text(form.notes.early.dates).font(.small)
                    if marked == form.goals { Text(form.opening.why) }
                }.card()
            } right: {
                VStack(alignment: .leading, spacing: 12) {
                    SentenceField(name: "Your sentence", text: Binding(get: { words }, set: {
                        edited = true
                        sentence = $0
                    }))
                    GoalChoices(goals: Binding(get: { marked }, set: { goals = $0 }), sentence: words, practice: false)
                    if let refusal { Fault(why: refusal.why, fix: refusal.fix) }
                }.card()
            }
        } footer: {
            Button("Start the round") {
                refusal = nil
                do {
                    guard let example else { throw RoomFault.unreadable }
                    try example.start(desk, sentence: words, goals: marked, sceneID: form.scene.id)
                } catch let error as Refusal { refusal = error }
                catch { refusal = Refusal(why: "Could not read the example.", fix: "Start a new room.") }
            }.buttonStyle(.main)
        }
        .onChange(of: sentence) { refusal = nil }
        .onChange(of: goals) { refusal = nil }
    }
}

struct SeatCode: View {
    let text: String
    let name: String
    @Environment(\.scenePhase) private var phase

    private static let context = CIContext()

    private var picture: CGImage? {
        let filter = CIFilter.qrCodeGenerator()
        filter.message = Data(text.utf8)
        filter.correctionLevel = "M"
        guard let output = filter.outputImage else { return nil }
        return Self.context.createCGImage(output, from: output.extent)
    }

    var body: some View {
        if phase == .active, let picture {
            Image(picture, scale: 1, label: Text("\(name) QR code"))
                .resizable().interpolation(.none).scaledToFit()
                .padding(24).background(.white, in: .rect(cornerRadius: 24))
                .privacySensitive()
        } else if phase == .active {
            Text("Could not draw this code. Start a new room.")
        }
    }
}
