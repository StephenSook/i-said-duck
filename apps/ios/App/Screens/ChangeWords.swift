import DuckKit
import SwiftUI

struct ChangeWords: View {
    let before: Shown
    @Environment(Game.self) private var game
    @Environment(\.dynamicTypeSize) private var textSize
    @State private var sentence: String
    @State private var goals: [Goal]

    init(before: Shown, goals: [Goal]) {
        self.before = before
        _goals = State(initialValue: goals)
        let old = before.round.wording
        _sentence = State(initialValue: old == Sentences.first ? Sentences.rewords[0].text : old)
    }

    var body: some View {
        Page(tone: Look.paleSky, maxWidth: 760) {
            CoachTitle(lines: ["Change", "the words"]) {
                VStack(alignment: .leading, spacing: 12) {
                    Text("You said: \"\(before.round.wording)\"")
                    let examples = before.round.wording == Sentences.first ? Sentences.rewords : []
                    ForEach(examples + [(say: "Same words again", text: before.round.wording)], id: \.say) { option in
                        choice(option.say, option.text)
                    }
                    SentenceField(name: Sentences.newSentence, text: $sentence)
                    Text(whatChanged(in: sentence, since: before.round.wording)).font(.small)
                    Text("Say who. Say when. Say what to do if it changes.").font(.small)
                    GoalChoices(goals: $goals, sentence: sentence)
                }
                .card()
            }
        } footer: {
            Button("Try it on a similar round") { game.act { room throws(Refusal) in try room.send(sentence, goals: goals) } }.buttonStyle(.main)
        }
    }

    private func choice(_ say: String, _ text: String) -> some View {
        let picked = sentence == text
        let big = textSize.isAccessibilitySize
        let mark = Image(systemName: picked ? "largecircle.fill.circle" : "circle").font(.strong).accessibilityHidden(true)
        return Button { sentence = text } label: {
            HStack(spacing: 12) {
                if !big { mark }
                VStack(alignment: .leading, spacing: 0) {
                    // With very large text the mark goes above, so that no word has to be split.
                    if big { mark }
                    Text(say).font(.strong)
                    Text("\"\(text)\"")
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
