import Foundation

// Every sentence that comes from numbers. A count never goes out without its dates.

extension Opening {
    public var openingRing: String {
        "\(ability), \(early.hits) of \(early.rounds)"
    }
}

/// The website keeps the sentences in web/src/ui/Sentence.tsx and CoachForms.tsx, and the abilities in web/src/ground.ts. The words for staying are in web/src/draw and web/src/table. A test fails if they stop matching.
public enum Sentences {
    static let ourTurret = "teapots-courtyard-defence-turret"

    public static func singleLine(_ text: String) -> String {
        String(text.map { $0.isNewline ? " " : $0 })
    }

    public static func firstWords(_ ability: String) -> String {
        "Somebody clear the \(ability.lowercased()) before we go in."
    }

    static func timedWords(_ ability: String) -> String {
        "Somebody clear the \(ability.lowercased()) right away."
    }

    static func seatWords(_ seat: Seat, _ ability: String) -> String {
        "Seat \(seat.rawValue), clear the \(ability.lowercased()) before we go in."
    }

    public static let first = firstWords("Alarm box")
    public static let intro = "For VALORANT coaches. Say one sentence. Five players draw their moves. How many plans do you see?"
    public static let rule = "Same place and level, same way in, about the same time and the same choice to use an ability at the spot. Everyone who stays put counts as one plan. Different places can be right. What counts is that somebody takes the job."
    public static let header = "There at"
    static let seatState = [
        "answered": "", "no-answer": "no answer", "refused": "arrow refused", "opened-late": "late arrow accepted",
        "locked-not-opened": "arrow still locked", "did-not-match": "arrow did not match the lock",
    ]
    public static let abilities = ["Drone", "Flash", "Smoke"]
    /// What a coach says in a call. Without these a phone writes "rent" for "turret".
    public static let gameWords = [
        "turret", "trapwire", "alarm box", "alarmbot", "nanoswarm", "lockdown", "cyber cage",
        "spycam", "sonic sensor", "barrier mesh", "gravnet", "trademark", "rendezvous", "chokehold",
        "shear", "steel garden", "razorvine", "sage wall", "slow orb", "smoke", "flash",
        "molly", "drone", "recon", "Operator", "spike", "site", "mid",
        "main", "heaven", "hell", "long", "short", "lurk", "entry",
        "trade", "rotate", "retake", "post plant", "clear the turret", "clear the trapwire", "before we go in",
        "right away",
    ]
    public static let noWordsYet = "No words yet. Speak closer to the phone."
    public static let goals = "Answers you would be happy with"
    public static let pointLimit = "Point limit reached. Start a shorter line."
    public static let coachCredit = "The coach read it this way."
    public static let cannotTell = "The coach cannot tell."
    public static let finish = "Finish with these words"
    public static let chooseJob = "Choose who has the job or leave it open."
    public static let whichSeat = "Which seat?"
    public static let chooseSeat = "Choose one seat"
    public static let matches = "This matches an answer the coach marked."
    public static let leftOpen = "The words left this open."
    /// Why nobody can have the job yet, and what the coach can do.
    public static func unassigned(_ result: GoalResult, _ reason: String?) -> String {
        "\(reason ?? (result == .uncertain ? TableWords.unsure : leftOpen)) Change the words or leave the job open."
    }
    public static let leaveOpen = "Leave this open on purpose."
    public static let cardGuide = "Use this card the day before. Keep it out of the match."
    public static let counts = "Do they still do this?"
    public static let players = "What each player takes away"
    public static let madeUp = "Made-up teams, map and counts."
    public static let newSentence = "New sentence"
    public static let again = "Change the words again"
    public static let lastLine = "Write the last line"
    public static let lastRound = "That was the last round."
    public static let sameMap = "The first and last maps show the same round again."
    public static let similarMaps = "Two similar rounds, not the same one."
    public static let practice = "This shows how the test works."
    public static let playersSaid = "Players said"
    public static let unchanged = "The words did not change."
    public static let noClaim = "We cannot tell if the new words helped."
    public static let stay = "Stay here"
    public static let staying = "You stay on your dot."
    public static let stays = "Stays put"
}

func words(_ sentence: String) -> [String] {
    sentence.lowercased().unicodeScalars.split { scalar in
        switch scalar.properties.generalCategory {
        case .uppercaseLetter, .lowercaseLetter, .titlecaseLetter, .modifierLetter, .otherLetter,
             .decimalNumber, .letterNumber, .otherNumber,
             .nonspacingMark, .spacingMark, .enclosingMark: false
        default: scalar != "'"
        }
    }.map(String.init)
}

/// The words in the new sentence that were not in the old one, as she typed them.
public func newWords(in new: String, since old: String) -> [String] {
    let had = Set(words(old))
    return new.split(whereSeparator: \.isWhitespace).filter { word in words(String(word)).contains { !had.contains($0) } }
        .map { $0.trimmingCharacters(in: .punctuationCharacters) }
}

