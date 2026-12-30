import DuckKit
import SwiftUI

struct LiveRoom: View {
    @Environment(Game.self) private var game
    let line: RoomLine
    @State private var sharing = false
    @Environment(\.dynamicTypeSize) private var textSize
    @Environment(\.dismiss) private var dismiss
    @State private var opened: String?
    private var player: LiveSeat { line.player }
    private var canShare: Bool {
        if case .lobby = player.coachPage { return false }
        return player.coaching && (!line.busy || player.coachSeats != nil || line.finishedSession?.screenLink != nil)
    }

    var body: some View {
        VStack(spacing: 0) {
            if !textSize.isAccessibilitySize {
                LiveBar(line: line).frame(maxWidth: pageWidth).padding(.horizontal, 16)
            }
            if canShare {
                Button("Seats and big screen") { opened = nil; sharing = true }.buttonStyle(.quiet)
                    .sheet(isPresented: $sharing) {
                        Page(tone: Look.paleSky, opened: opened) {
                            SaveNotice(saved: game.saved)
                            if let fault = player.fault { Fault(why: fault.why, fix: fault.fix) }
                            Invitations(line: line, selected: $opened)
                        } footer: {
                            Button("Back") { sharing = false }.buttonStyle(.main)
                        }
                    }
            }
            if player.matchEnded || !LiveSeat.mayShow(madeUp: !player.hasMatch, at: .now) {
                Page(tone: Look.sun) {
                    Text("These match rounds are over.").font(.quote)
                } footer: {
                    Button("Try the made-up rounds") { line.leave(); dismiss() }.buttonStyle(.main)
                }
            } else if player.status == .stopped {
                Page(tone: Look.sun) {
                    if player.canRejoin {
                        Text("Could not read the room.").font(.strong)
                    } else if let fault = player.fault {
                        Fault(why: player.coaching ? fault.why : readable(fault.why),
                              fix: player.coaching ? fault.fix : readable(fault.fix))
                    }
                    Drawn("loose_plug").aspectRatio(950 / 410, contentMode: .fit).frame(maxWidth: 320)
                } footer: {
                    if player.canRejoin { Button("Join again") { line.handle(.rejoin) }.buttonStyle(.main) }
                }
            } else if line.maps.state == .loading {
                Page(tone: Look.sun) {
                    ProgressView("Getting the map.").frame(maxWidth: .infinity)
                } footer: { EmptyView() }
            } else if line.maps.state == .failed {
                Page(tone: Look.sun) {
                    Text("This app cannot show this map.").font(.quote)
                    Button("Try again") { line.maps.retry() }.buttonStyle(.main)
                    Text(player.coaching ? "If it fails again, open a new room." : "If it fails again, ask the coach to open a new room.")
                } footer: { EmptyView() }
            } else if let number = player.countdown {
                Page(tone: Look.paleSky) {
                    PickUpPrompt(number: number).frame(maxWidth: .infinity)
                } footer: { EmptyView() }
            } else if let page = player.coachPage {
                OnlineCoach(line: line, page: page)
            } else {
                screen
            }
        }
        .modifier(RoomExtras(player: player.coaching || player.status == .stopped ? nil : player.view?.notice, live: line))
        .environment(line)
        .preference(key: RoomActivity.self, value: .live(player.status, failed: player.fault != nil))
        .background(Look.sun.ignoresSafeArea())
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.significantTimeChangeNotification)) { _ in
            if player.hasMatch { line.handle(.tick) }
        }
        .onChange(of: player.countdown) { _, number in
            guard number == 3 else { return }
            var message = AttributedString(PickUpPrompt.title + ". 3, 2, 1.")
            message.accessibilitySpeechAnnouncementPriority = .low
            AccessibilityNotification.Announcement(message).post()
        }
        .onChange(of: player.fault) { _, fault in
            if let fault, player.coaching { AccessibilityNotification.Announcement(fault.why + " " + fault.fix).post() }
        }
        .onDisappear { line.handle(.pause) }
    }

    // Keep the drawing's identity until the round changes or the server confirms the lock.
    @ViewBuilder private var screen: some View {
        switch (player.view, player.seat) {
        case (.waiting, let seat?), (.lobby, let seat?):
            Page(tone: Look.sun, waitingForRoom: true) {
                Head(seat: seat)
                Title(text: "You are seat \(seat.rawValue)")
                Text("Waiting for the coach's words.").font(.quote)
            } footer: { EmptyView() }
        case (.drawing(let current, let mine, let reason), let seat?):
            if let mine {
                if reason == nil {
                    OneWord(round: current.round, busy: line.player.held || line.player.waiting) {
                        line.handle(.submit(.reason(current.round.id, $0)))
                    }.id(current.round.id)
                } else {
                    LockedArrow(round: current.round, seat: mine.seat, draft: mine.draft)
                }
            } else {
                Draw(round: current.round, seat: seat, locked: [], endsAt: current.roundEndsAt, live: line)
                    .id(current.round.id)
            }
        case (.guessing(let current, let about, let guess), let seat?):
            if guess != nil { LockedArrow(round: current.round, seat: seat, draft: nil) }
            else {
                Draw(round: current.round, seat: about, locked: [], endsAt: current.roundEndsAt, live: line, guessing: true)
                    .id(current.round.id)
            }
        case (.revealed(let now, let before, let control), _):
            if let floor = line.maps.current {
                LiveReveal(now: now, before: before, control: control, floor: floor).id(now.round.id)
            }
        case (.finished(let all, let card, _), nil):
            RoomCard(title: "Your last line", words: all, feelLine: card.feelLine,
                     share: [all, card.feelLine, Sentences.cardGuide, player.hasMatch ? nil : Sentences.madeUp].compactMap { $0 }.joined(separator: "\n"), session: line.finishedSession)
        case (.finished(let all, let card, let mine), let seat?):
            RoomCard(title: "Seat \(seat.rawValue), your line", words: mine.map(readable) ?? all,
                     detail: mine != nil ? "For everyone: \(all)" : nil, feelLine: card.feelLine, seat: seat)
        default:
            Page(tone: Look.sun) { ProgressView("Joining") } footer: { EmptyView() }
        }
    }
}

