import DuckKit
import SwiftUI

struct Start: View {
    let writing: Room.Writing
    @Environment(Game.self) private var game
    private var sentence: String { game.sentence ?? writing.firstWords }
    @Environment(\.horizontalSizeClass) private var width
    @State private var playing = false
    @State private var recordings: [Recording]? = []
    @State private var tryIt = false
    private enum Target { case play, draw }
    @AccessibilityFocusState private var spoken: Target?
    @FocusState private var focus: Target?

    var body: some View {
        Page(tone: Look.sun) {
            // On a phone all of it is one card. Side by side, the sentence sits next to the map and not under it.
            if width == .regular {
                Title(text: "Same words. Five ways.", size: 48)
                SideBySide {
                    habit.card()
                } right: {
                    words.card().lookedOver(by: nil, wire: true)
                }
            } else {
                CoachTitle(lines: ["Same words.", "Five", "ways."], size: 48, wire: true) {
                    VStack(alignment: .leading, spacing: 12) {
                        habit
                        words
                    }
                    .card()
                }
            }
            VStack(alignment: .leading, spacing: 4) {
                if game.sentence == nil { Button("Use my words") { game.edit(sentence) } }
                Button("Play with no internet") {
                    game.hosting = true
                    game.joining = true
                }
                if !game.site.origin.isEmpty { OnlineHostButton() }
            }.buttonStyle(.quiet)
            RecordingChoices(runs: recordings)
        } footer: {
            VStack(spacing: 0) {
                Button("Draw what you would do") {
                    game.editedSentence = game.sentence != nil
                    game.act { room throws(Refusal) in try room.send(sentence) }
                }.buttonStyle(.main)
                    .focused($focus, equals: .draw)
                    .accessibilityFocused($spoken, equals: .draw)
                // The example and the way into a room stand here, so nobody has to scroll to find them.
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 24) { others }
                    VStack(spacing: 0) { others }
                }
                .buttonStyle(.quiet)
            }
        }
        .task(id: writing.scene.id) {
            recordings = []
            if writing.scene.id == game.content.scenes.first?.scene.id {
                recordings = try? Recording.list(game.content, recordingFile("recordings"), released: try? recordingFile("released"))
            }
        }
        .sheet(isPresented: $playing, onDismiss: {
            focus = tryIt ? .draw : .play
            spoken = tryIt ? .draw : .play
        }) {
            ExampleSheet {
                tryIt = $0
                playing = false
            }
            .presentationSizing(.page)
        }
    }

    @ViewBuilder private var others: some View {
        if game.sentence == nil && writing.scene.id == game.content.scenes.first?.scene.id {
            Button("Play the example") { tryIt = false; playing = true }
                .focused($focus, equals: .play)
                .accessibilityFocused($spoken, equals: .play)
        }
        Button(game.site.canJoin ? "Join a room" : "Join with no internet") { game.joining = true }
    }

    private var habit: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(Sentences.intro)
            let map = game.room.content
            if game.content.examples.count > 1 {
                Choice(name: "Map", value: map.world.name.capitalized) {
                    ForEach(game.content.examples, id: \.world.name) { item in
                        Button(item.world.name.capitalized) {
                            if item.world.name != map.world.name { game.startAgain(Room(content: item)) }
                        }
                    }
                }
            }
            PairChoice(map: map, choices: map.choices(), selected: writing.opening) { id in
                if let room = Room(content: map, sceneID: id) { game.startAgain(room) }
            }
            MapPicture(world: game.room.content.world, scene: writing.scene, spot: writing.notes.spot, spotWord: writing.opening.openingRing)
                .accessibilityElement()
                .accessibilityLabel("Map of \(game.room.content.world.name). \(writing.opening.openingRing). They set up at \(game.room.content.world.nearestPlace(to: writing.notes.middle)).")
                .accessibilityAddTraits(.isImage)
            VStack(alignment: .leading, spacing: 0) {
                Text(writing.notes.text)
                if writing.goals == [writing.opening.goal] { Text(writing.opening.why) }
                Text(writing.notes.early.dates).font(.small)
                if let estimate = writing.estimate { Text(estimate).font(.small) }
            }
            .accessibilityElement(children: .combine)
        }
    }

    private var words: some View {
        VStack(alignment: .leading, spacing: 12) {
            if game.sentence != nil {
                SentenceField(name: "Your sentence", text: Binding(get: { sentence }, set: { game.edit($0) }))
                GoalChoices(goals: Binding(get: { writing.goals }, set: { game.edit(sentence, goals: $0) }), sentence: sentence)
            } else {
                Text("The coach says: \"\(sentence)\"").font(.quote)
                if let refusal = game.refusal { Fault(why: refusal.why, fix: refusal.fix) }
            }
        }
    }
}

struct PairChoice: View {
    let map: Content
    let choices: [SceneRecord]
    let selected: Opening
    let pick: (String) -> Void

    var body: some View {
        if choices.count > 1 {
            Choice(name: selected.place == nil ? "Opponent" : "Way in", value: selected.label) {
                ForEach(choices, id: \.scene.id) { record in
                    let option = map.opening(record.scene.id)
                    Button(option.label) {
                        if option.first != selected.first { pick(record.scene.id) }
                    }
                }
            }
        }
    }
}