/// What she changed since the last sentence. Capital letters, commas and full stops do not count as a change.
public func whatChanged(in new: String, since old: String) -> String {
    let added = newWords(in: new, since: old)
    if !added.isEmpty { return "New words: \(added.joined(separator: " "))" }
    return words(new) == words(old) ? "No new words. This is the same sentence." : "No new words, but the sentence is different."
}

/// The Riot notice, read from NOTICE.md so it is always word for word.
public func riotNotice(in notice: String) -> String? {
    notice.split(separator: "\n").first { $0.contains("isn't endorsed by Riot Games") }.map { String($0.trimmingPrefix("- ")) }
}

extension Double {
    public var whole: String { String(format: "%.0f", rounded()) }
}

private func seconds(_ n: Double) -> String { n.whole == "1" ? "1 second" : "\(n.whole) seconds" }

private func day(_ iso: String) -> String {
    let months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    let parts = iso.split(separator: "-").compactMap { Int($0) }
    guard parts.count == 3, months.indices.contains(parts[1] - 1) else { return iso }
    return "\(months[parts[1] - 1]) \(parts[2]), \(parts[0])"
}

/// Change dates only for display. The room still needs the original words.
public func readable(_ text: String) -> String {
    text.replacing(/\b[0-9]{4}-[0-9]{2}-[0-9]{2}\b/) { day(String($0.output)) }
}

extension Count {
    public var share: String { "\(hits) of \(rounds) \(rounds == 1 ? "round" : "rounds")" }
    public var dates: String { from == to ? day(from) : "\(day(from)) to \(day(to))" }
}

extension Habit {
    public var estimate: String? {
        guard let range, range.count == 2 else { return nil }
        return "Our estimate: \((range[0] * 100).whole)% to \((range[1] * 100).whole)% of rounds."
    }

    public var counts: [(name: String, words: String, dates: String)] {
        let what = "\(team) set the \(ability.lowercased()) here in "
        return [("Early", what + early.share, early.dates), ("Later", what + later.share, later.dates),
                ("Other teams", others.share, others.dates)]
    }

    public var countLines: [String] { counts.map { "\($0.name): \($0.words), \($0.dates)" } }

    var watchLines: [String] {
        guard let map, let boxes else { return [] }
        let name = map == map.lowercased() ? map.prefix(1).uppercased() + map.dropFirst().replacingOccurrences(of: "-", with: " ") : map
        let newest = boxes.filter {
            $0.hit && $0.date?.isEmpty == false && $0.opponent?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty == false && $0.roundNumber != nil
        }.sorted {
            if $0.date != $1.date { return $0.date! > $1.date! }
            if $0.roundNumber != $1.roundNumber { return $0.roundNumber! > $1.roundNumber! }
            return $0.match < $1.match
        }
        var matches = Set<String>()
        var first = [Example](), repeats = [Example]()
        for box in newest {
            if matches.insert(box.match).inserted { first.append(box) } else { repeats.append(box) }
        }
        return first.isEmpty ? [] : ["Watch:"] + (first + repeats).prefix(3).map {
            "\(day($0.date!)), \($0.opponent!), \(name), Round \($0.roundNumber!)"
        }
    }

    /// Are the old notes still true? The state comes with the made-up season, not from these arrows.
    /// Show it beside the later count and its dates.
    public var stillTrue: String {
        switch state {
        case .alive: "\(team) still set the \(ability.lowercased()) from this spot."
        case .dead: "\(team) mostly stopped setting the \(ability.lowercased()) from this spot."
        // The website's rule: 10 later rounds are enough to say, and 40 of 100 is often.
        case .unclear where later.rounds < 10: "Too few rounds to say if \(team) still do this."
        case .unclear where 100 * later.hits >= 40 * later.rounds: "Not clear. They still do it often, but less than twice as often as other teams."
        case .unclear: "Not clear. They do it less than before, but not rarely."
        }
    }
}

extension Shown.Arrow {
    public var spoken: String {
        let tool = stamp.map { ", with a \($0.ability.lowercased())" } ?? ""
        if hold { return "Seat \(seat.rawValue) \(Sentences.stays.lowercased()) \(end)\(tool)." }
        return "Seat \(seat.rawValue) leaves at \(seconds(leavesAt)) and ends \(end) at \(seconds(thereAt))\(tool)."
    }
}

private func names(_ seats: [Seat]) -> String {
    let numbers = seats.map { String($0.rawValue) }
    guard let last = numbers.last else { return "" }
    if seats.count == 1 { return "Seat \(last)" }
    return "Seats \(numbers.dropLast().joined(separator: ", ")) and \(last)"
}

