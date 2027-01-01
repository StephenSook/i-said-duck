import Foundation

/// Why an action was refused, and what to do next. Both are shown as they are.
public struct Refusal: Decodable, Error, Equatable, Sendable {
    public static let leaveOpen = Refusal(field: "leftOpen", why: "This plan does not match an answer you marked.",
                                          fix: #"Change the words, or tick "leave this open on purpose"."#)
    public let field: String
    public let why: String
    public let fix: String
    public init(field: String = "path", why: String, fix: String) { self.field = field; self.why = why; self.fix = fix }
}

/// A practice room that lives in one device. It follows the same rules as web/src/local/room.ts.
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
        public let goals: [Goal]
        /// The newest round that introduced its own words.
        public let before: Shown?
        public let opening: Opening
        public var firstWords: String { opening.words }
        public let estimate: String?
    }
    public struct Drawing: Sendable {
        public let round: Round
        public let locked: [Seat]
        public let next: Seat?
    }

    private enum Phase { case writing, drawing, revealed, finished(Card) }

    public let content: Content
    private var phase = Phase.writing
    private var record: SceneRecord
    private var wording = ""
    private var lockedAt: Date?
    private var goals: [Goal]
    private var answers: [Answer] = []
    private var reasons: [LiveShown.Why] = []
    private var shown: [Shown] = []
    public private(set) var needsNewCard = false
    public private(set) var coachReads = 0

    public init(content: Content) {
        self.init(content: content, sceneID: content.scenes[0].scene.id)!
    }

    public init?(content: Content, sceneID: String) {
        guard let scene = content.scenes.first(where: { $0.scene.id == sceneID }) else { return nil }
        self.content = content
        record = scene
        goals = [content.opening(sceneID).goal]
    }

    public func nextPractice(in first: Content) -> Room? {
        let examples = first.examples
        guard case .finished = phase, examples.count > 1,
              let index = examples.firstIndex(where: { $0.world.name == content.world.name }) else { return nil }
        return Room(content: examples[(index + 1) % examples.count])
    }

    private var baseline: Shown? { shown.last { $0.kind != .sameWords } }

    public var control: Shown? {
        guard shown.last?.kind == .newWords, let previous = shown.dropLast().last, previous.kind == .sameWords else { return nil }
        return previous
    }

    public var canChangeWords: Bool {
        guard case .revealed = phase else { return false }
        return shown.count < 6
    }

    public var roundID: String { "round-\(shown.count + (isRevealed ? 0 : 1))" }
    public var scene: PublicScene { record.scene }
    /// Nobody can leave later than this.
    public var endsAt: Double { record.roundEndsAt }
    /// True when nobody could run this path before the round ends. With no path yet, it is true when there is no time for any path.
    public func isTooFar(_ path: [Point], leavingAt second: Double) -> Bool {
        content.constants.isTooFar(path, leavingAt: second, roundEndsAt: endsAt)
    }

    public var view: View {
        switch phase {
        case .writing: .writing(Writing(scene: record.scene, notes: round.notes, goals: goals, before: baseline,
                                        opening: content.opening(record.scene.id),
                                        estimate: content.habit(record.habitId).estimate))
        case .drawing: .drawing(Drawing(round: round, locked: answers.map(\.seat), next: Seat.allCases.first { seat in !answers.contains { $0.seat == seat } }))
        case .revealed: .revealed(now: shown[shown.count - 1], before: shown.dropLast().last { $0.kind != .sameWords })
        case .finished(let card): .finished(card)
        }
    }

    public mutating func markGoals(_ choices: [Goal]) {
        if case .writing = phase { goals = choices }
    }

    public mutating func send(_ sentence: String) throws(Refusal) {
        try send(sentence, goals: goals)
    }

    public mutating func send(_ sentence: String, goals: [Goal]) throws(Refusal) {
        guard case .writing = phase else { throw Refusal(field: "phase", why: "The words are already locked.", fix: "Reveal this round first.") }
        let sentence = Sentences.singleLine(sentence).trimmingCharacters(in: .whitespacesAndNewlines)
        guard !words(sentence).isEmpty, sentence.utf16.count <= 200 else {
            throw Refusal(field: "wording", why: "Write one sentence first.", fix: "Say who, when, and what to do if it changes.")
        }
        if LiveRound.keys(sentence).contains(where: { $0.utf16.count > 140 }) {
            throw Refusal(field: "wording", why: "One word is longer than 140 characters.", fix: "Shorten it or split it into smaller words.")
        }
        guard !goals.isEmpty else {
            throw Refusal(field: "goals", why: "Mark at least one answer you would be happy with.", fix: "Tick one below the sentence.")
        }
        self.goals = goals
        lockedAt = Date()
        wording = sentence
        phase = .drawing
    }

    public mutating func lock(_ draft: Draft, seat: Seat, round id: String, reason: Reason? = nil) throws(Refusal) {
        guard id == roundID else { throw Refusal(field: "roundId", why: "The words changed while you were drawing.", fix: "Look at the new sentence and draw again.") }
        guard case .drawing = phase else { throw Refusal(field: "phase", why: "The coach has not sent the words yet.", fix: "Wait for the sentence.") }
        // The first lock stands. A second one changes nothing.
        guard !answers.contains(where: { $0.seat == seat }) else { return }
        try content.check(draft, start: record.scene.start(of: seat), endsAt: endsAt)
        if let reason, round.choices.contains(reason.word) { reasons.append(.init(seat: seat, reason: reason)) }
        answers.append(Answer(seat: seat, draft: draft))
        answers.sort { $0.seat < $1.seat }
    }

    public mutating func reveal() throws(Refusal) {
        try reveal(savedCount: nil)
    }

    private mutating func reveal(savedCount: FeelCount?) throws(Refusal) {
        guard case .drawing = phase else { throw Refusal(field: "phase", why: "There is nothing to reveal yet.", fix: "Send the words first.") }
        guard !answers.isEmpty else { throw Refusal(field: "time", why: "Nobody has drawn yet.", fix: "Lock one arrow first.") }
        let kind: Shown.Kind = baseline.map { words($0.round.wording) == words(wording) ? .sameWords : .newWords } ?? .first
        shown.append(Shown(round: round, kind: kind, answers: answers, goals: goals, content: content, reasons: reasons, feelCount: savedCount))
        reasons = []
        phase = .revealed
    }

    public mutating func readRound(_ id: String, _ choice: CoachReading?) throws(Refusal) {
        guard case .revealed = phase, let last = shown.last, last.id == id, !last.answers.isEmpty else {
            throw Refusal(field: "roundId", why: "That round is not showing.", fix: "Check the round again.")
        }
        if choice == nil && last.coachReading == nil { return }
        var checked = choice
        if case .seats(let seats) = choice {
            guard Set(seats).count == seats.count, Set(seats).isSubset(of: last.answers.map(\.seat)) else {
                throw Refusal(field: "seat", why: "Choose only seats that answered.", fix: "Pick each seat once.")
            }
            checked = .seats(seats.sorted())
        }
        if checked != nil { coachReads += 1 }
        shown[shown.count - 1].coachReading = checked
        shown[shown.count - 1].plans = content.plans(last.arrows, used: last.used, corrected: checked != nil)
        needsNewCard = false
    }

    public mutating func next() throws(Refusal) {
        guard case .revealed = phase else { throw Refusal(field: "phase", why: "Reveal this round first.", fix: "Then change the words.") }
        guard canChangeWords else {
            throw Refusal(field: "phase", why: "This room has used all its rounds.", fix: "Write the last line, or open a new room.")
        }
        needsNewCard = false
        record = content.record(record.similarId)
        wording = ""
        answers = []
        reasons = []
        phase = .writing
    }

    public mutating func cancelRewrite() {
        guard case .writing = phase, let last = shown.last else { return }
        record = content.record(last.round.scene.id)
        wording = last.round.wording
        goals = last.goals
        answers = last.answers
        phase = .revealed
    }

    public mutating func finish(_ line: LastLine) throws(Refusal) {
        guard case .revealed = phase, let last = shown.last else {
            throw Refusal(field: "phase", why: "Reveal this round first.", fix: "Then write the last line.")
        }
        var card = try last.finishedCard(line)
        card.seenBefore = shown.dropLast().contains { $0.round.scene.id == last.round.scene.id }
        card.lockedAt = lockedAt
        needsNewCard = false
        phase = .finished(card)
    }

    private var isRevealed: Bool {
        switch phase {
        case .writing, .drawing: false
        case .revealed, .finished: true
        }
    }
    private var habit: Habit { content.habit(record.habitId) }
    private var round: Round { Round(id: roundID, scene: record.scene, notes: Notes(habit: habit, spot: record.spot, spotLevel: record.spotLevel), wording: wording) }
}

