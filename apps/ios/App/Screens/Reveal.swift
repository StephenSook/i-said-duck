import DuckKit
import SwiftUI

struct Reveal: View {
    let now: Shown
    let before: Shown?
    @Environment(Game.self) private var game
    @Environment(\.accessibilityReduceMotion) private var still
    @Environment(\.dynamicTypeSize) private var textSize
    @State private var drawn = 0.0

    var body: some View {
        Page(tone: Look.paleSky) {
            RevealBoard(now: now.reveal, drawn: drawn) {
                let side = textSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading)) : AnyLayout(HStackLayout(spacing: 24))
                side {
                    Button(TableWords.open) { game.open(.table) }
                    if before == nil {
                        Button("Finish with these words") { game.open(.lastLine) }
                    } else if game.room.canChangeWords {
                        Button(Sentences.again) { game.act { room throws(Refusal) in try room.next() } }
                    } else {
                        Button("Put both side by side") { game.open(.compare) }
                    }
                }
                .buttonStyle(.quiet)
            }
        } footer: {
            if !game.room.canChangeWords {
                Button(Sentences.lastLine) { game.open(.lastLine) }.buttonStyle(.main)
            } else if before == nil {
                Button("Change the words") { game.act { room throws(Refusal) in try room.next() } }.buttonStyle(.main)
            } else {
                Button("Put both side by side") { game.open(.compare) }.buttonStyle(.main)
            }
        }
        .sensoryFeedback(.impact(weight: .light), trigger: drawn)
        .onAppear {
            if still { drawn = 1 } else { withAnimation(.easeOut(duration: 0.6).delay(0.25)) { drawn = 1 } }
        }
    }
}

struct RevealBoard<Actions: View>: View {
    let now: RevealFacts
    var drawn = 1.0
    var me: Seat?
    var reasons: [LiveShown.Why] = []
    @ViewBuilder let actions: Actions

    var body: some View {
        Title(text: now.title)
        SideBySide(share: 0.62) {
            VStack(alignment: .leading, spacing: 12) {
                ShownMap(shown: now, me: me, drawn: drawn)
                Text("\"\(me == nil ? now.round.wording : readable(now.round.wording))\"").font(.strong)
            }
            .card()
            .lookedOverByAll()
        } right: {
            VStack(alignment: .leading, spacing: 8) {
                if me == nil && now.missing.isEmpty { Tag(TableWords.all) }
                else { Text(now.groupLine(alone: me == nil)).font(.small) }
                if !now.arrows.isEmpty {
                    Text(now.spotLine).font(.strong)
                    Text(now.goalLine).font(.quote)
                }
                ArrowTable(arrows: now.arrows, missing: now.missingLine)
                if !now.arrows.isEmpty { Text(now.hopedLine).font(.small) }
                if !reasons.isEmpty { Text(Sentences.playersSaid).font(.strong) }
                ForEach(reasons, id: \.seat) { choice in
                    let why = choice.reason.basis == .took ? "I took it this way" : "I chose this"
                    Text("Seat \(choice.seat.rawValue), \"\(readable(choice.reason.word))\". \(why).")
                }
            }.card()
            actions
        }
    }
}

struct ShownMap: View {
    let shown: RevealFacts
    var me: Seat?
    var drawn = 1.0
    @Environment(Game.self) private var game

    var body: some View {
        MapPicture(
            world: game.content.world, scene: shown.round.scene, spot: shown.round.notes.spot, spotWord: shown.spotWord,
            me: me, arrows: shown.arrows.map {
                MapArrow(seat: $0.seat, path: $0.path, stamp: $0.stamp, second: $0.hold ? nil : $0.thereAt,
                         mine: $0.seat == me, hold: $0.hold)
            }, missing: shown.missing, drawn: drawn, revealed: true
        )
        .accessibilityElement()
        .accessibilityLabel(readable(shown.spoken))
        .accessibilityAddTraits(.isImage)
    }
}

/// The same facts as the picture, for large text and for the screen reader.
struct ArrowTable: View {
    let arrows: [Shown.Arrow]
    let missing: String?
    @Environment(\.dynamicTypeSize) private var textSize

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            ForEach(arrows) { arrow in
                let layout = textSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading)) : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: 12))
                layout {
                    Text("Seat \(arrow.seat.rawValue)").font(.strong)
                    Text("near \(arrow.endsNear)\(arrow.stamp.map { ", \(readable($0.ability.lowercased()))" } ?? "")")
                    if !textSize.isAccessibilitySize { Spacer(minLength: 0) }
                    Text(arrow.hold ? Sentences.stays : "at \(arrow.thereAt.whole) s").font(.strong).monospacedDigit()
                }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(readable(arrow.spoken))
            }
            if let missing { Text(missing) }
        }
    }
}
