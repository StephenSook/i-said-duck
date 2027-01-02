import DuckKit
import SwiftUI

enum Look {
    static let ink = Color(hex: 0x0A1A33)
    static let paper = Color(hex: 0xF4F1E6)
    static let sun = Color(hex: 0xFFC93C)
    static let paleSun = Color(hex: 0xFFF1BF)
    static let deepSky = Color(hex: 0x0067B8)
    static let paleSky = Color(hex: 0xD3F1FF)
    static let deepCoral = Color(hex: 0xC2321A)
    static let paleCoral = Color(hex: 0xFBE3DD)
    static let night = Color(hex: 0x2B2A7C)
    static let wall = Color(hex: 0xD9D3BD)
    static let quietText = Color(hex: 0x5F5C48)
    /// A main button that is off, in the website's colours.
    static let off = Color(hex: 0xCFD3DC)
    static let offText = Color(hex: 0x46506A)
}

extension Color {
    init(hex: UInt32) {
        self.init(.sRGB, red: Double(hex >> 16 & 0xFF) / 255, green: Double(hex >> 8 & 0xFF) / 255, blue: Double(hex & 0xFF) / 255)
    }
}

/// Every size here grows with the person's own text size.
extension Font {
    static let body17 = custom("Nunito-SemiBold", size: 17, relativeTo: .body)
    static let small = custom("Nunito-SemiBold", size: 15, relativeTo: .subheadline)
    static let strong = custom("Nunito-ExtraBold", size: 17, relativeTo: .body)
    static let button = custom("Nunito-Black", size: 18, relativeTo: .body)
    static let tag = custom("Nunito-Black", size: 14, relativeTo: .subheadline)
    static let quote = custom("Nunito-Black", size: 22, relativeTo: .title2)
    static func title(_ size: CGFloat) -> Font { custom("DuckTitle-Tall", size: size, relativeTo: .largeTitle) }
}

/// Giant rounded capitals. The screen reader gets the plain words.
struct Title: View {
    let text: String
    var size: CGFloat = 40
    /// The same text, cut into lines.
    var shown: String?
    @Environment(\.horizontalSizeClass) private var width

    var body: some View {
        Text((shown ?? text).uppercased())
            .font(.title(width == .regular ? size * 1.5 : size))
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityLabel(text)
            .accessibilityAddTraits(.isHeader)
    }
}

/// The widest a page gets, however wide the window is.
let pageWidth: CGFloat = 1180

enum PracticeAction { case joinRoom, startOver }