extension Content {
    func check(_ draft: Draft, start: Point, endsAt: Double) throws(Refusal) {
        if let fault = constants.fault(in: draft, roundEndsAt: endsAt) { throw fault }
        let path = draft.path
        guard metres(path[0], start) <= constants.tolerance else { throw .notAtTheDot }
        guard !FollowMap(world).throughWall(path) else { throw .wall }
    }
}

/// What a player may read before drawing. It holds the early count only. The later one waits for the card.
public struct Notes: Decodable, Hashable, Sendable {
    public let text: String
    public let early: Count
    public let spot: [Point]
    public let spotLevel: Int
    let habitId: String?

    private enum CodingKeys: String, CodingKey { case text, early, spot, spotLevel, habitId }

    public init(from decoder: Decoder) throws {
        let fields = try decoder.container(keyedBy: CodingKeys.self)
        text = try fields.decode(String.self, forKey: .text)
        early = try fields.decode(Count.self, forKey: .early)
        spot = try fields.decode([Point].self, forKey: .spot)
        spotLevel = try fields.decodeIfPresent(Int.self, forKey: .spotLevel) ?? 0
        habitId = try fields.decodeIfPresent(String.self, forKey: .habitId)
    }

    init(habit: Habit, spot: [Point], spotLevel: Int? = nil) {
        habitId = habit.id
        self.spotLevel = spotLevel ?? habit.spotLevel ?? 0
        text = "\(habit.team) set the \(habit.ability.lowercased()) here in \(habit.early.share)."
        early = habit.early
        self.spot = spot
    }
}