func toolReason(_ arrows: [Shown.Arrow], timely: [Seat], device: String?) -> String? {
    let uses = arrows.filter { timely.contains($0.seat) && ["smoke", "flash"].contains($0.stamp?.ability.lowercased() ?? "") }
    guard let tool = uses.first?.stamp?.ability.lowercased() else { return nil }
    let who = names(uses.map(\.seat).sorted())
    let thing = device?.lowercased() ?? "device"
    if uses.allSatisfy({ $0.stamp?.ability.lowercased() == tool }) {
        return "\(who) \(uses.count == 1 ? "uses" : "use") a \(tool). A \(tool) does not find the \(thing)."
    }
    return "\(who) use a smoke or a flash. Neither finds the \(thing)."
}

/// `steady` is false when a drone at the edge of its reach could change a marked answer.
func goalResult(_ goals: [Goal], _ met: [Bool], _ sure: Bool, _ holds: [Bool], steady: Bool = true) -> (GoalResult, String?) {
    let matches = zip(goals, met).compactMap { $1 ? $0 : nil }
    if holds.count < 5 && !matches.contains(.oneClears) && goals.contains(where: { $0 != .oneClears }) {
        return (.uncertain, holds.isEmpty ? "Nobody answered, so there are too few to tell." : "\(holds.count) of 5 answered, too few to tell.")
    }
    if !steady { return (.uncertain, nil) }
    if holds.count == 5 && !holds.contains(false) && goals.contains(.goAround) && !matches.contains(where: { $0 != .goAround }) {
        return (.missed, "All five stayed put, so nobody went around it.")
    }
    return (!sure ? .uncertain : matches.isEmpty ? .missed : .met, nil)
}

extension GoalResult {
    func goalLine(count: Int) -> String {
        switch self {
        case .uncertain: TableWords.unsure
        case .met: Sentences.matches
        case .missed: "This does not match \(count == 1 ? "the answer" : "any answer") the coach marked. \(Sentences.leftOpen)"
        }
    }
}

public struct Rewords {
    public let who: [(seat: Seat, words: String)]
    public let when: String?
    public let initial: String
}

extension Shown {
    public var rewords: Rewords {
        let thing = habit.ability.lowercased()
        guard habit.id != Sentences.ourTurret, round.wording == Sentences.firstWords(thing)
        else { return Rewords(who: [], when: nil, initial: round.wording) }
        let when = Sentences.timedWords(thing)
        if coachReading == .unsure { return Rewords(who: [], when: when, initial: when) }
        let cleared = clears
        let ranked = zip(answers, reading.visits).compactMap { answer, visit -> (Int, Double, Seat)? in
            let rank = cleared.contains(answer.seat) ? 0 : visit.reaches ? 1 : answer.draft.stamp != nil ? 2 : 3
            guard rank < 3 || visit.arrival != nil else { return nil }
            return (rank, visit.arrival ?? .infinity, answer.seat)
        }.sorted(by: <)
        let who = ranked.map { (seat: $0.2, words: Sentences.seatWords($0.2, thing)) }
        return Rewords(who: who, when: when, initial: who.first?.words ?? when)
    }

    public var reveal: RevealFacts {
        let visits = zip(answers, reading.visits)
        return RevealFacts(round: round, arrows: arrows, missing: missing, result: result, goals: goals,
                           owners: reading.owners, arrivals: visits.compactMap { $1.arrival != nil ? $0.seat : nil },
                           clears: clears,
                           used: used, reason: reason, reasons: reasons, feelCount: feelCount,
                           plans: plans, goalsMet: goalsMet, clearOne: goals.map { _ in true },
                           coachReading: coachReading, original: coachReading != nil && sure ? originalClears : nil,
                           closeCall: result == .uncertain && reason == nil ? explanation : nil)
    }
    public var goalLine: String { reveal.goalLine }
    public func doneMeans(for plan: LastLine) -> String? {
        reveal.doneMeans(in: world, habitID: habit.id, plan: plan)
    }

    public func nearbyDoneMeans(_ text: String) -> String? {
        let open = LastLine(leftOpen: true)
        if text == open.text || text == Card(line: open, habit: habit, result: result, reason: reason).text {
            return doneMeans(for: open)
        }
        return round.nearbyDoneMeans(text, in: world, goals: goals, habitID: habit.id)
    }
    public var missingLine: String? { reveal.missingLine }
    public var spoken: String { reveal.spoken }
}

extension LiveShown {
    private func steadyClears(_ constants: Constants) -> Bool {
        let marks = goals.indices.filter { goals[$0] == .oneClears }
        guard !marks.isEmpty else { return true }
        func met(_ grow: Double) -> [Bool] {
            let count = answers.count { answer in
                SpotReading.Visit(answer.draft, arrival: nil, spot: round.notes.spot, level: spotLevel,
                                  entry: entryAt, constants: constants, grow: grow).clears
            }
            return marks.map { clearOne[$0] ? count == 1 : count > 0 }
        }
        let plain = met(0)
        return met(constants.spotSlack) == plain && met(-constants.spotSlack) == plain
    }