struct MapSource: View {
    let madeUp: Bool

    var body: some View {
        if !madeUp { Text("From public match data.").font(.small) }
    }
}

struct RoomCard: View {
    let title, words: String
    var detail, feelLine, share: String?
    var seat: Seat?
    var session: CoachSession?

    var body: some View {
        Page(tone: Look.night, maxWidth: 760) {
            VStack(alignment: .leading, spacing: 12) {
                Title(text: title)
                Text(words).font(.quote).fixedSize(horizontal: false, vertical: true)
                if let detail { Text(detail).fixedSize(horizontal: false, vertical: true) }
                if let feelLine { Text(feelLine) }
                Text(Sentences.cardGuide).font(.small)
                if let share { ShareLink("Share this card", item: share).buttonStyle(.quiet) }
            }.card().lookedOver(by: seat)
            if let session { SaveSession(page: session) }
        } footer: { EmptyView() }
    }
}

struct LockedArrow: View {
    let round: Round
    let seat: Seat
    let draft: Draft?
    var locked = true
    @Environment(RoomLine.self) private var live: RoomLine?
    @Environment(Game.self) private var game

    var body: some View {
        Page(tone: Look.sun, maxWidth: 760, waitingForRoom: true) {
            Title(text: locked ? "Locked in" : "Round closed")
            Text("Waiting for the others.").font(.quote)
            if let draft {
                MapPicture(world: live?.maps.map(for: round)?.world ?? game.map(for: round.scene).world,
                           scene: round.scene, spot: round.notes.spot, spotWord: "They set up here",
                           me: seat, arrows: [MapArrow(seat: seat, path: draft.path,
                                                          stamp: draft.stamp, mine: true, hold: draft.hold)])
                    .accessibilityElement().accessibilityLabel("Your own arrow")
                MapSource(madeUp: round.scene.madeUp)
            }
            Text(readable(round.wording))
        } footer: { EmptyView() }
    }
}