public struct Round: Decodable, Hashable, Sendable {
    public let id: String
    public let scene: PublicScene
    public let notes: Notes
    public let wording: String
}

public enum GoalResult: Sendable { case uncertain, met, missed }

public enum CoachReading: Codable, Equatable, Sendable {
    case seats([Seat])
    case unsure

    var clears: [Seat] {
        if case .seats(let seats) = self { return seats }
        return []
    }

    func goalsMet(_ goals: [Goal], original: [Bool], clearOne: [Bool] = []) -> [Bool] {
        guard case .seats(let seats) = self else { return goals.map { _ in false } }
        return goals.indices.map { i in
            if goals[i] == .oneClears {
                return clearOne.indices.contains(i) && !clearOne[i] ? !seats.isEmpty : seats.count == 1
            }
            return seats.isEmpty && original.indices.contains(i) && original[i]
        }
    }
}

/// A round after the reveal.
public struct Shown: Sendable, Identifiable {
    public enum Kind: String, Sendable { case first = "First words", newWords = "New words", sameWords = "Same words again" }
    public struct Arrow: Sendable, Identifiable, Equatable {
        public let seat: Seat
        public let path: [Point]
        public let stamp: Stamp?
        public let leavesAt: Double
        /// The second the run ends. It says nothing about who covers the spot.
        public let thereAt: Double
        public let headAt: Double
        let level: Int
        public let end: String
        /// They stayed on their dot, so there is a ring and no arrow.
        public let hold: Bool
        public var id: Seat { seat }
    }
    public let round: Round
    public let kind: Kind
    public let answers: [Answer]
    let reasons: [LiveShown.Why]
    let feelCount: FeelCount?
    public let goals: [Goal]
    let reading: SpotReading
    let sure, steady: Bool
    public fileprivate(set) var coachReading: CoachReading?
    var originalClears: [Seat] { zip(answers, reading.visits).compactMap { $1.clears ? $0.seat : nil } }
    var clears: [Seat] { coachReading?.clears ?? originalClears }
    var goalsMet: [Bool] { coachReading?.goalsMet(goals, original: reading.goalsMet) ?? reading.goalsMet }
    private var verdict: (GoalResult, String?) {
        if coachReading == .unsure { return (.uncertain, Sentences.cannotTell) }
        let verdict = goalResult(goals, goalsMet, coachReading != nil || sure, answers.map(\.draft.hold), steady: coachReading != nil || steady)
        guard steady, coachReading == nil, verdict.1 == nil, goals.contains(.oneClears), clears.isEmpty else { return verdict }
        let timely = zip(answers, reading.visits).compactMap { $1.timely ? $0.seat : nil }
        return (verdict.0, toolReason(arrows, timely: timely, device: habit.ability))
    }
    public var result: GoalResult { verdict.0 }
    public var reason: String? { verdict.1 }
    public var canAssign: Bool { result != .missed && goalsMet.contains(true) }
    public var team: TeamPlan? {
        let matches = zip(goals, goalsMet).compactMap { $1 ? $0 : nil }
        let stayed = answers.allSatisfy { $0.draft.hold }
        let first = matches.first { $0 != .goAround || !stayed }
        return result == .met && !matches.contains(.oneClears) ? first.flatMap(TeamPlan.init) : nil
    }
    fileprivate func finishedCard(_ line: LastLine) throws(Refusal) -> Card {
        var line = line
        if result == .met { line.leftOpen = false }
        if !line.leftOpen && coachReading == .unsure {
            throw Refusal(field: "leftOpen", why: Sentences.cannotTell, fix: "Leave the job open.")
        }
        if !line.leftOpen && !canAssign {
            throw .leaveOpen
        }
        if !line.leftOpen, let fault = line.planFault(shown: self, habit: habit) { throw fault }
        return Card(line: line, habit: habit, result: result, shown: self, reason: reason)
    }