    public func reveal(in content: some PlayingMap) -> RevealFacts {
        let arrows = answers.sorted { $0.seat < $1.seat }.compactMap { answer in
            let at = reading.arrivals.first { $0.seat == answer.seat }?.at
            return content.arrow(seat: answer.seat, draft: answer.draft, arrival: at, spot: round.notes.spot)
        }
        let answered = Set(arrows.map(\.seat))
        let used = Set(reading.usedAbility ?? []).intersection(answered).sorted()
        let visits = reading.arrivals.filter { answered.contains($0.seat) }
        let timely = visits.filter { $0.cleared == true }.map(\.seat)
        let original = arrows.filter { timely.contains($0.seat) && $0.stamp?.ability.lowercased() == "drone" }.map(\.seat)
        let met = coachReading?.goalsMet(goals, original: reading.goalsMet, clearOne: clearOne) ?? goals.indices.map { i in
            if goals[i] == .oneClears { return clearOne[i] ? original.count == 1 : !original.isEmpty }
            return reading.goalsMet.indices.contains(i) && reading.goalsMet[i]
        }
        let steady = coachReading != nil || steadyClears(content.constants)
        let (result, why) = coachReading == .unsure
            ? (GoalResult.uncertain, Sentences.cannotTell)
            : goalResult(goals, met, coachReading != nil || reading.sure, answers.map(\.draft.hold), steady: steady)
        let reason = why ?? (steady && coachReading == nil && original.isEmpty && goals.contains(.oneClears)
            ? toolReason(arrows, timely: timely, device: habit?.ability) : nil)
        let owners = Set(reading.seats).intersection(answered).sorted()
        var explanation: String?
        if result == .uncertain && reason == nil {
            var times: [Seat: Double] = [:]
            for visit in visits { times[visit.seat] = visit.at }
            explanation = closeCall(arrows, spot: round.notes.spot, level: spotLevel, entry: entryAt, madeUp: round.scene.madeUp,
                                    goals: goals, owners: owners, arrivals: times, constants: content.constants)
        }
        return RevealFacts(round: round, arrows: arrows, missing: missing, result: result, goals: goals,
                           owners: owners,
                           arrivals: Set(visits.filter { $0.at != nil }.map(\.seat)).sorted(),
                           clears: coachReading?.clears ?? original, used: used, reason: reason,
                           reasons: arrows.compactMap { arrow in reasons.first { $0.seat == arrow.seat } },
                           feelCount: feelCount, plans: content.plans(arrows, used: used, groups: reading.groups, corrected: coachReading != nil),
                           goalsMet: met, clearOne: clearOne,
                           states: Dictionary(seats.map { ($0.seat, $0.state) }, uniquingKeysWith: { _, last in last }),
                           coachReading: coachReading, original: coachReading != nil && reading.sure && steadyClears(content.constants) ? original : nil,
                           closeCall: explanation)
    }
}

// Match JavaScript's ASCII word boundaries, even next to non-English text.
private let seatStart = "(?<![A-Za-z0-9_])[Ss]eat"
private let seatEnd = "(?![A-Za-z0-9_])"
private let seatNumber = "[1-5]\(seatEnd)(?![.,][0-9]| ?(?:m|meters?|metres?|s|secs?|seconds?)\(seatEnd))"
private let oneSeat = try! NSRegularExpression(pattern: "\(seatStart) (\(seatNumber))")
private let moreSeats = try! NSRegularExpression(
    pattern: "\(seatStart)(?:s [1-5]\(seatEnd)| [1-5](?:,? (?:and|or|to) | ?[,&/+-] ?)\(seatNumber))"
)

func calledSeat(_ wording: String) -> Seat? {
    let range = NSRange(wording.startIndex..., in: wording)
    guard moreSeats.firstMatch(in: wording, range: range) == nil else { return nil }
    let seats = Set(oneSeat.matches(in: wording, range: range).map {
        (wording as NSString).substring(with: $0.range(at: 1))
    })
    guard seats.count == 1, let digit = seats.first, let number = Int(digit) else { return nil }
    return Seat(rawValue: number)
}

extension World {
    func spotName(_ spot: [Point], map: String?) -> String {
        guard map == name, !places.isEmpty, !spot.isEmpty else { return "the spot" }
        let place = nearestPlace(to: spot.middle)
        return place.hasPrefix("The ") ? "the " + place.dropFirst(4) : place
    }
}

