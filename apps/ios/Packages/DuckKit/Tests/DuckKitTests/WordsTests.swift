import Foundation
import Testing
@testable import DuckKit

@Suite("What a person reads") struct WordsTests {
    @Test func arrowsAreListedWithWhereTheyEndAndWhen() throws {
        let content = try madeUp()
        var room = Room(content: content)
        try room.send("Clear the box.")
        try room.lock(content.walk(.two, to: "Long gate", in: room.scene.id, leaveAt: 2), seat: .two, round: room.roundID)
        var ability = try content.walk(.one, to: "The corner", in: room.scene.id)
        ability.stamp = Stamp(ability: "Drone", at: 1)
        try room.lock(ability, seat: .one, round: room.roundID)
        try room.reveal()
        guard case .revealed(let now, _) = room.view else { Issue.record("not revealed"); return }
        let rows = now.arrows
        #expect(rows.map(\.seat) == [.one, .two])
        #expect(rows.map(\.end) == ["near The corner", "near Long gate"])
        #expect(rows[1].leavesAt == 2)
        #expect(abs(rows[1].thereAt - (2 + ability2Metres(content, room) / 5.4)) < 0.001)
        #expect(rows[0].spoken == "Seat 1 leaves at 0 seconds and ends near The corner at \(rows[0].thereAt.whole) seconds, with a drone.")
        #expect(now.spoken.hasPrefix("2 arrows. Seat 1 leaves"))
        #expect(now.spoken.hasSuffix("Seats 3, 4 and 5: no answer."))
    }

    private func ability2Metres(_ content: Content, _ room: Room) -> Double {
        content.places[room.scene.id]!.first { $0.name == "Long gate" }!.routeFrom[.two]!.metres
    }

    @Test func pastedWordsStayApart() throws {
        var room = Room(content: try madeUp())
        try room.send("Go\r\nleft\nnow.")
        guard case .drawing(let page) = room.view else { Issue.record("Missing drawing"); return }
        #expect(page.round.wording == "Go left now.")
    }

    @Test func newWordsAreTheOnesThatWereNotThere() {
        #expect(newWords(in: "Seat 2 clears the box.", since: "Somebody clear the box.") == ["Seat", "2", "clears"])
        #expect(newWords(in: "somebody CLEAR the box", since: "Somebody clear the box.").isEmpty)
    }

