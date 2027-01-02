import Foundation

public enum PhoneHints {
    public static func showDrag(points: Int, holding: Bool) -> Bool {
        !holding && points <= 1
    }
}

@MainActor public final class RoundAlerts {
    private var seen = Set<String>()
    private var showing: String?
    public init() {}
    public var show: ((Bool) -> Void)?
    public var away = false {
        didSet { if !away { update(nil) } }
    }

    public func update(_ drawing: String?) {
        if let drawing, seen.insert(drawing).inserted, away {
            showing = drawing
            show?(true)
        } else if let showing, showing != drawing {
            self.showing = nil
            show?(false)
        }
    }
}

extension LiveSeat {
    public var drawingID: String? {
        guard status != .stopped, case .drawing(let current, nil, _) = view, pending == nil else { return nil }
        return current.round.id
    }
}

extension LockNotice {
    public func showKeepOpen(waiting: Bool) -> Bool {
        waiting && self != .opened
    }
}

/// No text from the field crosses the screen boundary while players draw.
public struct BuiltInSentence: Equatable, Sendable {
    public let text: String

    public init?(_ words: String, content: Content) {
        let choices = content.habits.flatMap { habit in
            [Sentences.firstWords(habit.ability), Sentences.timedWords(habit.ability)]
                + Seat.allCases.map { Sentences.seatWords($0, habit.ability) }
        }
        guard let match = choices.first(where: { $0 == words }) else { return nil }
        text = match
    }
}

public enum BigScreen: Equatable, Sendable {
    case ready
    case waiting(BuiltInSentence?)
    public static let waitingText = "Getting the answers. Waiting for the others."
    case open(Map)
    case finished(FinishedLine)

    public struct Arrow: Equatable, Sendable {
        public let seat: Seat
        public let path: [Point]
        public let hold: Bool
        public let stampAt, second: Double?

        public init(_ answer: LiveAnswer) {
            seat = answer.seat
            path = answer.draft.path
            hold = answer.draft.hold
            stampAt = answer.draft.stamp?.at
            second = nil
        }

        fileprivate init(_ arrow: Shown.Arrow) {
            seat = arrow.seat
            path = arrow.path
            hold = arrow.hold
            stampAt = arrow.stamp?.at
            second = hold ? nil : arrow.headAt
        }
    }

    public struct Map: Equatable, Sendable {
        public let words, count: String
        public let scene: PublicScene
        public let spot: [Point]
        public let world: World
        public let arrows: [Arrow]

        public init(_ shown: Shown, words: String, world: World) {
            self.words = words
            self.world = world
            scene = shown.round.scene
            spot = shown.round.notes.spot
            arrows = shown.arrows.map(Arrow.init)
            let facts = shown.reveal
            count = [facts.planCount, facts.feelLine].compactMap { $0 }.joined(separator: " ")
        }

        public init(_ answers: [LiveAnswer], round: Round, words: String, world: World, emptyTitle: String) {
            self.words = words
            self.world = world
            scene = round.scene
            spot = round.notes.spot
            arrows = answers.filter { $0.roundId == round.id }.map(Arrow.init)
            count = arrows.isEmpty ? emptyTitle : "\(arrows.count) \(arrows.count == 1 ? "arrow" : "arrows")."
        }
    }

    public static func finishedCard(_ card: CardSheet) -> Self {
        last(card.text, card.shown)
    }

    static func last(_ text: String, _ shown: Shown?) -> Self {
        .finished(FinishedLine([text, shown?.reveal.feelLine].compactMap { $0 }.joined(separator: "\n")))
    }

    public func hidingEdits(_ edited: Bool) -> Self {
        guard edited, case .waiting = self else { return self }
        return .waiting(nil)
    }

    public var finishedLine: FinishedLine? {
        if case .finished(let line) = self { line } else { nil }
    }

    public func coachNotice(locked: Int, total: Int) -> LockNotice? {
        switch self {
        case .ready: .room
        case .waiting: .locked(locked, total)
        case .open: .opened
        case .finished: nil
        }
    }
}

extension Room {
    public var bigScreen: BigScreen {
        switch view {
        case .writing: .ready
        case .drawing(let draw):
            .waiting(BuiltInSentence(draw.round.wording, content: content))
        case .revealed(let shown, _):
            .open(.init(shown, words: shown.round.wording, world: content.world))
        case .finished(let card): .last(card.text, card.shown)
        }
    }
}

extension ServerMsg.View {
    public var notice: LockNotice? {
        switch self {
        case .finished: nil
        case .revealed: .opened
        default: .room
        }
    }

    public var finishedLine: FinishedLine? {
        guard case .finished(let team, _, _) = self else { return nil }
        return FinishedLine(team, expires: Date().addingTimeInterval(86_400))
    }
}

extension RoomSite {
    public func playerLink(_ input: String) -> URL? {
        guard let url = URL(string: input.trimmingCharacters(in: .whitespacesAndNewlines)),
              (try? universalLink(url)) != nil else { return nil }
        return url
    }
}

/// Says when a whole wait went by without a word. A wait from an earlier try never counts.
public struct SpeechSilence {
    private var waiting: UUID?
    public private(set) var shows = false
    public init() {}

    public mutating func start(_ id: UUID) { waiting = id; shows = false }
    public mutating func end() { waiting = nil; shows = false }
    public mutating func timeUp(_ id: UUID) { if waiting == id { shows = true } }
}

public struct SpeechDraft {
    private var last: String?
    public init(_ text: String) { last = text }

    public mutating func take(_ words: String, current: String) -> String? {
        guard current == last else { last = nil; return nil }
        if !words.isEmpty { last = Sentences.singleLine(words) }
        return last
    }
}