struct LiveBar: View {
    @State private var asking = false
    let line: RoomLine
    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var textSize

    var body: some View {
        let large = textSize.isAccessibilitySize
        let layout = large ? AnyLayout(VStackLayout(alignment: .leading)) : AnyLayout(HStackLayout())
        VStack(alignment: .leading, spacing: 4) {
            layout {
                VStack(alignment: .leading, spacing: 0) {
                    Text("Live room").font(.strong)
                    Text(line.player.statusText).font(.small)
                }
                if !large { Spacer() }
                Button("Leave room") {
                    if line.maps.packed == nil && line.player.drawingID(in: line.invite) != nil { asking = true }
                    else { line.leave(); dismiss() }
                }.buttonStyle(.quiet)
                    .alert("Leave the room?", isPresented: $asking) {
                        Button("Leave", role: .destructive) { line.leave(); dismiss() }
                        Button("Stay", role: .cancel) {}
                    } message: { Text("You will lose this drawing.") }
            }
            // The last line shows a refusal beside its own field, so it does not say it here too.
            if let fault = line.player.fault, line.player.status != .stopped, !(line.player.coaching && ["who", "withWhat", "when", "skipIf", "leftOpen"].contains(fault.field)) {
                Fault(why: line.player.coaching ? fault.why : readable(fault.why),
                      fix: line.player.coaching ? fault.fix : readable(fault.fix))
            }
        }
    }
}

private struct LiveReveal: View {
    @State private var advancing = false
    let now: LiveShown
    let before, control: LiveShown?
    let floor: LiveMap
    private var seat: Seat? { line.player.seat }
    @Environment(RoomLine.self) private var line
    @State private var table = false
    @State private var finishing = false
    @State private var plan = LastLine()
    @State private var position: Double?

    private func earlierFacts(_ shown: LiveShown) -> RevealFacts? {
        line.maps.map(for: shown.round).map { shown.reveal(in: $0) }
    }

    var body: some View {
        let clock = TableModel(content: floor, live: now)
        let facts = now.reveal(in: floor)
        let first = before.flatMap(earlierFacts)
        let same = control.flatMap(earlierFacts)
        let change = first.map { jobChange($0, facts, control: same) }
        Group {
            if finishing {
                WriteLastLine(shown: nil, line: $plan, nearbyFinish: { job in
                    if let seat = job.assignedSeat, now.missing.contains(seat) {
                        throw Refusal(field: "who", why: "Choose only seats that answered.", fix: "Choose one seat.")
                    }
                    line.handle(.command(.finish(now.round.id, job)))
                }, nearbyBack: { finishing = false }, fault: line.player.fault, online: facts, busy: line.busy)
            } else if table {
                TableScreen(table: clock, solo: false) { table = false }
            } else {
                Page(tone: Look.paleSky) {
                    RevealBoard(now: facts, me: seat, onlineCoach: line.player.coaching, guess: line.player.revealGuess, clock: clock, position: $position) {
                        if line.player.coaching {
                            CoachRead(answered: now.answers.map(\.seat), corrected: now.coachReading != nil, busy: line.busy) { reading in
                                line.handle(.command(.readRound(now.round.id, reading)))
                            }
                        }
                        // The arrows are drawn by now, so they do not draw themselves again on the way back.
                        Button(TableWords.open) { position = position ?? clock.end; table = true }.buttonStyle(.quiet)
                    }
                    if let change, let first {
                        Text(change).font(.quote)
                        earlier("Before", first)
                        if let same { earlier("Same words again", same) }
                    }
                    if line.player.coaching {
                        if now.round.id != "round-6" {
                            Button("Change the words") { advancing = true }
                                .buttonStyle(.main).disabled(line.busy)
                                .alert("Start a new round and leave these arrows?", isPresented: $advancing) {
                                    Button("Change the words") { line.handle(.command(.next(now.round.id))) }
                                    Button("Stay", role: .cancel) {}
                                }
                        }
                        Button("Finish") { finishing = true }.buttonStyle(.quiet).disabled(line.busy)
                    }
                } footer: { EmptyView() }
            }
        }
        .onChange(of: now.coachReading, initial: true) { plan = facts.suggestedLine }
        .onChange(of: [now.coachReading, before?.coachReading, control?.coachReading]) { old, new in
            let update = facts.caption.isEmpty ? "Our reading. " + facts.title : facts.caption.joined(separator: " ")
            AccessibilityNotification.Announcement(old.first == new.first ? change ?? update : update).post()
        }
    }

