import Foundation

/// Why an action was refused, and what to do next. Both are shown as they are.
public struct Refusal: Error, Equatable, Sendable {
    public let why: String
    public let fix: String
    public init(why: String, fix: String) { self.why = why; self.fix = fix }
}

/// A practice room that lives in one device. It follows the same rules as web/src/local/room.ts.
/// It has no reading of who covers the spot. The shared Rust core brings that, and nobody writes a second one here.
public struct Room: Sendable {
    /// What a screen may see. Before the reveal it says who has locked, and never what they drew.
    public enum View: Sendable {
        case writing(Writing)
        case drawing(Drawing)
        case revealed(now: Shown, before: Shown?)
        case finished(Card)
    }
    public struct Writing: Sendable {
        public let scene: PublicScene
        public let notes: Notes
        /// The last round, when these are new words for a similar one.
        public let before: Shown?
    }
    public struct Drawing: Sendable {
        public let round: Round
        public let locked: [Seat]
        public let next: Seat?
    }

    private enum Phase { case writing, drawing, revealed, finished(LastLine) }

    private let content: Content
    private var phase = Phase.writing
    private var record: SceneRecord
    private var wording = ""
    private var answers: [Answer] = []
    private var shown: [Shown] = []

    public init(content: Content) {
        self.content = content
        record = content.scenes[0]
    }

    public var roundID: String { "round-\(shown.count + (isRevealed ? 0 : 1))" }
    public var scene: PublicScene { record.scene }
    /// Nobody can leave later than this.
    public var endsAt: Double { record.entryAt + content.constants.openWindow }

    public var view: View {
        switch phase {
        case .writing: .writing(Writing(scene: record.scene, notes: round.notes, before: shown.last))
        case .drawing: .drawing(Drawing(round: round, locked: answers.map(\.seat), next: Seat.allCases.first { seat in !answers.contains { $0.seat == seat } }))
        case .revealed: .revealed(now: shown[shown.count - 1], before: shown.dropLast().last)
        case .finished(let line): .finished(Card(line: line, habit: habit))
        }
    }

    public mutating func send(_ sentence: String) throws(Refusal) {
        guard case .writing = phase else { throw Refusal(why: "The words are already locked.", fix: "Show this round first.") }
        let sentence = sentence.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !words(sentence).isEmpty, sentence.count <= 200 else { throw Refusal(why: "Write one sentence first.", fix: "Keep it under 200 letters.") }
        wording = sentence
        phase = .drawing
    }

    public mutating func lock(_ draft: Draft, seat: Seat, round id: String) throws(Refusal) {
        guard id == roundID else { throw Refusal(why: "The words changed while you were drawing.", fix: "Look at the new sentence and draw again.") }
        guard case .drawing = phase else { throw Refusal(why: "The coach has not sent the words yet.", fix: "Wait for the sentence.") }
        // The first lock stands. A second one changes nothing.
        guard !answers.contains(where: { $0.seat == seat }) else { return }
        try check(draft, start: record.scene.start(of: seat))
        answers.append(Answer(seat: seat, draft: draft))
        answers.sort { $0.seat < $1.seat }
    }

    public mutating func reveal() throws(Refusal) {
        guard case .drawing = phase else { throw Refusal(why: "There is nothing to show yet.", fix: "Send the words first.") }
        guard !answers.isEmpty else { throw Refusal(why: "Nobody has drawn yet.", fix: "Lock one arrow first.") }
        let kind: Shown.Kind = shown.first.map { words($0.round.wording) == words(wording) ? .sameWords : .newWords } ?? .first
        shown.append(Shown(round: round, kind: kind, answers: answers, world: content.world, runSpeed: content.constants.runSpeed))
        phase = .revealed
    }

    public mutating func next() throws(Refusal) {
        guard case .revealed = phase else { throw Refusal(why: "Show this round first.", fix: "Then change the words.") }
        record = content.record(record.similarId)
        wording = ""
        answers = []
        phase = .writing
    }

    public mutating func finish(_ line: LastLine) throws(Refusal) {
        guard case .revealed = phase else { throw Refusal(why: "Show this round first.", fix: "Then write the last line.") }
        guard line.isComplete else { throw Refusal(why: "The line needs who, with what, when, and when to skip it.", fix: "Fill in all four.") }
        phase = .finished(line)
    }