extension Round {
    // A nearby player gets words only. Match the fixed start, never the coach's free text.
    public func nearbyDoneMeans(_ text: String, in world: World, goals: [Goal], habitID: String?) -> String? {
        if text != LastLine(leftOpen: true).text {
            guard goals.count == 1, let goal = goals.first else { return nil }
            let fits = switch goal {
            case .ignore: text.hasPrefix(TeamPlan.ignore.line + " ")
            case .goAround: text.hasPrefix(TeamPlan.goAround.line + " ")
            case .oneClears: text.starts(with: #/^(The coach chose [Ss]eat [1-5]\. )?[Ss]eat [1-5] checks it with /#)
            }
            guard fits else { return nil }
        }
        return doneMeans(in: world, goals: goals, habitID: habitID)
    }

    fileprivate func doneMeans(in world: World, goals: [Goal], habitID: String?, clearOne: [Bool] = []) -> String? {
        guard !goals.isEmpty else { return nil }
        let spot = world.spotName(notes.spot, map: scene.map)
        let words = goals.indices.map { i in
            let any = goals[i] == .oneClears && clearOne.indices.contains(i) && !clearOne[i]
            return (any ? "at least " : "") + goals[i].rawValue.lowercased().replacing(/\bit\b/, with: spot)
        }
        let side = habitID == Sentences.ourTurret ? ", for the attackers" : ""
        return "Done means\(side): \(words.joined(separator: " or "))."
    }
}

public struct RevealFacts: Equatable, Sendable {
    public let round: Round
    public let arrows: [Shown.Arrow]
    public let missing: [Seat]
    public let result: GoalResult
    let goals: [Goal]
    let owners: [Seat]
    let arrivals: [Seat]
    let clears: [Seat]
    let used: [Seat]
    var reason: String? = nil
    public private(set) var reasons: [LiveShown.Why] = []
    var feelCount: FeelCount?
    public private(set) var plans: [Plan] = []
    var goalsMet: [Bool] = []
    var clearOne: [Bool] = []
    var states: [Seat: String] = [:]
    public private(set) var coachReading: CoachReading?
    var original: [Seat]?
    public private(set) var closeCall: String?

    func doneMeans(in world: World, habitID: String?, plan: LastLine) -> String? {
        func job(_ team: TeamPlan?) -> Goal {
            switch team {
            case .ignore: .ignore
            case .goAround: .goAround
            case nil: .oneClears
            }
        }
        let matched = job(team)
        let met = goals.indices.first {
            result == .met && goals[$0] == matched && goalsMet.indices.contains($0) && goalsMet[$0]
        }
        let wanted = plan.leftOpen || plan.who.isEmpty || habitID == Sentences.ourTurret ? nil : job(plan.team)
        let indices = goals.indices.filter { (met == nil || met == $0) && (wanted == nil || wanted == goals[$0]) }
        return round.doneMeans(in: world, goals: indices.map { goals[$0] }, habitID: habitID,
                               clearOne: indices.map { !clearOne.indices.contains($0) || clearOne[$0] })
    }

    public var ourLine: String? {
        guard coachReading != nil else { return nil }
        guard let original else { return "Our reading was too close to call." }
        return "Our reading was that \(original.isEmpty ? "nobody" : names(original)) cleared it."
    }

    public var caption: [String] {
        guard let ourLine else { return [] }
        return ["\(Sentences.coachCredit) \(title)", ourLine]
    }

    public var feelLine: String? {
        guard let feelCount, (0...arrows.count).contains(feelCount.sure),
              (0...(arrows.count - feelCount.sure)).contains(feelCount.guessing) else { return nil }
        let guessing = feelCount.guessing > 0
        let count = guessing ? feelCount.guessing : feelCount.sure
        guard count > 0 else { return nil }
        let what = guessing ? "guessing" : "sure"
        var line = "\(count) of \(arrows.count) \(count == 1 ? "was" : "were") \(what)."
        let missing = arrows.count - feelCount.guessing - feelCount.sure
        if missing > 0 { line += " \(missing) did not say." }
        if guessing && result == .met { line += " The arrows match, but not everyone was sure." }
        return line
    }

    public var showVerdict: Bool { coachReading == nil ? result != .met : coachReading != .unsure }

    public func groupLine(alone: Bool) -> String {
        let n = arrows.count
        if n == 0 { return alone ? "Nobody answered. 1 round alone." : "Nobody answered. 1 live round." }
        let seats = n == 1 ? "1 seat answered." : "\(n) seats answered."
        if alone { return n == 5 ? TableWords.all : "1 person alone. \(seats) 1 round." }
        return "\(seats) 1 live round. We do not know how many people played or who saw it before."
    }

    private var covered: [Seat] { Set(owners + clears).sorted() }

    public var stayedPut: Bool { !arrows.isEmpty && arrows.allSatisfy(\.hold) }

    var calledNotClearing: Seat? {
        guard result == .met, !clears.isEmpty,
              zip(goals, goalsMet).contains(where: { $0 == .oneClears && $1 }),
              let seat = calledSeat(round.wording), !clears.contains(seat) else { return nil }
        return seat
    }

    public var callLine: String? { calledNotClearing.map { "The call named Seat \($0.rawValue)." } }