    private func earlier(_ label: String, _ facts: RevealFacts) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("\(label). \"\(readable(facts.round.wording))\"").font(.strong).accessibilityAddTraits(.isHeader)
            ShownMap(shown: facts, me: seat)
            if let line = facts.feelLine { Text(line) }
            if let original = facts.ourLine { Text(original).font(.small) }
            if let missing = facts.missingLine { Text(missing) }
        }.card()
    }
}

struct OneWord: View {
    let round: Round
    var busy = false
    var allowsFeel = true
    var beforeLock: (skip: () -> Void, back: () -> Void)?
    let submit: (Reason) -> Void
    @State private var word: String?
    @State private var feel: Reason.Feel?

    var body: some View {
        Page(tone: Look.sun, maxWidth: 640) {
            Title(text: beforeLock == nil ? "Locked in" : allowsFeel ? "Lock with a reason" : "One question, then it locks")
            Text("Which word did you act on?").font(.quote)
            Text(readable(round.wording))
            Choice(name: "Word", value: word.map(readable) ?? "Choose a word") {
                ForEach(Array(round.choices.enumerated()), id: \.offset) { _, choice in
                    Button(readable(choice)) { word = choice }
                }
            }
            .disabled(busy)
            if allowsFeel {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Were you sure?").font(.strong).accessibilityAddTraits(.isHeader)
                    ForEach(Reason.Feel.allCases, id: \.self) { choice in
                        Toggle(choice == .sure ? "Sure" : "Guessing", isOn: Binding(
                            get: { feel == choice },
                            set: { feel = $0 ? choice : nil }
                        ))
                    }
                }
                .toggleStyle(CheckStyle())
                .disabled(busy)
            }
            VStack(spacing: 8) {
                reason("I took it this way", "I thought the words meant this.", .took)
                reason("I chose this", "I picked the move myself.", .chose)
            }
            .buttonStyle(.main)
            .disabled(word == nil || busy)
            if let beforeLock {
                Button("Lock without a reason", action: beforeLock.skip).buttonStyle(.quiet)
                Button("Back to my arrow", action: beforeLock.back).buttonStyle(.quiet)
            }
        } footer: { EmptyView() }
    }

    private func reason(_ title: String, _ detail: String, _ basis: Reason.Basis) -> some View {
        Button {
            say(basis)
        } label: {
            VStack {
                Text(title)
                Text(detail).font(.small)
            }
        }
        .accessibilityLabel(title)
        .accessibilityValue(detail)
    }

    private func say(_ basis: Reason.Basis) {
        if let word, !busy { submit(Reason(word: word, basis: basis, feel: allowsFeel ? feel : nil)) }
    }
}

private extension RoomLine {
    var busy: Bool { player.status != .online || player.waiting }
}

private struct SendSeat: UIViewControllerRepresentable {
    let link: URL

    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: [link], applicationActivities: nil)
    }

    func updateUIViewController(_ controller: UIActivityViewController, context: Context) {}
}