    private var isRevealed: Bool {
        switch phase {
        case .writing, .drawing: false
        case .revealed, .finished: true
        }
    }
    private var habit: Habit { content.habit(record.habitId) }
    private var round: Round { Round(id: roundID, scene: record.scene, notes: Notes(habit: habit, spot: record.spot), wording: wording) }

    /// Can this drawing be read at all? It never says if the answer is a good one.
    private func check(_ draft: Draft, start: Point) throws(Refusal) {
        let path = draft.path
        guard path.count > 1 else { throw Refusal(why: "There is no path yet.", fix: "Drag from your dot to where you would go, or choose a place.") }
        guard path.count <= content.constants.maxPoints else { throw Refusal(why: "That line is too long to read.", fix: "Draw one line to where you would go.") }
        guard metres(path[0], start) <= content.constants.tolerance else { throw Refusal(why: "The path must start at your dot.", fix: "Drag from your dot.") }
        guard path.metres >= content.constants.minPath else { throw Refusal(why: "That path is too short to read.", fix: "Drag a little further.") }
        guard !zip(path, path.dropFirst()).contains(where: { content.world.blocks(from: $0, to: $1) }) else {
            throw Refusal(why: "That path goes through a wall.", fix: "Go around it.")
        }
    }
}

/// What a player may read before drawing. It holds the early count only. The later one waits for the card.
public struct Notes: Hashable, Sendable {
    public let text: String
    public let early: Count
    public let spot: [Point]

    init(habit: Habit, spot: [Point]) {
        text = "\(habit.team) set the \(habit.ability.lowercased()) here in \(habit.early.share)."
        early = habit.early
        self.spot = spot
    }
}

public struct Round: Hashable, Sendable {
    public let id: String
    public let scene: PublicScene
    public let notes: Notes
    public let wording: String
}

/// A round after the reveal.
public struct Shown: Sendable, Identifiable {
    public enum Kind: String, Sendable { case first = "First words", newWords = "New words", sameWords = "Same words again" }
    public struct Arrow: Sendable, Identifiable {
        public let seat: Seat
        public let path: [Point]
        public let stamp: Stamp?
        public let leavesAt: Double
        /// The second the run ends. It says nothing about who covers the spot.
        public let thereAt: Double
        public let endsNear: String
        public var id: Seat { seat }
    }
    public let round: Round
    public let kind: Kind
    public let answers: [Answer]
    public let arrows: [Arrow]
    public var id: String { round.id }
    public var missing: [Seat] { Seat.allCases.filter { seat in !answers.contains { $0.seat == seat } } }

    init(round: Round, kind: Kind, answers: [Answer], world: World, runSpeed: Double) {
        self.round = round
        self.kind = kind
        self.answers = answers
        arrows = answers.map { answer in
            let draft = answer.draft
            let end = draft.path[draft.path.count - 1]
            return Arrow(
                seat: answer.seat, path: draft.path, stamp: draft.stamp, leavesAt: draft.leaveAt,
                thereAt: draft.thereAt(running: runSpeed),
                endsNear: world.nearestPlace(to: end)
            )
        }
    }
}

/// The coach's own last line. The app does not check it against the arrows yet.
public struct LastLine: Hashable, Sendable {
    public var who = ""
    public var withWhat = ""
    public var when = ""
    public var skipIf = ""
    public var leftOpen = false

    public init(who: String = "", withWhat: String = "", when: String = "", skipIf: String = "", leftOpen: Bool = false) {
        self.who = who; self.withWhat = withWhat; self.when = when; self.skipIf = skipIf; self.leftOpen = leftOpen
    }

    var isComplete: Bool { leftOpen || ![who, withWhat, when, skipIf].contains { words($0).isEmpty } }

    public var text: String {
        leftOpen ? "Still open: nobody has this job." : "\(who) checks it with \(withWhat), \(when). Skip it if \(skipIf)."
    }
}

public struct Card: Sendable {
    public let line: LastLine
    public let habit: Habit
}
