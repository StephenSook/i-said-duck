import Foundation

// Every sentence that comes from numbers. A count never goes out without its dates.

/// The website keeps the sentences in web/src/ui/Sentence.tsx and CoachForms.tsx, and the abilities in web/src/ground.ts. The words for staying are in web/src/draw and web/src/table. A test fails if they stop matching.
public enum Sentences {
    public static let first = "Somebody clear the alarm box before we go in."
    public static let rewords = [
        (say: "Say who", text: "Seat 2, clear the alarm box before we go in."),
        (say: "Say when", text: "Somebody clear the alarm box in the first five seconds."),
    ]
    public static let abilities = ["Drone", "Flash", "Smoke"]
    public static let goals = "Answers you would be happy with"
    public static let pointLimit = "Point limit reached. Start a shorter line."
    public static let wobble = "A small wobble in one arrow would change this, so we do not score it."
    public static let chooseJob = "Choose who has the job or leave it open."
    public static let whichSeat = "Which seat?"
    public static let chooseSeat = "Choose one seat"
    public static let matches = "This matches an answer the coach marked."
    public static let leftOpen = "The words left this open."
    public static let leaveOpen = "Leave this open on purpose."
    public static let cardGuide = "One line for the day before. Players may not bring it into an official match."
    public static let newSentence = "New sentence"
    public static let again = "Change the words again"
    public static let lastLine = "Write the last line"
    public static let lastRound = "That was the last round."
    public static let sameMap = "The first and last maps show the same round again."
    public static let similarMaps = "Two similar rounds, not the same one."
    public static let practice = "This shows how the test works."
    public static let playersSaid = "Players said"
    public static let unchanged = "The words did not change."
    public static let noClaim = "You can see if the plans changed. We cannot tell if the new words helped."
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
    public var whole: String { formatted(.number.precision(.fractionLength(0)).locale(Locale(identifier: "en_US"))) }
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
    public var dates: String { "\(day(from)) to \(day(to))" }
}

extension Habit {
    /// Are the old notes still true? The state comes with the made-up season, not from these arrows.
    /// Show it beside the later count and its dates.
    public var stillTrue: String {
        switch state {
        case .alive: "\(team) still set the \(ability.lowercased()) from this spot."
        case .dead: "\(team) mostly stopped setting the \(ability.lowercased()) from this spot."
        case .unclear: "Too few rounds to say if \(team) still do this."
        }
    }
}

extension Shown.Arrow {
    public var spoken: String {
        let tool = stamp.map { ", with a \($0.ability.lowercased())" } ?? ""
        if hold { return "Seat \(seat.rawValue) \(Sentences.stays.lowercased()) near \(endsNear)\(tool)." }
        return "Seat \(seat.rawValue) leaves at \(seconds(leavesAt)) and ends near \(endsNear) at \(seconds(thereAt))\(tool)."
    }
}

func goalResult(_ goals: [Goal], _ met: [Bool], _ sure: Bool, _ holds: [Bool]) -> (GoalResult, String?) {
    let matches = zip(goals, met).compactMap { $1 ? $0 : nil }
    if holds.count < 5 && !matches.contains(.oneClears) && goals.contains(where: { $0 != .oneClears }) {
        return (.uncertain, holds.isEmpty ? "Nobody answered, so there are too few to tell." : "\(holds.count) of 5 answered, too few to tell.")
    }
    if holds.count == 5 && !holds.contains(false) && goals.contains(.goAround) && !matches.contains(where: { $0 != .goAround }) {
        return (.missed, "All five stayed put, so nobody went around it.")
    }
    return (!sure ? .uncertain : matches.isEmpty ? .missed : .met, nil)
}

extension GoalResult {
    func goalLine(count: Int) -> String {
        switch self {
        case .uncertain: Sentences.wobble
        case .met: Sentences.matches
        case .missed: "This does not match \(count == 1 ? "the answer" : "any answer") the coach marked. \(Sentences.leftOpen)"
        }
    }
}

extension Shown {
    public var reveal: RevealFacts {
        let visits = zip(answers, reading.visits)
        return RevealFacts(round: round, arrows: arrows, missing: missing, result: result, goals: goals,
                           owners: reading.owners, arrivals: visits.compactMap { $1.arrival != nil ? $0.seat : nil },
                           clears: visits.compactMap { $1.clears ? $0.seat : nil },
                           used: visits.compactMap { $1.reaches ? $0.seat : nil }, reason: reason)
    }
    public var goalLine: String { reveal.goalLine }
    public var missingLine: String? { reveal.missingLine }
    public var spoken: String { reveal.spoken }
}