private struct Invitations: View {
    let line: RoomLine
    private var seats: [ServerMsg.Place]? { line.player.coachSeats }
    @Environment(\.scenePhase) private var phase
    @State private var asking: Seat?
    @State private var requested: Seat?
    @Binding var selected: String?
    @State private var sending: URL?
    @State private var showing: ServerMsg.Place?

    private func send(_ place: ServerMsg.Place, _ link: URL) -> some View {
        Button("Share seat \(place.seat.rawValue)") {
            guard line.offer(place.seat) else { return }
            sending = link
        }
    }

    private func share(_ link: URL, _ title: String, _ label: String) -> some View {
        ShareLink(item: link, preview: SharePreview("Join the room")) { Text(title) }
            .accessibilityLabel(label)
    }

    private func show(_ key: String, _ name: String, _ place: ServerMsg.Place? = nil) -> some View {
        Button(selected == key ? "Hide code" : "Show code") {
            if selected != key, let place, !line.offer(place.seat) { return }
            selected = selected == key ? nil : key
            showing = selected == nil ? nil : place
        }
            .accessibilityLabel(selected == key ? "Hide code" : "Show code for \(name)")
    }

    var body: some View {
        let taken = seats.map { Set($0.filter(\.joined).map(\.seat)) } ?? line.ticket?.notes.taken ?? []
        if seats != nil && line.busy { Text(line.player.statusText).font(.small) }
        ForEach(taken.sorted(), id: \.self) { seat in
            let number = seat.rawValue
            HStack {
                Text("Seat \(number) taken")
                if seats != nil {
                    Button("New code") { asking = seat }
                        .buttonStyle(.quiet).disabled(line.busy)
                        .accessibilityLabel("New code for seat \(number)")
                        .alert("Make a new code for seat \(number)? The old phone leaves the seat.",
                               isPresented: Binding(get: { asking == seat }, set: { if !$0 { asking = nil } })) {
                            Button("Make a new code") {
                                selected = nil
                                requested = seat
                                line.handle(.command(.newCode(seat)))
                            }.disabled(line.busy)
                            Button("Keep it", role: .cancel) {}
                        }
                }
            }
        }
        .onChange(of: taken) {
            if let asking, !taken.contains(asking) { self.asking = nil }
            if taken.contains(where: { selected == "seat-\($0.rawValue)" }) { selected = nil }
            guard let requested, seats != nil, !taken.contains(requested), !line.busy else { return }
            self.requested = nil
            if line.offer(requested) { selected = "seat-\(requested.rawValue)" }
        }
        .onChange(of: line.player.fault) { if line.player.fault != nil { requested = nil } }
        let available = seats?.filter { !$0.joined } ?? line.ticket?.unused ?? []
        if seats == nil && line.ticket != nil && !line.busy {
            Text("After you pick, each invite can be shown once.")
            if let showing, line.ticket?.notes.taken?.contains(showing.seat) != true,
               let link = line.ticket?.link(showing) {
                Button("Hide code") { selected = nil; self.showing = nil }.buttonStyle(.quiet)
                SeatCode(text: link.absoluteString, name: "Seat \(showing.seat.rawValue)").id("seat-\(showing.seat.rawValue)")
            }
        }
        ForEach(available, id: \.seat) { place in
            if !line.busy, let link = line.ticket?.link(place) {
                let n = place.seat.rawValue
                let key = "seat-\(n)"
                VStack(alignment: .leading, spacing: 8) {
                    // Side by side, all five seats fit on one phone screen. Large text puts them under each other.
                    ViewThatFits(in: .horizontal) {
                        HStack(spacing: 24) { send(place, link); show(key, "seat \(n)", place) }
                        VStack(alignment: .leading, spacing: 8) { send(place, link); show(key, "seat \(n)", place) }
                    }.buttonStyle(.quiet)
                    if selected == key {
                        if seats != nil, phase == .active {
                            Text(link.absoluteString.split(separator: ".").last.map(String.init) ?? "")
                                .font(.strong).privacySensitive()
                        }
                        SeatCode(text: link.absoluteString, name: "Seat \(n)").id(key)
                    }
                }.card()
            }
        }
        .sheet(isPresented: Binding(get: { sending != nil }, set: { if !$0 { sending = nil } })) {
            if let sending { SendSeat(link: sending) }
        }
        if let link = line.busy ? line.finishedSession?.screenLink : line.ticket?.screenLink {
            VStack(alignment: .leading, spacing: 8) {
                Text("Big screen").font(.strong)
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 24) {
                        share(link, "Share big screen link", "Share the big screen link")
                        show("screen", "the big screen")
                    }
                    VStack(alignment: .leading, spacing: 8) {
                        share(link, "Share big screen link", "Share the big screen link")
                        show("screen", "the big screen")
                    }
                }.buttonStyle(.quiet)
                if selected == "screen" {
                    SeatCode(text: link.absoluteString, name: "Big screen").id("screen")
                }
                Text("Open this on a TV or a laptop. Everybody can look at it.")
                    .fixedSize(horizontal: false, vertical: true)
            }.card()
        }
    }
}