    private var jobTitle: String? {
        if coachReading == .unsure { return Sentences.cannotTell }
        if coachReading != nil { return clears.isEmpty ? "Nobody cleared it." : "\(names(clears)) cleared it." }
        guard result == .met, !arrows.isEmpty, !stayedPut || callLine != nil,
              let goal = zip(goals, goalsMet).first(where: { $0.1 })?.0 else { return nil }
        switch goal {
        case .ignore: return "Nobody spent anything here."
        case .goAround: return "Everybody kept clear."
        case .oneClears:
            guard !clears.isEmpty else { return nil }
            if callLine != nil { return "\(names(clears.sorted())) cleared it." }
            return "\(names(clears.sorted())) \(clears.count == 1 ? "has" : "have") the job."
        }
    }

    var jobLine: String {
        if arrows.isEmpty { return "Nobody answered." }
        if coachReading == .unsure { return Sentences.cannotTell }
        if coachReading != nil { return "The coach says \(clears.isEmpty ? "nobody" : names(clears)) cleared it." }
        if let reason { return reason }
        if result == .uncertain { return TableWords.unsure }
        if let jobTitle { return jobTitle }
        if result == .met && goals.contains(.ignore) && used.isEmpty { return "Nobody spent anything here." }
        if !goals.contains(.oneClears) {
            if !used.isEmpty { return "\(names(used)) used \(used.count == 1 ? "an ability" : "abilities") here." }
            return arrivals.isEmpty ? "Nobody went in." : "\(names(arrivals)) went in."
        }
        if !clears.isEmpty { return "\(names(clears.sorted())) \(clears.count == 1 ? "has" : "have") the job." }
        let stops = owners.filter { seat in
            arrows.first { $0.seat == seat }?.path.last.map { round.notes.spot.containsSpotPoint($0) } == true
        }
        if !stops.isEmpty { return "\(names(stops)) \(stops.count == 1 ? "goes" : "go") to the spot without clearing it." }
        if owners.isEmpty && !arrivals.isEmpty { return "\(names(arrivals)) \(arrivals.count == 1 ? "gets" : "get") there late." }
        if !used.isEmpty { return "\(names(used)) \(used.count == 1 ? "uses an ability" : "use abilities") late." }
        return arrows.count == 5 ? "Nobody has the job." : "Nobody who answered has the job."
    }

    public var title: String { jobTitle ?? planCount }
    public var countLine: String? { jobTitle == nil ? nil : planCount }

    public var planCount: String {
        let n = arrows.count
        if n == 0 { return "Nobody answered." }
        if coachReading == nil && stayedPut && callLine == nil { return n == 5 ? "Nobody moved." : "\(n) stayed put." }
        return "\(n) \(n == 1 ? "arrow" : "arrows"), \(plans.count) \(plans.count == 1 ? "plan" : "plans")."
    }

    private let number = ["Nobody", "One", "Two", "Three", "Four", "Five"]

    public func headline(alone: Bool) -> String {
        if coachReading == .unsure { return "" }
        if coachReading != nil {
            let walkers = arrivals.filter { !clears.contains($0) }
            return walkers.isEmpty ? "" : "\(names(walkers)) went there without clearing it."
        }
        if closeCall != nil { return goalLine }
        if countLine != nil { return [callLine, extraWalkers].compactMap { $0 }.joined(separator: " ") }
        let request = requestLine(alone: alone)
        return request.isEmpty ? spotLine : request
    }

    private var extraWalkers: String? {
        let others = arrivals.filter { !clears.contains($0) }.count
        guard !clears.isEmpty, others > 0 else { return nil }
        return others == arrivals.count ? "\(number[others]) went there." : "\(number[others]) more went too."
    }

    public func requestLine(alone: Bool) -> String {
        if coachReading != nil { return title }
        if let reason { return reason }
        guard result != .uncertain, !goals.isEmpty else { return "" }
        let asked = alone ? "You asked for" : "The coach asked for"
        let i = goals.indices.first {
            goalsMet.indices.contains($0) && goalsMet[$0] && !(goals[$0] == .goAround && stayedPut)
        } ?? 0
        switch goals[i] {
        case .ignore: return "\(asked) no abilities here. \(number[used.count]) used one."
        case .goAround:
            let what = result == .met ? "They kept clear." : used.isEmpty ? "Someone went in." : "An ability was used here."
            return "\(asked) a way around. \(what)"
        case .oneClears:
            let want = clearOne.indices.contains(i) && !clearOne[i] ? "a clear" : "one"
            let others = arrivals.filter { !clears.contains($0) }.count
            let start = "\(asked) \(want)."
            if !clears.isEmpty {
                return ["\(start) \(number[clears.count]) cleared it.", extraWalkers, callLine]
                    .compactMap { $0 }.joined(separator: " ")
            }
            if others == 0 { return "\(start) Nobody went there." }
            let why = used.isEmpty ? "Nobody used an ability there." : "Nobody cleared it in time."
            return "\(start) \(number[others]) went. \(why)"
        }
    }

