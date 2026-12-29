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

    var body: some View {
        ZStack {
            if let desk {
                #if DEBUG
                if let table {
                    TestScreens(table: table, desk: desk)
                } else { NearbyCoach(desk: desk) }
                #else
                NearbyCoach(desk: desk)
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
    @Environment(\.dismiss) private var dismiss
    @Environment(Game.self) private var game
    @State private var seat = 0
    @State private var habit: String?
    @State private var sentence = Sentences.first
    @State private var edited = false
    @State private var visibleRound: String?
    @State private var goals: [Goal] = [.oneClears]
    @State private var refusal: Refusal?
    @State private var allowSkip = false
    private var state: DeskState { desk.state }

    var body: some View {
        let display = state.page == .mismatch || state.radio == .closed && state.page != .finished
            ? nil : game.nearbyExample?.bigScreen(desk, visibleRound: visibleRound).hidingEdits(edited)
        screen
            .modifier(RoomExtras(screen: display))
            .onChange(of: display?.finishedLine) { _, line in
                if let line { LastCardFile.save(line) }
            }
            .environment(\.nearbyBar, NearbyBar(desk: desk))
            .preference(key: RoomActivity.self, value: refusal == nil ? state.wake : .outside)
            .onChange(of: state.page) { AccessibilityNotification.ScreenChanged().post() }
    }

    @ViewBuilder private var screen: some View {
        switch state.page {
        case .codes:
            Page(tone: Look.paleSky, maxWidth: 600) {
                Title(text: "Seat \(seat + 1)")
                SeatCode(text: desk.codes[seat], number: seat + 1)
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
                Page(tone: Look.paleSky) {
                    Title(text: state.missingText ?? "Waiting for the phones.")
                } footer: { EmptyView() }
            }
        case .writing:
            writing
        case .waiting:
            Page(tone: Look.paleSky, maxWidth: 760) {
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
            if let current = state.round, let example = game.nearbyExample {
                let exhausted = example.choices(state).isEmpty
                NearbyArrows(round: current.round, answers: state.answers, rows: state.rows,
                             shown: example.read(state), reasons: state.reasons, countdown: state.countdown,
                             visibleRound: $visibleRound) {
                    if exhausted {
                        Text("You have played every round. Finish here.").font(.strong)
                    } else {
                        Button("Finish") { desk.finish(example) }.buttonStyle(.quiet)
                    }
                } footer: {
                    if exhausted {
                        Button("Finish") { desk.finish(example) }.buttonStyle(.main)
                    } else {
                        Button("Change the words") {
                            habit = nil
                            sentence = current.round.wording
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

    private var writing: some View {
        let example = game.nearbyExample
        let choices = example?.choices(state) ?? []
        let selected = choices.first { $0.id == habit } ?? choices.first
        return Page(tone: Look.paleSky) {
            if state.phonesIn < 3 {
                Text("With fewer than three players, each player opens their own arrow.").font(.strong)
            }
            if choices.count > 1 {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Pick what they keep doing").font(.quote).accessibilityAddTraits(.isHeader)
                    ForEach(choices, id: \.id) { item in
                        Button { habit = item.id } label: {
                            HStack {
                                Image(systemName: selected == item ? "largecircle.fill.circle" : "circle")
                                VStack(alignment: .leading) {
                                    Text("\(item.team), \(item.ability.lowercased())").font(.strong)
                                    Text("\(item.early.share), \(item.early.dates)").font(.small)
                                }
                            }
                            .multilineTextAlignment(.leading)
                            .frame(maxWidth: .infinity, minHeight: 48, alignment: .leading)
                            .contentShape(.rect)
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(item.team)
                        .accessibilityValue("\(item.ability), \(item.early.share), \(item.early.dates)")
                        .accessibilityAddTraits(selected == item ? .isSelected : [])
                    }
                }.card()
            }
            SideBySide {
                if let selected, let scene = example?.scene(state, habit: selected.id),
                   let room = Room(content: game.content, sceneID: scene.scene.id), case .writing(let form) = room.view {
                    VStack(alignment: .leading, spacing: 8) {
                        MapPicture(world: game.content.world, scene: scene.scene, spot: scene.spot, spotWord: selected.ability)
                            .accessibilityElement().accessibilityLabel("They set up at \(game.content.world.nearestPlace(to: form.notes.middle)).")
                        Text(form.notes.text)
                        Text(form.notes.early.dates).font(.small)
                    }.card()
                }
            } right: {
                VStack(alignment: .leading, spacing: 12) {
                    SentenceField(name: "Your sentence", text: Binding(get: { sentence }, set: {
                        edited = true
                        sentence = $0
                    }))
                    GoalChoices(goals: $goals, sentence: sentence, practice: false)
                    if let refusal { Fault(why: refusal.why, fix: refusal.fix) }
                }.card()
            }
        } footer: {
            Button("Start the round") {
                refusal = nil
                do {
                    guard let example else { throw RoomFault.unreadable }
                    try example.start(desk, sentence: sentence, goals: goals, habit: selected?.id)
                } catch let error as Refusal { refusal = error }
                catch { refusal = Refusal(why: "Could not read the example.", fix: "Start a new room.") }
            }.buttonStyle(.main)
        }
        .onChange(of: sentence) { refusal = nil }
        .onChange(of: goals) { refusal = nil }
    }
}

private struct SeatCode: View {
    let text: String
    let number: Int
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
            Image(picture, scale: 1, label: Text("Seat \(number) QR code"))
                .resizable().interpolation(.none).scaledToFit()
                .padding(24).background(.white, in: .rect(cornerRadius: 24))
                .privacySensitive()
        } else if phase == .active {
            Text("Could not draw this code. Start a new room.")
        }
    }
}
