import DuckKit
import SwiftUI

struct Start: View {
    let writing: Room.Writing
    @Environment(Game.self) private var game
    @State private var sentence = Sentences.first
    @State private var editing = false
    #if DEBUG
    @State private var joining = JoinRoom.testLink != nil
    #else
    @State private var joining = false
    #endif
    @State private var goals: [Goal]
    @Environment(\.horizontalSizeClass) private var width

    init(writing: Room.Writing) {
        self.writing = writing
        _goals = State(initialValue: writing.goals)
    }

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
        } footer: {
            VStack(spacing: 0) {
                if !editing { Button("Join a room") { joining = true }.buttonStyle(.quiet) }
                Button("Draw what you would do") { game.act { room throws(Refusal) in try room.send(sentence, goals: goals) } }.buttonStyle(.main)
            }
        }
        .fullScreenCover(isPresented: $joining) { JoinRoom().font(.body17).foregroundStyle(Look.ink).tint(Look.ink) }
    }

    private var habit: some View {
        VStack(alignment: .leading, spacing: 12) {
            MapPicture(world: game.content.world, scene: writing.scene, spot: writing.notes.spot, spotWord: writing.notes.early.share)
                .accessibilityElement()
                .accessibilityLabel("Map of \(game.content.world.name). They set up at \(game.content.world.nearestPlace(to: writing.notes.spot.middle)).")
                .accessibilityAddTraits(.isImage)
            VStack(alignment: .leading, spacing: 0) {
                Text(writing.notes.text)
                Text(writing.notes.early.dates).font(.small)
            }
            .accessibilityElement()
            .accessibilityLabel("\(writing.notes.text) \(writing.notes.early.dates)")
        }
    }

    private var words: some View {
        VStack(alignment: .leading, spacing: 12) {
            if editing {
                SentenceField(name: "Your sentence", text: $sentence)
                GoalChoices(goals: $goals, sentence: sentence)
            } else {
                Text("The coach says: \"\(sentence)\"").font(.quote)
                Button("Use my words") { editing = true }.buttonStyle(.quiet).foregroundStyle(Look.deepSky)
                if let refusal = game.refusal { Fault(why: refusal.why, fix: refusal.fix) }
            }
        }
    }
}

struct GoalChoices: View {
    @Binding var goals: [Goal]
    let sentence: String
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
            if let refusal = game.refusal { Fault(why: refusal.why, fix: refusal.fix) }
        }
        .onChange(of: goals) { game.forgetRefusal() }
        .onChange(of: sentence) { game.forgetRefusal() }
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
    @FocusState private var typing: Bool
    @Environment(\.dynamicTypeSize) private var textSize

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(name).font(.strong).accessibilityHidden(true)
            TextField(name, text: $text, axis: .vertical)
                .focused($typing)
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
                        text = new.filter { !$0.isNewline }
                        typing = false
                    }
                }
        }
    }
}

extension [Point] {
    var middle: Point { Point(x: map(\.x).reduce(0, +) / Double(count), y: map(\.y).reduce(0, +) / Double(count)) }
}