    private var spentWithoutClear: Bool {
        !used.isEmpty && (reason != nil || !goals.contains(.oneClears))
    }

    public var spotWord: String {
        if coachReading == .unsure { return "Not sure" }
        if coachReading != nil {
            if clears.isEmpty { return "No clear" }
            return clears.count == 1 ? names(clears) : "\(clears.count) cleared"
        }
        if arrows.isEmpty { return title }
        if result == .uncertain { return TableWords.unsure }
        if covered.count > owners.count { return "Covered" }
        if result == .met && owners.isEmpty && arrivals.isEmpty && used.isEmpty { return "The spot" }
        if owners.isEmpty && spentWithoutClear { return "No clear" }
        if owners.isEmpty { return arrivals.isEmpty && used.isEmpty ? "Nobody took this job." : "Attackers go in first" }
        return owners.count == 1 ? "Seat \(owners[0].rawValue)" : "\(owners.count) reach it"
    }

    /// Who gets to the spot, in the website's words. Without it "does not match" looks wrong beside a seat that is there.
    public var spotLine: String {
        if coachReading != nil { return title }
        if arrows.isEmpty { return "" }
        if result == .uncertain { return TableWords.unsure }
        if covered.count > owners.count {
            let walkers = owners.filter { !clears.contains($0) }
            let cover = "\(names(clears.sorted())) \(clears.count == 1 ? "covers" : "cover") the spot with an ability."
            return walkers.isEmpty ? cover : "\(cover) \(names(walkers)) \(walkers.count == 1 ? "reaches" : "reach") the spot in time."
        }
        if owners.count == 1 { return "Only seat \(owners[0].rawValue) gets there in time." }
        if !owners.isEmpty { return "\(names(owners)) reach the spot in time." }
        if spentWithoutClear { return jobLine }
        if !arrivals.isEmpty {
            return "\(names(arrivals)) \(arrivals.count == 1 ? "reaches" : "reach") the spot after the first attacker goes in."
        }
        if !used.isEmpty {
            return "\(names(used)) \(used.count == 1 ? "uses an ability" : "use abilities") after the first attacker goes in."
        }
        return "Nobody goes to that spot."
    }

    public var goalLine: String {
        if let reason { return reason }
        if arrows.isEmpty { return "" }
        if let closeCall { return closeCall + " So we do not score it." }
        if coachReading == nil, result == .met, goals.indices.contains(where: {
            goals[$0] == .oneClears && goalsMet.indices.contains($0) && goalsMet[$0] && clearOne[$0]
        }), arrivals.contains(where: { !clears.contains($0) }) { return requestLine(alone: false) }
        return [result.goalLine(count: goals.count), callLine].compactMap { $0 }.joined(separator: " ")
    }

    public var missingLine: String? {
        let groups = Dictionary(grouping: Seat.allCases) { seat in
            states[seat] ?? (missing.contains(seat) ? "no-answer" : "answered")
        }
        let lines = groups.sorted { $0.value[0] < $1.value[0] }.compactMap { key, seats -> String? in
            guard let label = Sentences.seatState[key], !label.isEmpty else { return nil }
            return "\(names(seats)): \(label)."
        }
        return lines.isEmpty ? nil : lines.joined(separator: " ")
    }

    /// The whole picture as one piece of speech.
    public var spoken: String {
        var lines = arrows.isEmpty ? [] : [arrows.count == 1 ? "1 arrow." : "\(arrows.count) arrows."]
        if coachReading != nil {
            lines.insert(contentsOf: [Sentences.coachCredit, title, callLine, ourLine].compactMap { $0 }, at: 0)
        } else if let callLine { lines.insert(contentsOf: [title, callLine], at: 0) }
        lines.append(contentsOf: arrows.map(\.spoken))
        if let feelLine { lines.append(feelLine) }
        lines.append(spotWord.hasSuffix(".") ? spotWord : spotWord + ".")
        if let missingLine { lines.append(missingLine) }
        return lines.joined(separator: " ")
    }
}

extension Card {
    public var title: String {
        if habit.state == .dead { return "These notes are old" }
        if line.leftOpen { return "Round recap" }
        return line.team == nil ? "One job. One person." : "Team plan"
    }

    public var caption: [String] {
        guard let shown else { return [] }
        let facts = shown.reveal
        let group = shown.missing.isEmpty ? "1 person alone. \(TableWords.all) 1 round." : facts.groupLine(alone: true)
        let seen = seenBefore ? "You saw this round before." : shown.kind == .first ? "Your first look in this session." : "A different round."
        let done = facts.doneMeans(in: shown.world, habitID: shown.habit.id, plan: line)
        return [done].compactMap { $0 } + facts.caption + [facts.feelLine, "\(group) \(seen)"].compactMap { $0 }
    }

    public var oldPlan: String? {
        habit.state == .dead && !line.newPlan && !line.leftOpen ? "The plan was: \(line.text)" : nil
    }

