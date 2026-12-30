import DuckKit
import SwiftUI

struct ChangeWords: View {
    let before: Shown
    @Environment(Game.self) private var game
    @Environment(\.dynamicTypeSize) private var textSize
    @State private var sentence: String
    @State private var edited: Bool
    @State private var goals: [Goal]

    init(before: Shown, goals: [Goal], draft: String?) {
        self.before = before
        _goals = State(initialValue: goals)
        _sentence = State(initialValue: draft ?? before.rewords.initial)
        _edited = State(initialValue: draft != nil || before.rewords.when == nil)
    }

    var body: some View {
        Page(tone: Look.paleSky, maxWidth: 760) {
            Button("Back to the arrows") { game.act { $0.cancelRewrite() } }.buttonStyle(.quiet)
            CoachTitle(lines: ["Change", "the words"]) {
                VStack(alignment: .leading, spacing: 12) {
                    Text("You said: \"\(before.round.wording)\"")
                    let examples = before.rewords
                    if let first = examples.who.first {
                        let selected = examples.who.first { $0.words == sentence }
                        choice("Say who", selected?.words ?? first.words, showWords: false)
                        Choice(name: "Seat to name", value: selected.map { "Seat \($0.seat.rawValue)" } ?? "Pick a seat") {
                            ForEach(examples.who, id: \.seat) { option in
                                Button("Seat \(option.seat.rawValue)") {
                                    edited = false
                                    sentence = option.words
                                }
                            }
                        }
                    }
                    if let when = examples.when { choice("Say when", when) }
                    choice("Same words again", before.round.wording)
                    SentenceField(name: Sentences.newSentence, text: Binding(get: { sentence }, set: {
                        edited = true
                        sentence = $0
                    }))
                    Text(whatChanged(in: sentence, since: before.round.wording)).font(.small)
                    Text("Say who. Say when. Say what to do if it changes.").font(.small)
                    GoalChoices(goals: $goals, sentence: sentence)
                }
                .card()
            }
        } footer: {
            Button("Try it on a similar round") {
                game.editedSentence = edited
                game.act { room throws(Refusal) in try room.send(sentence, goals: goals) }
            }.buttonStyle(.main)
        }
        .onChange(of: sentence) { game.edit(sentence, goals: goals) }
        .onChange(of: goals) { game.edit(sentence, goals: goals) }
    }

    private func choice(_ say: String, _ text: String, showWords: Bool = true) -> some View {
        let picked = sentence == text
        let big = textSize.isAccessibilitySize
        let mark = Image(systemName: picked ? "largecircle.fill.circle" : "circle").font(.strong).accessibilityHidden(true)
        return Button {
            edited = text == before.round.wording && game.editedSentence
            sentence = text
        } label: {
            HStack(spacing: 12) {
                if !big { mark }
                VStack(alignment: .leading, spacing: 0) {
                    // With very large text the mark goes above, so that no word has to be split.
                    if big { mark }
                    Text(say).font(.strong)
                    if showWords { Text("\"\(text)\"") }
                }
                .multilineTextAlignment(.leading)
                Spacer(minLength: 0)
            }
            .padding(12)
            .frame(minHeight: 48)
            .background(picked ? Look.paleSun : Look.paper, in: .rect(cornerRadius: 12))
            .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Look.ink, lineWidth: picked ? 3 : 0))
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(picked ? .isSelected : [])
    }
}