private struct OnlineCoach: View {
    let line: RoomLine
    let page: CoachPage
    @State private var selected: String?
    @State private var expanded = true
    @ViewBuilder var body: some View {
        switch page {
        case .lobby(let seats, let habits):
            Page(tone: Look.paleSky, maxWidth: 760, opened: selected) {
                Title(text: seats.allSatisfy(\.joined) ? "All five are in" : "Open the five seats")
                Text("\(seats.filter(\.joined).count) of 5 joined").font(.strong)
                Button("Seats and big screen") { expanded.toggle() }.buttonStyle(.quiet)
                    .accessibilityValue(expanded ? "Open" : "Closed")
                if expanded { Invitations(line: line, selected: $selected) }
                RoundChoices(line: line, habits: habits)
            } footer: { EmptyView() }
        case .writing(let round, let before):
            OnlineWords(line: line, round: round, before: before).id([round.id, round.scene.id])
        case .waiting(let round, let locked, let said, let from):
            Page(tone: Look.paleSky, maxWidth: 760, waitingForRoom: true) {
                Title(text: "\(locked) of 5 locked")
                Text(round.wording).font(.quote)
                Text("\(said) of \(locked) said why.")
                Once(from) { ready in
                    if locked < 5 && !ready { Text("You can show it when all five lock, or after 30 seconds.") }
                }
            } footer: {
                Once(from) { ready in
                    Button("Show the arrows") { line.handle(.command(.reveal(round.id))) }
                        .buttonStyle(.main).disabled(line.busy || (locked < 5 && !ready))
                }
            }
            .onChange(of: locked) { AccessibilityNotification.Announcement("\(locked) of 5 locked").post() }
        }
    }
}

/// Its content learns when a moment has passed. A TimelineView missed that moment on a real iPhone, and the button stayed off.
private struct Once<Content: View>: View {
    let moment: Date
    @ViewBuilder let content: (Bool) -> Content
    @State private var passed: Date?

    init(_ moment: Date, @ViewBuilder content: @escaping (Bool) -> Content) {
        self.moment = moment
        self.content = content
    }

    var body: some View {
        content(passed == moment || Date.now >= moment)
            .task(id: moment) {
                while Date.now < moment {
                    do { try await Task.sleep(for: .seconds(max(0.05, moment.timeIntervalSinceNow))) } catch { return }
                }
                passed = moment
            }
    }
}

private struct RoundChoices: View {
    let line: RoomLine
    let habits: [CoachPage.Choice]
    var picked: () -> Void = {}