/// A coloured page: the header, what is on it, and one main button that is always on screen.
struct Page<Main: View, Footer: View>: View {
    let tone: Color
    var maxWidth = pageWidth
    /// Everybody stands behind the button, when that leaves enough room for the words.
    var five = false
    var waitingForRoom = false
    var refusalTarget: String? = nil
    /// What just opened. It moves into sight by itself.
    var opened: String? = nil
    /// What a live room or a room with no internet refused. A practice round keeps its own in `game`.
    var refused: Refusal? = nil
    @ViewBuilder let main: Main
    @ViewBuilder let footer: Footer
    @State private var about = false
    @State private var awake = false
    @State private var place = ScrollPosition()
    @Environment(Game.self) private var game
    @Environment(RoomLine.self) private var live: RoomLine?
    @Environment(RoomActivityControl.self) private var activity: RoomActivityControl?
    @Environment(\.nearbyBar) private var nearbyBar
    @Environment(\.startOver) private var startOver
    @Environment(\.dynamicTypeSize) private var textSize
    @Environment(\.windowWidth) private var window
    @Environment(\.windowHeight) private var windowHeight
    @Environment(\.windowBottom) private var windowBottom
    @ScaledMetric(relativeTo: .body) private var words: CGFloat = 275

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                // At large sizes the room controls scroll with the page, like the main button.
                if textSize.isAccessibilitySize, let live {
                    LiveBar(line: live).foregroundStyle(tone == Look.night ? .white : Look.ink)
                }
                if let nearbyBar {
                    if textSize.isAccessibilitySize || windowHeight < 480 {
                        nearbyBar.notice.foregroundStyle(tone == Look.night ? .white : Look.ink)
                    }
                    nearbyBar.foregroundStyle(tone == Look.night ? .white : Look.ink)
                }
                header
                main
                RoomButtons(waiting: waitingForRoom).foregroundStyle(tone == Look.night ? .white : Look.ink)
                if let startOver {
                    Button("Join a room") { startOver(.joinRoom) }.buttonStyle(.quiet).foregroundStyle(tone == Look.night ? .white : Look.ink)
                    Button("Start over") { startOver(.startOver) }.buttonStyle(.quiet).foregroundStyle(tone == Look.night ? .white : Look.ink)
                }
                if textSize.isAccessibilitySize { bottom }
            }
            .frame(maxWidth: maxWidth, alignment: .leading)
            .padding(.horizontal, 16)
            .padding(.bottom, 24)
            .frame(maxWidth: .infinity)
        }
        .scrollBounceBehavior(.basedOnSize)
        .scrollPosition($place)
        .onChange(of: opened) { _, id in
            guard let id else { return }
            Task { place.scrollTo(id: id, anchor: .center) }
        }
        .onChange(of: refused ?? game.refusal) { _, refusal in
            guard refusal != nil else { return }
            if let refusalTarget { place.scrollTo(id: refusalTarget, anchor: .center) }
            else if textSize.isAccessibilitySize { place.scrollTo(edge: .bottom) }
        }
        .safeAreaInset(edge: .top, spacing: 0) {
            // A plain strip behind the clock, so text that scrolls up does not run into it.
            if let nearbyBar, !textSize.isAccessibilitySize, windowHeight >= 480 {
                nearbyBar.notice
                    .foregroundStyle(tone == Look.night ? .white : Look.ink)
                    .frame(maxWidth: maxWidth, alignment: .leading)
                    .padding(.horizontal, 16).padding(.vertical, 4)
                    .frame(maxWidth: .infinity).background(tone)
            } else {
                Color.clear.frame(height: 0).background(tone, ignoresSafeAreaEdges: .top)
            }
        }
        .safeAreaInset(edge: .bottom, spacing: 0) {
            // With very large text the button would fill half the screen, so it goes after the page instead.
            if !textSize.isAccessibilitySize {
                bottom
                    .frame(maxWidth: maxWidth, alignment: .leading)
                    .padding(.vertical, 8)
                    .frame(height: rowOfFive?.tall, alignment: .bottom)
                    .background(alignment: .topLeading) {
                        // The frame is 1540 wide. A phone shows the middle 1316 of it, and a larger screen the outer arms too.
                        if let width = rowOfFive?.width {
                            Drawn("five").frame(width: width * 1540 / 1316, height: width * 1080 / 1316)
                                .offset(x: -width * 112 / 1316 - (width == window ? 16 : 0))
                        }
                    }
                    .padding(.horizontal, 16)
                    .frame(maxWidth: .infinity)
                    .background(tone)
            }
        }
        .background(tone.ignoresSafeArea())
        .task {
            try? await Task.sleep(for: .milliseconds(400))
            awake = true
        }
        .transformPreference(RoomCovered.self) { if about { $0 = true } }
        .sheet(isPresented: $about) { About().presentationSizing(.page) }
    }

    /// The row ends at the end of the screen, not above the system's own bar. With less room it stands lower, down to the shoulders.
    private var rowOfFive: (width: CGFloat, tall: CGFloat)? {
        let width = min(window, 520), height = width * 1080 / 1316
        let tall = min(height - windowBottom, windowHeight - words)
        return five && tall + windowBottom >= height * 0.7 ? (width, tall) : nil
    }

    /// The next page has its button in the same place. Waiting a moment stops a double tap from pressing both.
    private var bottom: some View { footer.allowsHitTesting(awake) }

    private var header: some View {
        let layout = textSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4)) : AnyLayout(HStackLayout(spacing: 8))
        return layout {
            if !textSize.isAccessibilitySize {
                Drawn("duck").frame(width: 40, height: 40)
            }
            if live == nil || live?.maps.madeUp == true { Tag("Made-up round") }
            if !textSize.isAccessibilitySize { Spacer(minLength: 0) }
            Button("About") { about = true }.buttonStyle(.quiet)
                // About is available even when the phone cannot show Lock Screen controls.
                .accessibilityHint(RoomButtons.reminder, isEnabled: !waitingForRoom && activity?.notice != nil && activity?.notice != .opened)
        }
        .foregroundStyle(tone == Look.night ? .white : Look.ink)
    }
}

