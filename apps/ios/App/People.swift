import DuckKit
import SwiftUI

// The coach and the five players. The drawings come from tools/art, the same place as on the website.
// They only keep the words company, so VoiceOver never hears about them.

/// One drawing. `box` is its frame, so it can be larger than the place it stands in.
struct Drawn: View {
    let name: String
    init(_ name: String) { self.name = name }
    var body: some View { Image(decorative: name).resizable() }
}

/// The coach looks over the top edge of a card. The frame is 650 by 250 and its bottom is the edge. Her fingers reach 44 further.
/// With `wire` she holds up the one that ends in five plugs.
private struct Coach: View {
    let wide: CGFloat
    var wire = false

    var body: some View {
        ZStack(alignment: .top) {
            Drawn("coach_peek").frame(width: wide, height: wide * 250 / 650)
            if wire { Drawn("coach_wire").frame(width: wide, height: wide * 250 / 650) }
            Drawn("coach_hand").frame(width: wide, height: wide * 294 / 650)
        }
        .frame(width: wide, height: wide * 250 / 650, alignment: .top)
    }
}

/// One of the five looks over the top edge of a card. The frame is 580 by 438, down to the edge. The hands reach 70 further.
private struct Leaning: View {
    let name: String
    let tall: CGFloat
    var full: CGFloat = 438

    var body: some View {
        Drawn(name).frame(width: tall * 580 / 438, height: tall * full / 438)
            .frame(minWidth: 0, maxWidth: .infinity).frame(height: tall, alignment: .top)
    }
}

/// A title in the given lines on a page with a card below it, and the coach beside the last lines.
/// With very large text she leaves, and the title is an ordinary one.
struct CoachTitle<Card: View>: View {
    let lines: [String]
    var size: CGFloat = 40
    var wire = false
    @ViewBuilder let card: Card
    @Environment(\.dynamicTypeSize) private var textSize
    /// The rest of the width is for the shortest line of a title.
    @ScaledMetric(relativeTo: .largeTitle) private var words: CGFloat = 130

    var body: some View {
        if textSize.isAccessibilitySize {
            Title(text: lines.joined(separator: " "), size: size)
            card
        } else {
            VStack(alignment: .leading, spacing: 0) {
                Title(text: lines.joined(separator: " "), size: size, shown: lines.joined(separator: "\n"))
                    .padding(.bottom, 12)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .overlay(alignment: .bottomTrailing) {
                        GeometryReader { box in
                            Coach(wide: min(244, max(0, box.size.width - words)), wire: wire)
                                .frame(width: box.size.width - 4, height: box.size.height, alignment: .bottomTrailing)
                        }
                    }
                    // Her fingers lie on the card.
                    .zIndex(1)
                card
            }
        }
    }
}

extension View {
    /// All five look over the top edge of this card. One of them brought the duck.
    func lookedOverByAll() -> some View { LookedOver(card: self) { Crowd() } }

    /// The player who has the job looks over this card. When nobody has it, the coach does.
    func lookedOver(by seat: Seat?, wire: Bool = false) -> some View {
        LookedOver(card: self) {
            if let seat {
                let n = seat.rawValue
                ZStack {
                    // This page has the colour of one of the jumpers.
                    Leaning(name: n == 3 ? "lean_3_night" : "lean_\(n)", tall: 92)
                    Leaning(name: "hold_\(n)", tall: 92, full: 508)
                }
                .frame(width: 110).padding(.trailing, 12).frame(maxWidth: .infinity, alignment: .trailing)
            } else {
                Coach(wide: 239, wire: wire).padding(.trailing, 4).frame(maxWidth: .infinity, alignment: .trailing)
            }
        }
    }
}

private struct LookedOver<Card: View, Who: View>: View {
    let card: Card
    @ViewBuilder let who: Who
    @Environment(\.dynamicTypeSize) private var textSize

    var body: some View {
        VStack(spacing: 0) {
            // Their fingers lie on the card.
            if !textSize.isAccessibilitySize { who.zIndex(1) }
            card
        }
    }
}

private struct Crowd: View {
    @State private var width: CGFloat = 0

    var body: some View {
        let tall = min(92, width * 0.235)
        ZStack {
            HStack(spacing: 0) { ForEach(1..<6) { Leaning(name: "lean_\($0)", tall: tall) } }
            HStack(spacing: 0) { ForEach(1..<6) { Leaning(name: "hold_\($0)", tall: tall, full: 508) } }
        }
        .padding(.horizontal, 12)
        .frame(maxWidth: .infinity)
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
    }
}

/// A small round picture beside a seat number.
struct Head: View {
    let seat: Seat
    var body: some View { Drawn("head_\(seat.rawValue)").frame(width: 44, height: 44).background(Look.paleSky).clipShape(.circle) }
}