    var body: some View {
        Text("Pick a round").font(.quote).accessibilityAddTraits(.isHeader)
        ForEach(habits) { choice in
            Button {
                line.handle(.command(.pick(choice.id)))
                picked()
            } label: {
                VStack(alignment: .leading) {
                    Text("\(choice.team), \(choice.map), \(choice.side), \(choice.ability)")
                    Text("\(choice.early.share), \(choice.early.dates)").font(.small)
                }
            }.buttonStyle(.main).disabled(line.busy)
        }
        if habits.isEmpty { Text("No round is ready.") }
    }
}

private struct OnlineWords: View {
    @State private var picking = false
    let line: RoomLine
    let round: Round
    let before: LiveShown?
    var body: some View {
        let saved = line.ticket?.notes.draft
        let draft = saved?.matches(round) == true ? saved : nil
        let words = draft?.words ?? before?.round.wording ?? ""
        let marks = draft?.goals ?? before?.goals ?? [.oneClears]
        Page(tone: Look.paleSky) {
            if before == nil, let choices = line.ticket?.notes.choices, !choices.isEmpty {
                Button(picking ? "Cancel" : "Pick another round") { picking.toggle() }.buttonStyle(.quiet)
                if picking { RoundChoices(line: line, habits: choices) { picking = false } }
            }
            SideBySide {
                VStack(alignment: .leading, spacing: 8) {
                    if let world = line.maps.current?.world {
                        MapPicture(world: world, scene: round.scene, spot: round.notes.spot, spotWord: "They set up here")
                            .accessibilityElement().accessibilityLabel("They set up at \(world.nearestPlace(to: round.notes.middle)).")
                    }
                    MapSource(madeUp: round.scene.madeUp)
                    Text(readable(round.notes.text))
                }.card()
            } right: {
                VStack(alignment: .leading, spacing: 12) {
                    SentenceField(name: before == nil ? "Your sentence" : "Change the words",
                                  text: Binding(get: { words }, set: { line.edit(round, words: $0, goals: marks) }))
                    GoalChoices(goals: Binding(get: { marks }, set: { line.edit(round, words: words, goals: $0) }), sentence: words, practice: false)
                }.card()
            }
        } footer: {
            Button("Start the round") { line.handle(.command(.seal(round.id, words, marks))) }
                .buttonStyle(.main).disabled(line.busy || words.isEmpty || marks.isEmpty)
        }
    }
}

struct SavedSessionList: View {
    let sessions: SavedSessions
    @State private var selected: CoachSession?
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        Page(tone: Look.paleSky, maxWidth: 640) {
            if let selected {
                SaveSession(page: selected).id(ObjectIdentifier(selected))
            } else {
                Title(text: "Saved sessions")
                ForEach(sessions.finished) { page in
                    Text(sessions.label(page)).font(.strong)
                    SaveSession(page: page)
                }
                let count = sessions.waiting.count
                if count > 0 {
                    Text("Try again before the room closes or you may lose the delete key.")
                    Button(count == 1 ? "One room may be saved. Try again." : "\(count) rooms may be saved. Try again.") {
                        Task { await sessions.retryPending() }
                    }.buttonStyle(.quiet).disabled(sessions.busy)
                }
                if !tryWords.isEmpty { Text(tryWords) }
                ForEach(sessions.pages, id: \.link) { page in
                    Button(page.name) { select(page) }.buttonStyle(.quiet)
                }
            }
        } footer: {
            Button("Back") {
                if selected != nil && (sessions.pages.count > 1 || !sessions.finished.isEmpty || !sessions.waiting.isEmpty) { selected = nil }
                else { dismiss() }
            }.buttonStyle(.quiet)
        }
        .onAppear {
            if sessions.finished.isEmpty, sessions.waiting.isEmpty, sessions.pages.count == 1, let page = sessions.pages.first { select(page) }
        }
        .task { await sessions.retryPending() }
        .onChange(of: tryWords) { _, value in
            if !value.isEmpty { AccessibilityNotification.Announcement(value).post() }
        }
    }

    private var tryWords: String { sessions.busy ? "Trying again." : sessions.reason }

    private func select(_ page: CoachSession) {
        selected = page
        Task { await page.send(.open) }
    }
}