    @Test func aSentenceIsOnlyCalledTheSameWhenItsWordsAre() {
        let old = "Somebody clear the alarm box before we go in."
        func now(_ new: String) -> String { whatChanged(in: new, since: old) }
        #expect(now("Seat 2, clear the alarm box before we go in.") == "New words: Seat 2")

        let same = "No new words. This is the same sentence."
        for sentence in [old, "  somebody CLEAR the alarm box, before we go in!", "\"Somebody\" clear the alarm box... before we go in"] { #expect(now(sentence) == same, "\(sentence)") }

        let different = "No new words, but the sentence is different."
        #expect(now("Clear the alarm box before we go in.") == different)          // a word taken out
        #expect(now("Before we go in, somebody clear the alarm box.") == different) // words moved
        #expect(now("Somebody clear the alarm box before we go in in.") == different) // a word said twice
        #expect(now("") == different)
    }

    @Test func theOldNoteLineFollowsTheState() throws {
        let habits = try madeUp().habits
        #expect(habits[0].stillTrue == "The Geese still set the alarm box from this spot.")
        #expect(habits[1].stillTrue == "The Swans mostly stopped setting the alarm box from this spot.")
        #expect(habits[2].stillTrue == "Not clear. They do it less than before, but not rarely.")
    }

    /// The website's words and its numbers, so a phone never blames the number of rounds when there are enough.
    @Test func aHabitThatIsNotClearSaysWhy() throws {
        let often = "Not clear. They still do it often, but less than twice as often as other teams."
        let less = "Not clear. They do it less than before, but not rarely."
        for (hits, rounds, words) in [(4, 9, "Too few rounds to say if The Geese still do this."), (4, 10, often), (3, 10, less), (40, 100, often), (39, 100, less)] {
            var habit = try #require(JSONSerialization.jsonObject(with: JSONEncoder().encode(madeUp().habits[2])) as? [String: Any])
            var later = try #require(habit["later"] as? [String: Any])
            later["hits"] = hits
            later["rounds"] = rounds
            habit["later"] = later
            let changed = try JSONDecoder().decode(Habit.self, from: JSONSerialization.data(withJSONObject: habit))
            #expect(changed.stillTrue == words, "\(hits) of \(rounds)")
        }
        let web = try String(contentsOf: repo.appending(path: "web/src/ui/habitLine.ts"), encoding: .utf8)
        #expect(web.contains(often) && web.contains(less))
        let rule = try String(contentsOf: repo.appending(path: "web/src/habits/rule.ts"), encoding: .utf8)
        #expect(rule.contains("LATER_ROUNDS = 10\n") && rule.contains("OFTEN = 40\n"))
    }

    @Test func theRiotNoticeComesFromTheNoticeFile() throws {
        let file = try String(contentsOf: repo.appending(path: "NOTICE.md"), encoding: .utf8)
        let notice = try #require(riotNotice(in: file))
        #expect(file.contains("- " + notice + "\n"))
        #expect(notice.hasPrefix("I Said Duck isn't endorsed by Riot Games"))
        #expect(notice.hasSuffix("trademarks or registered trademarks of Riot Games, Inc."))
        #expect(riotNotice(in: "nothing here") == nil)
    }

    private struct Examples: Decodable {
        let madeUp: Bool
        let first, intro, rule, header, estimate: String
        let abilities, counts: [String]
        let states: [String: String]
        let anyClear: AnyClear
        struct AnyClear: Decodable {
            let seats: [Seat]
            let title, count: String
        }
        let rounds: [Case]
        struct Case: Decodable {
            let name: String
            let moves: [Move]
            let goals: [Int]
            let wording: String?
            let expected: Expected
        }
        struct Move: Decodable {
            let seat: Seat
            let path: [Point]?
            let place, ability: String?
            let leave: Double?
            let level: Int?
        }
        struct Expected: Decodable {
            let initial, title, request, live: String
            let count, ring: String?
            let who: [String]
            let when: String?
            let times: [Int]
            let plans: [Row]
        }
        struct Row: Decodable, Equatable {
            let seats: [Seat]
            let place, time, detail: String
        }
    }

    @Test func ourSentencesMatchTheWebsite() throws {
        let file = madeUpFolder.appending(path: "phone-rounds.json")
        let cases = try JSONDecoder().decode(Examples.self, from: Data(contentsOf: file))
        try #require(cases.madeUp && !cases.rounds.isEmpty)
        #expect(cases.first == Sentences.first)
        #expect(cases.abilities == Sentences.abilities)
        let content = try madeUp()
        let record = content.scenes[0]
        let habit = content.habit(record.habitId)
        let notes = Notes(habit: habit, spot: record.spot)
        let card = Card(line: LastLine(leftOpen: true), habit: habit, result: .missed)
        for count in cases.counts { #expect(card.shareText.contains(count)) }
        #expect(cases.intro == Sentences.intro)
        #expect(cases.rule == Sentences.rule)
        #expect(Sentences.rule.contains("Everyone who stays put counts as one plan."))
        #expect(cases.header == Sentences.header)
        #expect(cases.states == Sentences.seatState)
        #expect(cases.estimate == habit.estimate)
        let live = cases.anyClear
        let round = Round(id: "live", scene: record.scene, notes: notes, wording: cases.first)
        let answers = try live.seats.map { seat in
            var draft = try content.walk(seat, to: "The corner", in: record.scene.id)
            draft.stamp = Stamp(ability: "Drone")
            return Answer(seat: seat, draft: draft)
        }
        let solo = Shown(round: round, kind: .first, answers: answers, goals: [.oneClears], content: content).reveal
        #expect(solo.title == live.count)
        let any = RevealFacts(round: round, arrows: solo.arrows, missing: solo.missing, result: .met, goals: solo.goals,
                              owners: solo.owners, arrivals: solo.arrivals, clears: solo.clears, used: solo.used,
                              plans: solo.plans, goalsMet: [true], clearOne: [false])
        #expect(any.title == live.title)
        #expect(any.countLine == live.count)
        for row in cases.rounds {
            let round = Round(id: row.name, scene: record.scene, notes: notes, wording: row.wording ?? cases.first)
            let answers = try row.moves.map { m -> Answer in
                var d: Draft
                if let path = m.path { d = Draft(path: path) }
                else if m.place == Sentences.stay { d = .staying(at: record.scene.start(of: m.seat)) }
                else { d = try content.walk(m.seat, to: #require(m.place), in: record.scene.id, leaveAt: m.leave ?? 0) }
                d.stamp = m.ability.map { Stamp(ability: $0) }
                d.endLevel = m.level ?? 0
                return Answer(seat: m.seat, draft: d)
            }
            let shown = Shown(round: round, kind: .first, answers: answers, goals: row.goals.map { Goal.allCases[$0] }, content: content)
            let facts = shown.reveal
            let want = row.expected
            if let ring = want.ring {
                #expect(facts.spotWord == ring)
                #expect(facts.spoken.contains(ring))
            }
            #expect(facts.title == want.title, "\(row.name)")
            #expect(facts.countLine == want.count, "\(row.name)")
            #expect(shown.rewords.initial == want.initial)
            #expect(shown.rewords.who.map(\.words) == want.who)
            #expect(shown.rewords.when == want.when)
            #expect(facts.requestLine(alone: true) == want.request)
            #expect(facts.requestLine(alone: false) == want.live)
            #expect(facts.arrows.map { Int($0.headAt.rounded()) } == want.times)
            let rows = facts.plans.map { Examples.Row(seats: $0.seats, place: $0.place, time: $0.time, detail: $0.detail) }
            #expect(rows == want.plans, "\(row.name)")
        }
    }

    @Test func theCoachAndDrawingUseTheWebsitesWords() throws {
        func page(_ path: String) throws -> String {
            try String(contentsOf: repo.appending(path: "web/src/" + path), encoding: .utf8)
        }
        let choices = try page("ui/words.ts")
        for goal in Goal.allCases { #expect(choices.contains("say: '\(goal.rawValue)'")) }
        #expect(try page("ui/Sentence.tsx").contains(">\(Sentences.goals)<"))
        #expect(try page("draw/DrawPad.tsx").contains("'\(Sentences.pointLimit)'"))
        let say = try page("reveal/say.ts")
        for text in [Sentences.matches, Sentences.leftOpen] { #expect(say.contains(text)) }
        let form = try page("ui/CoachForms.tsx")
        #expect(choices.contains(Sentences.cardGuide))
        for text in [Sentences.leaveOpen, Sentences.lastLine, Sentences.finish, Sentences.newSentence] { #expect(form.contains(text)) }
        let after = try page("routes/After.tsx")
        for text in [Sentences.again, Sentences.lastRound] { #expect(after.contains(">\(text)<")) }
        #expect(try page("reveal/Reveal.tsx").contains(Sentences.playersSaid))
        #expect(Sentences.noClaim == "We cannot tell if the new words helped.")
        let compare = try page("reveal/Compare.tsx")
        for text in [Sentences.sameMap, Sentences.similarMaps, Sentences.practice, Sentences.unchanged, Sentences.noClaim] { #expect(compare.contains(text)) }
    }

    /// The repo's own word check does not read Swift, so this one does.
    @Test func noBannedDashQuoteOrClaimInOurSwift() throws {
        let app = repo.appending(path: "apps/ios")
        let dashes = try Regex("[\u{2013}\u{2014}\u{2018}\u{2019}\u{201C}\u{201D}]")
        let claims = try Regex(#"(?i)\b(scouting t\#u{006F}ol|pro\#u{0076}ed|wrong pl\#u{0061}yer|was wr\#u{006F}ng|wa\#u{0073}ted|lan\#u{0064}ed|hea\#u{0072}d)\b"#)
        #expect("the plan \u{2014} here".contains(dashes))
        #expect("it lan\u{0064}ed".contains(claims))
        var read = 0
        for case let url as URL in FileManager.default.enumerator(at: app, includingPropertiesForKeys: nil)! {
            guard url.pathExtension == "swift", !url.path.contains("/.build/") else { continue }
            let text = try String(contentsOf: url, encoding: .utf8)
            for (number, line) in text.split(separator: "\n", omittingEmptySubsequences: false).enumerated() {
                #expect(!line.contains(dashes), "\(url.lastPathComponent):\(number + 1)")
                #expect(!line.contains(claims), "\(url.lastPathComponent):\(number + 1)")
            }
            read += 1
        }
        #expect(read >= 8)
    }
}