    public func nearbyCard(_ plan: LastLine) throws(Refusal) -> Card {
        let card = try finishedCard(plan)
        if let seat = card.line.assignedSeat, missing.contains(seat) {
            throw Refusal(field: "who", why: "Choose only seats that answered.", fix: "Choose one seat.")
        }
        return card
    }

    public var suggestedLine: LastLine {
        let who = team == nil && result != .uncertain && clears.count == 1 ? "Seat \(clears[0].rawValue)" : ""
        let cue = team == nil ? "you see it is not there" : "they move it"
        let skip = team == nil && words(round.wording) == words(cue) ? habit.skipExample : cue
        return LastLine(who: who, withWhat: "a drone", when: team == nil ? "before anyone goes in" : "when we go in", skipIf: skip)
    }
    public var lastAction: String { canAssign ? Sentences.lastLine : Sentences.finish }
    let explanation: String?
    public let arrows: [Arrow]
    fileprivate(set) var plans: [Plan] = []
    var used: [Seat] { zip(answers, reading.visits).compactMap { $1.reaches ? $0.seat : nil } }
    let habit: Habit
    let world: World
    public var id: String { round.id }
    public var missing: [Seat] { Seat.allCases.filter { seat in !answers.contains { $0.seat == seat } } }

    init(round: Round, kind: Kind, answers: [Answer], goals: [Goal], content: Content, reasons: [LiveShown.Why] = [], feelCount: FeelCount? = nil) {
        self.round = round
        self.kind = kind
        self.answers = answers
        self.feelCount = feelCount ?? FeelCount.count(reasons, seats: answers.map(\.seat))
        self.reasons = reasons.map { LiveShown.Why(seat: $0.seat, reason: $0.reason.withoutFeel) }
        self.goals = goals
        let record = content.record(round.scene.id)
        let reading = SpotReading(record: record, constants: content.constants, answers: answers, goals: goals)
        self.reading = reading
        steady = reading.isSteady(record: record, constants: content.constants, answers: answers, goals: goals)
        sure = steady && reading.isSure(record: record, constants: content.constants, answers: answers, goals: goals)
        habit = content.habit(record.habitId)
        world = content.world
        arrows = zip(answers, reading.visits).compactMap { answer, visit in
            content.arrow(seat: answer.seat, draft: answer.draft, arrival: visit.arrival, spot: record.spot)
        }
        if sure {
            explanation = nil
        } else {
            var times: [Seat: Double] = [:]
            for (answer, visit) in zip(answers, reading.visits) { times[answer.seat] = visit.arrival }
            explanation = closeCall(arrows, spot: record.spot, level: record.spotLevel, entry: record.entryAt, madeUp: round.scene.madeUp,
                                    goals: goals, owners: reading.owners, arrivals: times, constants: content.constants)
        }
        plans = content.plans(arrows, used: used)
    }
}

extension PlayingMap {
    public func arrow(seat: Seat, draft: Draft, arrival: Double? = nil, spot: [Point] = []) -> Shown.Arrow? {
        guard let end = draft.path.last else { return nil }
        let stop = draft.thereAt(running: constants.runSpeed)
        return Shown.Arrow(
            seat: seat, path: draft.path, stamp: draft.stamp, leavesAt: draft.leaveAt,
            thereAt: stop, headAt: spot.containsSpotPoint(end) ? arrival ?? stop : stop, level: draft.endLevel,
            end: world.location(end), hold: draft.hold
        )
    }
}

private extension Habit {
    var skipExample: String { "their \(ability.lowercased()) is gone" }
}

public enum TeamPlan: String, Sendable {
    case ignore = "no ability here"
    case goAround = "a way around"