private struct SaveSession: View {
    let page: CoachSession
    @Environment(Game.self) private var game
    @State private var discard = false
    @State private var confirm = false
    @State private var note = ""
    private enum Target { case delete, keep, gone }
    @AccessibilityFocusState private var spoken: Target?
    @FocusState private var focus: Target?

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(page.link == nil ? "Let someone new try it" : "Saved for someone new")
                .font(.quote).accessibilityAddTraits(.isHeader)
            if page.link == nil && !page.gone && page.waiting == nil && page.shouldClearWaiting == false && discard == false && !page.stored {
                Text("Could not save this room. Keep the app open.")
            }
            if page.discarded { Text("Room removed.") }
            else if page.gone {
                Text("This session is gone. The link no longer works.")
                    .focusable().focused($focus, equals: .gone).accessibilityFocused($spoken, equals: .gone)
            } else if let link = page.link {
                Link(link.absoluteString, destination: link).buttonStyle(.quiet)
                SeatCode(text: link.absoluteString, name: "Saved session")
                    .frame(maxWidth: 280).accessibilityLabel("Code for the saved session")
                Text("They draw first, then see the saved answers. Return to this app to delete the session.")
                if !page.stored { Text("Storage is off. Keep this page open to delete the session.") }
                Button("Copy the link") {
                    UIPasteboard.general.string = link.absoluteString
                    note = "Link copied."
                }.buttonStyle(.main)
                ShareLink(item: link, preview: SharePreview("Saved for someone new")) {
                    Text("Share the link")
                }.buttonStyle(.quiet)
                if confirm {
                    Text("Delete this session? Its link will stop working.")
                    Button("Yes, delete it") { change(.remove) }.buttonStyle(.main).disabled(page.busy)
                    Button("Keep it") { confirm = false }
                        .buttonStyle(.quiet).disabled(page.busy)
                        .focused($focus, equals: .keep).accessibilityFocused($spoken, equals: .keep)
                } else {
                    Button("Delete this session") { note = ""; confirm = true }
                        .buttonStyle(.quiet).disabled(page.busy)
                        .focused($focus, equals: .delete).accessibilityFocused($spoken, equals: .delete)
                }
            } else {
                if game.sessions.finished.contains(where: { $0 === page }) {
                    Text("Save or throw this room away within 24 hours of opening it.")
                    Button("Throw away") { discard = true }.buttonStyle(.quiet)
                        .alert("Throw away this room?", isPresented: $discard) {
                            Button("Throw away", role: .destructive) { game.sessions.discard(page) }
                            Button("Keep it", role: .cancel) {}
                        }
                }
                Text("Anyone with the link can read your words. If they hold a name, do not save.")
                if page.waiting != nil && !page.busy {
                    Text("Try again before the room closes or you may lose the delete key.")
                }
                Button("Save for someone new") { change(.save) }.buttonStyle(.main).disabled(page.busy)
            }
            if !message.isEmpty { Text(message) }
        }
        .fixedSize(horizontal: false, vertical: true)
        .card()
        .onChange(of: message) { _, value in
            if !value.isEmpty { AccessibilityNotification.Announcement(value).post() }
        }
        .onChange(of: confirm) { move() }
        .onChange(of: page.link) { move() }
    }

    private var message: String { note.isEmpty ? page.note : note }

    private func move() {
        let target: Target = page.gone ? .gone : confirm ? .keep : .delete
        spoken = target
        focus = target
    }

    private func change(_ action: CoachSession.Action) {
        guard !page.busy else { return }
        note = ""
        Task {
            guard !page.busy else { return }
            await game.sessions.send(action, on: page)
            confirm = false
            if page.gone && !page.stored { note = "Could not remove the saved link from this phone." }
        }
    }
}