    public var lockLine: String {
        let prefix = "Answers you would be happy with were locked"
        guard let lockedAt else { return prefix + " before anyone drew." }
        let clock = DateFormatter()
        clock.locale = Locale(identifier: "en_US_POSIX")
        clock.dateFormat = "h:mm a"
        return "\(prefix) at \(clock.string(from: lockedAt)), before anyone drew."
    }

    public var text: String { text(clears: shown?.reveal.clears) }

    func text(clears: [Seat]?) -> String {
        if line.newPlan { return line.text }
        let warning = habit.state == .dead
            ? "We rarely saw it set from this spot: \(habit.later.share), \(habit.later.dates). Skip this check unless you see it."
            : line.text
        let body = line.leftOpen && habit.state == .dead ? "\(line.text) \(warning)" : warning
        if line.leftOpen {
            let why = reason ?? (result == .uncertain ? "The drawing did not settle it." : "")
            return why.isEmpty ? body : "\(why) \(body)"
        }
        if let reason, result == .missed { return "\(reason) \(body)" }
        let choice = "The coach chose \(line.who)."
        if result == .met, let seat = line.assignedSeat, let clears, !clears.contains(seat) {
            return "\(choice) \(body)"
        }
        guard result == .uncertain else { return body }
        if let reason { return "\(reason) \(choice) \(body)" }
        return "\(choice) The drawing did not settle it. \(body)"
    }

    func handOff(_ spot: String, go: String? = nil) -> String { line.handOff(spot, go: go) }

    public func playerLines(in world: World) -> [String] {
        zip(Seat.allCases, personalLines(in: world)).map { "Seat \($0.rawValue). \($1)" }
    }

    public func personalLines(in world: World, refused: Set<Seat> = []) -> [String] {
        guard let shown else { return [] }
        let spot = world.spotName(shown.round.notes.spot, map: shown.round.scene.map)
        let facts = shown.reveal
        return Seat.allCases.map { seat in
            let arrow = shown.arrows.first { $0.seat == seat }
            return line.playerLine(seat, spot: spot, end: arrow?.path.last.map(world.stop), hold: arrow?.hold == true,
                                   refused: refused.contains(seat), dead: habit.state == .dead,
                                   called: facts.calledNotClearing, cleared: facts.clears.contains(seat))
        }
    }

    public var shareText: String {
        var lines = [text] + caption + [Sentences.counts] + habit.countLines + [Sentences.cardGuide, Sentences.madeUp]
        lines += habit.watchLines
        if let round = shown?.round, round.scene.madeUp {
            // Match URLSearchParams, including literal plus signs and spaces.
            func encode(_ value: String) -> String {
                let allowed = CharacterSet(charactersIn: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789*-._")
                return value.addingPercentEncoding(withAllowedCharacters: allowed)!.replacingOccurrences(of: "%20", with: "+")
            }
            lines.append("Try it yourself: https://i-said-duck.stephensookra.workers.dev/?practice#round=\(encode(round.scene.id))&step=draw&words=\(encode(round.wording))")
        }
        return lines.joined(separator: "\n")
    }
}

extension LastLine {
    func playerLine(_ seat: Seat, spot: String, end: String?, hold: Bool, refused: Bool = false,
                    dead: Bool, called: Seat?, cleared: Bool) -> String {
        let there = !hold && end == spot
        func move(_ end: String) -> String { end.hasPrefix("near ") ? "Go \(end)" : "Go to \(end)" }
        let go: String
        if hold { go = "Stay where you start, as you chose." }
        else if let end { go = "\(move(end)), as you drew it." }
        else if refused { go = "Your arrow was refused." }
        else { go = "No arrow from you in this one." }
        if leftOpen {
            guard let end else { return go }
            return hold ? "Stay where you start." : "\(move(end))."
        }
        if team == .ignore { return "Save your abilities at \(spot). \(go)" }
        if team == .goAround { return "Stay clear of \(spot). \(there ? "Follow the path you drew." : go)" }
        if dead && !newPlan {
            return there ? "You drew \(spot). Skip that check unless you see it." : "Skip the check at \(spot) unless you see it. \(go)"
        }
        guard let assigned = assignedSeat else { return "Ask the coach who checks \(spot)." }
        if assigned == seat {
            let missing = end != nil ? "" : refused ? "\(go) " : "No answer. "
            return "\(missing)This is your job. Check \(spot) with \(withWhat), \(when). Skip it if \(skipIf)."
        }
        if there { return handOff(spot) }
        if cleared { return handOff(spot, go: go) }
        let same = called == seat ? "" : "No change for you. "
        return "\(same)\(go) \(seatName) checks \(spot)."
    }

    func handOff(_ spot: String, go: String? = nil) -> String {
        if let go { return "Leave the check at \(spot) to \(seatName). \(go)" }
        return "You drew \(spot). Leave the check to \(seatName)."
    }
}