struct Tag: View {
    let text: String
    init(_ text: String) { self.text = text }
    var body: some View {
        Text(text).font(.tag).foregroundStyle(Look.ink).padding(.horizontal, 12).padding(.vertical, 4)
            .background(Look.paleSun, in: .rect(cornerRadius: 16))
    }
}

/// Small and plain, for things a person may do. It takes the colour of the text around it.
struct QuietButton: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.button).underline().multilineTextAlignment(.leading)
            .frame(minWidth: 48, minHeight: 48).contentShape(.rect)
            .opacity(configuration.isPressed ? 0.6 : 1)
    }
}

/// The one main button on a page.
struct MainButton: ButtonStyle {
    var fill = Look.ink
    var text = Color.white
    @Environment(\.isEnabled) private var on
    @Environment(\.accessibilityReduceMotion) private var still

    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.button).multilineTextAlignment(.center).foregroundStyle(on ? text : Look.offText)
            .padding(.horizontal, 24).padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: 52)
            .background(on ? fill : Look.off, in: .rect(cornerRadius: 26)).contentShape(.rect(cornerRadius: 26))
            .opacity(configuration.isPressed ? 0.85 : 1)
            .scaleEffect(configuration.isPressed && !still ? 0.97 : 1)
            .animation(still ? nil : .easeOut(duration: 0.12), value: configuration.isPressed)
            .frame(maxWidth: 520)
    }
}

extension ButtonStyle where Self == QuietButton { static var quiet: QuietButton { QuietButton() } }
extension ButtonStyle where Self == MainButton {
    static var main: MainButton { MainButton() }
    static var mainOnNight: MainButton { MainButton(fill: Look.sun, text: Look.ink) }
}

extension View {
    func card(padding: CGFloat = 16) -> some View {
        frame(maxWidth: .infinity, alignment: .leading).padding(padding).background(.white, in: .rect(cornerRadius: 24)).foregroundStyle(Look.ink)
    }
}

/// Why something was refused and what to do. It keeps the person's work on screen.
struct Fault: View {
    let why: String
    let fix: String
    var body: some View {
        Text("\(why) \(fix)").font(.strong).foregroundStyle(Look.ink)
            .frame(maxWidth: .infinity, alignment: .leading).padding(12)
            .background(Look.paleCoral, in: .rect(cornerRadius: 12))
    }
}

extension EnvironmentValues {
    /// The width of the window. It is read once at the top, so what is on a page can never change it.
    @Entry var windowWidth: CGFloat = 0
    @Entry var windowHeight: CGFloat = 0
    /// How far the system's own bar reaches up at the bottom.
    @Entry var windowBottom: CGFloat = 0
    /// Inside `SideBySide`: whether there are two columns.
    @Entry var twoColumns = false
    /// Actions on a practice round that is not finished. The first page, the card and every room have their own.
    @Entry var startOver: ((PracticeAction) -> Void)?
    /// Another page lies over the practice. A replay stops then, so a phone in the hand does not tick for nothing.
    @Entry var covered = false
}

/// Two columns when there is room, one above the other when there is not.
struct SideBySide<Left: View, Right: View>: View {
    /// The share of the width for the left column.
    var share: CGFloat = 0.6
    @ViewBuilder let left: Left
    @ViewBuilder let right: Right
    @Environment(\.dynamicTypeSize) private var textSize
    @Environment(\.windowWidth) private var window

    var body: some View {
        let width = min(window - 32, pageWidth)
        let two = width >= 900 && !textSize.isAccessibilitySize
        let layout = two ? AnyLayout(HStackLayout(alignment: .top, spacing: 24)) : AnyLayout(VStackLayout(alignment: .leading, spacing: 16))
        layout {
            VStack(alignment: .leading, spacing: 16) { left }.frame(width: two ? (width - 24) * share : nil)
            VStack(alignment: .leading, spacing: 16) { right }.frame(maxWidth: .infinity, alignment: .leading)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .environment(\.twoColumns, two)
    }
}

/// Something that has one place in one column and another place in two.
struct When<Content: View>: View {
    let twoColumns: Bool
    @ViewBuilder let content: Content
    @Environment(\.twoColumns) private var two

    var body: some View { if two == twoColumns { content } }
}
