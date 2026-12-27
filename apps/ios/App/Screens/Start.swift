import DuckKit
import SwiftUI

struct Start: View {
    let writing: Room.Writing
    @Environment(Game.self) private var game
    @State private var sentence = Sentences.first
    @State private var editing = false
    @Environment(\.horizontalSizeClass) private var width

    var body: some View {
        Page(tone: Look.sun) {
            Title(text: "Same words. Five ways.", size: 48)
            // On a phone all of it is one card. Side by side, the sentence sits next to the map and not under it.
            if width == .regular {
                SideBySide {
                    habit.card()
                } right: {
                    words.card()
                    When(twoColumns: true) { CoachAndFive() }
                }
            } else {
                VStack(alignment: .leading, spacing: 12) {
                    habit
                    words
                }
                .card()
            }
        } footer: {
            Button("Draw what you would do") { game.act { room throws(Refusal) in try room.send(sentence) } }.buttonStyle(.main)
        }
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
            .accessibilityElement(children: .combine)
        }
    }

    private var words: some View {
        VStack(alignment: .leading, spacing: 12) {
            if editing {
                SentenceField(name: "Your sentence", text: $sentence)
            } else {
                Text("The coach says: \"\(sentence)\"").font(.quote)
                Button("Use my words") { editing = true }.buttonStyle(.quiet).foregroundStyle(Look.deepSky)
            }
            if let refusal = game.refusal { Fault(why: refusal.why, fix: refusal.fix) }
        }
    }
}

/// The website's own drawing. Its background is the same yellow as the page.
struct CoachAndFive: View {
    @Environment(\.twoColumns) private var twoColumns

    var body: some View {
        if let path = Bundle.main.path(forResource: "coach-and-five", ofType: "webp"), let picture = UIImage(contentsOfFile: path) {
            Image(uiImage: picture).resizable().scaledToFit().frame(maxWidth: 480, maxHeight: twoColumns ? 300 : 460, alignment: .leading).accessibilityHidden(true)
        }
    }
}

/// One sentence, up to 200 letters. Return closes the keyboard.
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