extension LiveShown {
    public func reveal(in content: Content) -> RevealFacts {
        let arrows = answers.sorted { $0.seat < $1.seat }.compactMap { content.arrow(seat: $0.seat, draft: $0.draft) }
        let (result, reason) = goalResult(goals, reading.goalsMet, reading.sure, answers.map(\.draft.hold))
        return RevealFacts(round: round, arrows: arrows, missing: missing, result: result, goals: goals,
                           owners: reading.seats.sorted(),
                           arrivals: reading.arrivals.filter { $0.at != nil }.map(\.seat).sorted(),
                           clears: reading.arrivals.filter { $0.cleared == true }.map(\.seat).sorted(),
                           used: (reading.usedAbility ?? []).sorted(), reason: reason)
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

    public func groupLine(alone: Bool) -> String {
        let n = arrows.count
        if n == 0 { return alone ? "Nobody answered. 1 round alone." : "Nobody answered. 1 live round." }
        let seats = n == 1 ? "1 seat answered." : "\(n) seats answered."
        if alone { return n == 5 ? TableWords.all : "1 person alone. \(seats) 1 round." }
        return "\(seats) 1 live round. We do not know how many people played or who saw it before."
    }

    private func names(_ seats: [Seat]) -> String {
        let numbers = seats.map { String($0.rawValue) }
        guard let last = numbers.last else { return "" }
        if seats.count == 1 { return "Seat \(last)" }
        return "Seats \(numbers.dropLast().joined(separator: ", ")) and \(last)"
    }

    private var covered: [Seat] { Set(owners + clears).sorted() }

    public var title: String {
        switch arrows.count {
        case 0: "Nobody answered"
        case 1: "One arrow"
        case 5: "All five arrows"
        default: "\(arrows.count) arrows"
        }
    }

    public var spotWord: String {
        if arrows.isEmpty { return title }
        if result == .uncertain { return TableWords.unsure }
        if covered.count > owners.count { return "Covered" }
        if owners.isEmpty { return arrivals.isEmpty && used.isEmpty ? "Nobody took this job." : "Attackers go in first" }
        return owners.count == 1 ? "Seat \(owners[0].rawValue)" : "\(owners.count) arrows"
    }

    /// Who gets to the spot, in the website's words. Without it "does not match" looks wrong beside a seat that is there.
    public var spotLine: String {
        if arrows.isEmpty { return "" }
        if result == .uncertain { return TableWords.unsure }
        if covered.count > owners.count {
            let how = owners.isEmpty ? "with an ability" : "by moving there or using an ability"
            return "\(names(covered)) \(covered.count == 1 ? "covers" : "cover") the spot \(how)."
        }
        if owners.count == 1 { return "Only seat \(owners[0].rawValue) gets there in time." }
        if !owners.isEmpty { return "\(names(owners)) reach the spot in time." }
        if !arrivals.isEmpty {
            return "\(names(arrivals)) \(arrivals.count == 1 ? "reaches" : "reach") the spot after the first attacker goes in."
        }
        if !used.isEmpty {
            return "\(names(used)) \(used.count == 1 ? "uses an ability" : "use abilities") after the first attacker goes in."
        }
        return "Nobody goes to that spot."
    }

    public var goalLine: String { reason ?? result.goalLine(count: goals.count) }
    /// What the coach marked, so a miss explains itself.
    public var hopedLine: String {
        "The coach hoped for: \(goals.map { $0.rawValue.prefix(1).lowercased() + $0.rawValue.dropFirst() }.joined(separator: ", or "))."
    }

    public var missingLine: String? {
        missing.isEmpty ? nil : "No answer from \(missing.map { "seat \($0.rawValue)" }.joined(separator: ", "))."
    }

    /// The whole picture as one piece of speech.
    public var spoken: String {
        var lines = arrows.isEmpty ? [] : [arrows.count == 1 ? "1 arrow." : "\(arrows.count) arrows."]
        lines += arrows.map(\.spoken)
        lines.append(spotWord.hasSuffix(".") ? spotWord : spotWord + ".")
        if let missingLine { lines.append(missingLine) }
        return lines.joined(separator: " ")
    }
}

extension Card {
    public var text: String {
        let body = habit.state == .dead
            ? "We rarely saw it set from this spot: \(habit.later.share), \(habit.later.dates). Skip this check unless you see it."
            : line.text
        if let reason, result == .missed { return "\(reason) \(body)" }
        guard result == .uncertain else { return body }
        let choice = line.leftOpen ? "The coach left the job open." : "The coach chose \(line.who)."
        if let reason { return "\(reason) \(choice) \(body)" }
        return "\(choice) The drawing did not settle it. \(body)"
    }

    public var shareText: String {
        "\(text) \(habit.team): \(habit.early.share), \(habit.early.dates). Then \(habit.later.share), \(habit.later.dates). This is a practice round. The team and the counts are made up."
    }
}