    fileprivate init?(_ goal: Goal) {
        switch goal {
        case .oneClears: return nil
        case .ignore: self = .ignore
        case .goAround: self = .goAround
        }
    }

    public var line: String { self == .ignore ? "Nobody uses an ability here" : "Everybody goes around it" }
}

/// The coach's own last line.
public struct LastLine: Codable, Hashable, Sendable {
    public var who = ""
    public var withWhat = ""
    public var when = ""
    public var skipIf = ""
    public var leftOpen = false
    // Draft only. Older saves have no switch, and cardJob writes only the finished fields.
    public var pickOne: Bool?

    public init(who: String = "", withWhat: String = "", when: String = "", skipIf: String = "", leftOpen: Bool = false) {
        self.who = who; self.withWhat = withWhat; self.when = when; self.skipIf = skipIf; self.leftOpen = leftOpen
    }

    // JavaScript trim includes the byte order mark and excludes next-line and zero-width space.
    private static let spaces = CharacterSet.whitespacesAndNewlines
        .union(CharacterSet(charactersIn: "\u{FEFF}")).subtracting(CharacterSet(charactersIn: "\u{85}\u{200B}"))

    public var team: TeamPlan? { !leftOpen && who == "Everyone" ? TeamPlan(rawValue: withWhat) : nil }
    private var picked: Seat? {
        leftOpen ? nil : Seat.allCases.first { who == "Coach's pick: Seat \($0.rawValue)" }
    }
    public var newPlan: Bool { team != nil || picked != nil }
    var seatName: String { picked.map { "Seat \($0.rawValue)" } ?? who }

    public func cardJob(_ team: TeamPlan?, pick: Bool) -> LastLine {
        guard let team else { return self }
        let label = assignedSeat.map { "Coach's pick: Seat \($0.rawValue)" } ?? ""
        return LastLine(who: pick ? label : "Everyone", withWhat: pick ? withWhat : team.rawValue, when: when, skipIf: skipIf)
    }

    public var assignedSeat: Seat? {
        if let picked { return picked }
        let label = who.trimmingCharacters(in: Self.spaces).lowercased()
        return leftOpen ? nil : Seat.allCases.first { label == "seat \($0.rawValue)" }
    }

    // The website reports "who" for all three. The form focuses the first one to fix.
    public var missingField: String? {
        if team == nil && assignedSeat == nil { return "who" }
        if withWhat.trimmingCharacters(in: Self.spaces).isEmpty { return "withWhat" }
        if when.trimmingCharacters(in: Self.spaces).isEmpty { return "when" }
        return nil
    }

    fileprivate func planFault(shown: Shown, habit: Habit) -> Refusal? {
        if newPlan && (shown.team == nil || (team != nil && team != shown.team)) {
            return Refusal(field: "who", why: "That plan does not match this round.", fix: "Choose the plan again.")
        }
        // Older phone saves allowed longer text. Keep them readable.
        if newPlan {
            for (field, value) in [("withWhat", withWhat), ("when", when), ("skipIf", skipIf)] where value.utf16.count > 140 {
                return Refusal(field: field, why: "This is too long.", fix: "Use up to 140 characters.")
            }
        }
        if team != nil && missingField == "when" {
            return Refusal(field: "when", why: "When does this plan apply?", fix: "Give a time.")
        }
        if let field = missingField {
            if field == "who" { return Refusal(field: "who", why: "One person needs the job.", fix: "Choose one seat.") }
            return Refusal(field: "who", why: "The line needs who, with what, when, and when to skip it.", fix: "Fill in all four.")
        }
        let cue = words(skipIf).joined(separator: " ")
        // JS compares the exact spelling of accents and uses ASCII word boundaries.
        let copied = [who, withWhat, when, shown.round.wording].contains { words($0).joined(separator: " ").utf8.elementsEqual(cue.utf8) }
        let pattern = #"(?<![a-z0-9_])(they|their|theirs|them|enemy|enemies|opponents?|defenders?|attackers?|other team|alarm|box|trap|turret|wire|device|it is)(?![a-z0-9_])"#
        let named = [habit.ability, habit.team].contains { name in
            " \(cue) ".range(of: " \(words(name).joined(separator: " ")) ", options: .literal) != nil
        }
        if !cue.isEmpty && !copied && (named || cue.range(of: pattern, options: .regularExpression) != nil) { return nil }
        let label = team == nil ? "Skip it if" : "Change this if"
        return Refusal(field: "skipIf", why: #"For "\#(label)", name one thing you can see about the other team."#,
                       fix: "Try \"\(habit.skipExample)\".")
    }