struct GoalChoices: View {
    @Binding var goals: [Goal]
    let sentence: String
    var practice = true
    @Environment(Game.self) private var game

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(Sentences.goals).font(.strong).accessibilityAddTraits(.isHeader)
            ForEach(Goal.allCases, id: \.self) { goal in
                Toggle(goal.rawValue, isOn: Binding(
                    get: { goals.contains(goal) },
                    set: { on in
                        goals = Goal.allCases.filter { $0 == goal ? on : goals.contains($0) }
                    }
                ))
                .toggleStyle(CheckStyle())
            }
            if goals.isEmpty { Text("Choose at least one answer.").font(.strong) }
            if practice, let refusal = game.refusal { Fault(why: refusal.why, fix: refusal.fix) }
        }
        .onChange(of: goals) { if practice { game.forgetRefusal() } }
        .onChange(of: sentence) { if practice { game.forgetRefusal() } }
    }
}

/// The same field as the lists, filled when it is on.
struct CheckStyle: ToggleStyle {
    @Environment(\.dynamicTypeSize) private var textSize

    func makeBody(configuration: Configuration) -> some View {
        Button { configuration.isOn.toggle() } label: {
            let layout = textSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading)) : AnyLayout(HStackLayout(spacing: 8))
            layout {
                Image(systemName: configuration.isOn ? "checkmark.circle.fill" : "circle").accessibilityHidden(true)
                configuration.label.fixedSize(horizontal: false, vertical: true)
                    .multilineTextAlignment(.leading)
            }
            .font(.strong)
            .foregroundStyle(configuration.isOn ? .white : Look.ink)
            .padding(.horizontal, 12).padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: 48, alignment: .leading)
            .background(configuration.isOn ? Look.ink : .white, in: .rect(cornerRadius: 12))
            .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Look.ink, lineWidth: 2))
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(.isToggle)
    }
}

/// Return closes the keyboard.
struct SentenceField: View {
    let name: String
    @Binding var text: String
    var field = ""
    var focus: FocusState<String?>.Binding? = nil
    @State private var voice = Dictation()
    @FocusState private var typing: String?
    @Environment(\.dynamicTypeSize) private var textSize

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            let canSpeak = field.isEmpty && (voice.listening || voice.available)
            HStack(spacing: 8) {
                Text(name).font(.strong).accessibilityHidden(true)
                if canSpeak { SaySentence(text: $text, voice: voice) }
            }
            // The name stands above the box, so an empty box does not show it again in pale grey.
            TextField("", text: Binding(get: { text }, set: {
                if voice.listening { voice.stop() }
                text = $0
            }), axis: .vertical)
                .focused(focus ?? $typing, equals: field)
                .submitLabel(.done)
                .textFieldStyle(.plain)
                .accessibilityLabel(name)
                // iOS keeps the old height when the text size goes back down, so the field is made again.
                .id(textSize)
                .padding(12)
                .frame(minHeight: 48)
                .background(.white, in: .rect(cornerRadius: 12))
                .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Look.ink, lineWidth: 2))
                .onChange(of: text) { _, new in
                    if new.contains(where: \.isNewline) {
                        text = Sentences.singleLine(new)
                        (focus ?? $typing).wrappedValue = nil
                    }
                }
            if voice.failed {
                Text("Could not use your voice. Type instead.").font(.small)
            } else if canSpeak {
                Text(voice.quiet ? Sentences.noWordsYet : "Your voice stays on this phone.").font(.small)
            }
        }
    }
}

private struct OnlineHostButton: View {
    @Environment(Game.self) private var game
    @State private var previous: CoachTicket?
    @State private var saved = false
    @State private var choose = false
    @State private var opening = false
    @State private var fault: Refusal?

    var body: some View {
        Button(opening ? "Opening room" : "Coach a room online") {
            fault = nil
            do {
                previous = try RoomLine.previousCoach(site: game.site, sessions: game.sessions)
                if previous == nil { opening = true } else { choose = true }
            } catch {
                fault = Refusal(why: "Could not read your room.", fix: "Try again or use Forget rooms.")
            }
        }
        .disabled(opening)
        .sheet(isPresented: $saved) { SavedSessionList(sessions: game.sessions) }
        .confirmationDialog("You have an online room.", isPresented: $choose, titleVisibility: .visible) {
            if let previous { Button("Return to room") { enter(previous) } }
            Button("Replace with a new room", role: .destructive) { opening = true }
        }
        .task(id: opening) {
            guard opening else { return }
            defer { opening = false }
            do {
                let ticket = try await CoachTicket.open(at: game.site)
                if !Task.isCancelled && !game.joining { enter(ticket) }
            } catch let error as Refusal { fault = error }
            catch { fault = Refusal(why: "Could not open the room.", fix: "Check your connection and try again.") }
        }
        if let fault { Fault(why: fault.why, fix: fault.fix) }
        if game.sessions.unreadable { Text("Could not read your saved sessions.") }
        if game.sessions.hasSessions {
            Button("Saved sessions") { saved = true }
        }
    }

    private func enter(_ ticket: CoachTicket) {
        game.line = RoomLine(coach: ticket, saved: game.saved, content: game.content, sessions: game.sessions)
        game.joining = true
        previous = nil
    }
}
