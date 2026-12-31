import ARKit
import DuckKit
import SwiftUI

/// The round that was just shown, as a table of time. Everything the picture says is also here in words.
struct TableScreen: View {
    private let table: TableModel
    @State private var turn = -0.55
    @State private var second: Double
    @State private var following: Seat?
    @State private var camera = false
    private static let printed = Bundle.main.resourceURL.flatMap { try? PrintedMap(folder: $0) }
    private var card: PrintedMap? {
        guard ARImageTrackingConfiguration.isSupported, ARWorldTrackingConfiguration.isSupported,
              let card = Self.printed, card.fits(table) else { return nil }
        return card
    }
    private let rows: [String]
    private let solo: Bool
    private let back: () -> Void
    @Environment(\.accessibilityReduceMotion) private var still
    @Environment(\.dynamicTypeSize) private var textSize
    @Environment(\.windowWidth) private var width
    @Environment(\.windowHeight) private var height

    /// It opens in the middle of the open time, where there is the most to see.
    init(table: TableModel, solo: Bool, rows: [String] = [], back: @escaping () -> Void) {
        self.table = table
        self.rows = rows
        self.solo = solo
        self.back = back
        _second = State(initialValue: table.coachWord == nil ? (table.start + table.covered) / 2 : table.start)
    }

    /// On its side the picture has its own column, so it stays when the words scroll. Very large buttons go to the words, or they would push it away.
    private var wide: Bool { width > height && width >= 560 }
    private var status: TableModel.Status { table.replayStatus(at: second) }

    var body: some View {
        Group {
            if camera, let card {
                CardCamera(card: card, table: table, second: second, following: following, onFollow: follow, back: { camera = false }) {
                    details
                }
            } else {
                ordinary
            }
        }
        .background(Look.paleSky.ignoresSafeArea())
        .onAppear { Sides.mayTurn = true }
        .onDisappear { Sides.mayTurn = false }
    }

    private var ordinary: some View {
        HStack(spacing: 0) {
            if wide {
                VStack(spacing: 0) {
                    picture
                    if !textSize.isAccessibilitySize { turns.padding(.bottom, 8) }
                }
                .frame(width: width * 0.55)
            }
            Page(tone: Look.paleSky) {
                heading
                details
            } footer: {
                Button("Back to the arrows", action: back).buttonStyle(.main)
            }
        }
    }

    private var heading: some View {
        VStack(alignment: .leading, spacing: 4) {
            if !camera { Title(text: TableWords.title) }
            if solo {
                Text("\(table.ribbons.count == 5 ? TableWords.all : "You drew every answer.") \(TableWords.guide)")
            } else {
                Text(table.ribbons.isEmpty ? "Nobody answered" : TableWords.guide)
            }
        }
    }

    @ViewBuilder private var details: some View {
        VStack(alignment: .leading, spacing: 8) {
            if !camera && !wide { picture.frame(height: min(width, height * 0.5)).padding(.horizontal, -16) }
            clock
            if camera { heading }
            if !camera, card != nil {
                Button("Show it on the printed card") { camera = true }
                    .buttonStyle(.quiet).foregroundStyle(Look.deepSky)
            }
            Text(TableWords.window(table)).font(.strong)
            if table.timed { Text(TableWords.ring(table)).font(.small) }
            if let line = table.feelLine { Text(line) }
        }
        seats
    }

    private var picture: some View {
        VStack(spacing: 4) {
            TablePicture(table: table, turn: turn, second: second, following: following, onTurn: { turn = TableProjection.limit(turn + $0) }, onFollow: follow)
            MapSource(madeUp: table.world.madeUp)
        }
    }

    private var turns: some View {
        HStack {
            turnButton(TableWords.left, by: -0.35)
            turnButton(TableWords.right, by: 0.35)
        }
        .foregroundStyle(Look.deepSky)
    }

    private func turnButton(_ name: String, by step: Double) -> some View {
        Button(name) { withAnimation(still ? nil : .easeOut(duration: 0.2)) { turn = TableProjection.limit(turn + step) } }
            .buttonStyle(.quiet).frame(maxWidth: .infinity)
    }

    private func follow(_ seat: Seat) { following = following == seat ? nil : seat }

    // MARK: the time

    private var clock: some View {
        let line = textSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading)) : AnyLayout(HStackLayout(spacing: 16))
        return VStack(alignment: .leading, spacing: 4) {
            line {
                Text(TableWords.time(second)).monospacedDigit()
                Text(status.rawValue).foregroundStyle(status == .open ? Look.deepCoral : Look.ink)
            }
            .font(.quote)
            Slider(value: Binding(get: { second }, set: { second = ($0 * 100).rounded() / 100 }), in: 0...table.end)
                .frame(minHeight: 48)
                .accessibilityLabel("Time")
                .accessibilityValue(TableWords.spoken(table, at: second, following: following))
                .accessibilityAdjustableAction { way in
                    // One second at a time, on whole seconds.
                    let next = way == .increment ? second.rounded(.down) + 1 : second.rounded(.up) - 1
                    second = min(max(next, 0), table.end)
                }
            if !camera && (!wide || textSize.isAccessibilitySize) { turns }
            // The longest of these lines always has its room, at every text size, so nothing jumps when a seat is chosen.
            ZStack(alignment: .topLeading) {
                ForEach(table.ribbons, id: \.id) { ribbon in
                    Text("Following seat \(ribbon.id.rawValue). \(TableWords.position(of: ribbon, at: second, in: table.world))")
                        .opacity(ribbon.id == following ? 1 : 0).accessibilityHidden(ribbon.id != following)
                }
            }
            .font(.strong)
        }
    }

    // MARK: the seats

    private var seats: some View {
        VStack(alignment: .leading, spacing: 4) {
            ForEach(Seat.allCases, id: \.self) { seat in
                if let ribbon = table.ribbon(of: seat) {
                    Toggle(isOn: Binding(get: { following == seat }, set: { _ in follow(seat) })) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Seat \(seat.rawValue). \(TableWords.position(of: ribbon, at: second, in: table.world))").font(.strong).foregroundStyle(Look.deepSky)
                            Text(TableWords.facts(of: ribbon)).font(.small)
                            if let ability = TableWords.ability(of: ribbon, close: !table.timed) { Text(ability).font(.small) }
                        }
                    }
                    .toggleStyle(FollowStyle())
                    .accessibilityHint(TableWords.follow, isEnabled: following != seat)
                } else {
                    let index = seat.rawValue - 1
                    Text(rows.indices.contains(index) ? rows[index] : "Seat \(seat.rawValue). \(TableWords.missing)")
                        .padding(.horizontal, 12).padding(.vertical, 8)
                }
            }
        }
        .card(padding: 8)
    }
}

/// A row that stays marked while we follow its seat.
private struct FollowStyle: ToggleStyle {
    @Environment(\.dynamicTypeSize) private var textSize

    func makeBody(configuration: Configuration) -> some View {
        // Beside very large words the eye takes so much room that a word breaks in the middle.
        let line = textSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8)) : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: 8))
        Button { configuration.isOn.toggle() } label: {
            line {
                configuration.label.multilineTextAlignment(.leading)
                Spacer(minLength: 0)
                Image(systemName: configuration.isOn ? "eye.fill" : "eye").foregroundStyle(Look.deepSky).accessibilityHidden(true)
            }
            .padding(.horizontal, 12).padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: 48, alignment: .leading)
            .background(configuration.isOn ? Look.paleSun : .white, in: .rect(cornerRadius: 12))
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(.isToggle)
    }
}