    public var text: String {
        if leftOpen { return "Still open: nobody has this job." }
        if let team {
            return "\(team.line) \(when.trimmingCharacters(in: Self.spaces)) unless \(skipIf.trimmingCharacters(in: Self.spaces))."
        }
        let choice = picked == nil ? "" : "The coach chose \(seatName). "
        return "\(choice)\(seatName) checks it with \(withWhat), \(when). Skip it if \(skipIf)."
    }
}

public struct Card: Sendable {
    public let line: LastLine
    public let habit: Habit
    public let result: GoalResult
    public internal(set) var shown: Shown?
    public internal(set) var seenBefore = false
    var reason: String? = nil
    var lockedAt: Date?
}

extension Room {
    /// Replay the player's choices through the normal checks. Never trust a saved verdict or scene.
    struct Snapshot: Codable {
        struct Turn: Codable {
            let scene: String
            let words: String
            let goals: [String]
            let answers: [Seat: Draft]
            let reasons: [LiveShown.Why]?
            let feelCount: FeelCount?
            let coachReading: CoachReading?

            init(_ round: Round, _ goals: [Goal], _ answers: [Answer], _ reasons: [LiveShown.Why], _ choice: CoachReading? = nil, feelCount: FeelCount? = nil) {
                self.feelCount = feelCount
                coachReading = choice
                self.reasons = reasons.isEmpty ? nil : reasons
                scene = round.scene.id
                words = round.wording
                self.goals = goals.map(\.rawValue)
                self.answers = Dictionary(uniqueKeysWithValues: answers.map { ($0.seat, $0.draft) })
            }
        }

        let firstScene: String?
        var revealed: [Turn]
        let drawing: Turn?
        let writing: Bool
        let draftGoals: [String]?
        let card: LastLine?
        let needsNewCard: Bool?
        let coachReads: Int?

        init(_ room: Room) {
            firstScene = room.shown.first?.round.scene.id ?? room.scene.id
            needsNewCard = room.needsNewCard
            coachReads = room.coachReads == 0 ? nil : room.coachReads
            revealed = room.shown.map { Turn($0.round, $0.goals, $0.answers, $0.reasons, $0.coachReading, feelCount: $0.feelCount) }
            if case .drawing = room.phase { drawing = Turn(room.round, room.goals, room.answers, room.reasons) } else { drawing = nil }
            if case .writing = room.phase { writing = true } else { writing = false }
            draftGoals = writing ? room.goals.map(\.rawValue) : nil
            if case .finished(let done) = room.phase { card = done.line } else { card = nil }
        }

        func restore(_ content: Content) throws -> Room {
            guard var room = Room(content: content, sceneID: firstScene ?? content.scenes[0].scene.id)
            else { throw CocoaError(.fileReadCorruptFile) }
            func play(_ turn: Turn) throws {
                if case .revealed = room.phase { try room.next() }
                let goals = turn.goals.compactMap(Goal.init(rawValue:))
                guard turn.scene == room.scene.id, goals.count == turn.goals.count else { throw CocoaError(.fileReadCorruptFile) }
                try room.send(turn.words, goals: goals)
                room.lockedAt = nil // Replaying a save is not a new lock.
                for (seat, draft) in turn.answers {
                    let reason = turn.reasons?.first { $0.seat == seat }?.reason
                    try room.lock(draft, seat: seat, round: room.roundID, reason: reason)
                }
            }
            for turn in revealed {
                try play(turn)
                try room.reveal(savedCount: turn.feelCount)
                if let choice = turn.coachReading { try room.readRound(room.roundID, choice) }
            }
            if let coachReads {
                guard coachReads >= room.coachReads, coachReads < Int.max else { throw CocoaError(.fileReadCorruptFile) }
                room.coachReads = coachReads
            }
            if let drawing {
                guard drawing.coachReading == nil else { throw CocoaError(.fileReadCorruptFile) }
                try play(drawing)
            }
            if writing, !revealed.isEmpty { try room.next() }
            if case .writing = room.phase, let draftGoals {
                room.goals = try draftGoals.map {
                    guard let goal = Goal(rawValue: $0) else { throw CocoaError(.fileReadCorruptFile) }
                    return goal
                }
            }
            room.needsNewCard = needsNewCard == true
            if let card {
                guard case .revealed = room.phase else { throw CocoaError(.fileReadCorruptFile) }
                do { try room.finish(card) }
                catch { room.needsNewCard = true }
            }
            return room
        }
    }
}
