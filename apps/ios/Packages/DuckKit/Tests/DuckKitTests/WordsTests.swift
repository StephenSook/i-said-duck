import Foundation
import Testing
import DuckKit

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
        #expect(rows.map(\.endsNear) == ["The corner", "Long gate"])
        #expect(rows[1].leavesAt == 2)
        #expect(abs(rows[1].thereAt - (2 + ability2Metres(content, room) / 5.4)) < 0.001)
        #expect(rows[0].spoken == "Seat 1 leaves at 0 seconds and ends near The corner at \(rows[0].thereAt.whole) seconds, with a drone.")
        #expect(now.spoken.hasPrefix("2 arrows. Seat 1 leaves"))
        #expect(now.spoken.hasSuffix("No answer from seat 3, seat 4, seat 5."))
    }

    private func ability2Metres(_ content: Content, _ room: Room) -> Double {
        content.places[room.scene.id]!.first { $0.name == "Long gate" }!.routeFrom[.two]!.metres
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
        #expect(habits[2].stillTrue == "Too few rounds to say if The Geese still do this.")
    }

    @Test func theRiotNoticeComesFromTheNoticeFile() throws {
        let file = try String(contentsOf: repo.appending(path: "NOTICE.md"), encoding: .utf8)
        let notice = try #require(riotNotice(in: file))
        #expect(file.contains("- " + notice + "\n"))
        #expect(notice.hasPrefix("I Said Duck isn't endorsed by Riot Games"))
        #expect(notice.hasSuffix("trademarks or registered trademarks of Riot Games, Inc."))
        #expect(riotNotice(in: "nothing here") == nil)
    }

    /// The first sentences and the ability names still live in the website's code, not in a shared file. This catches a drift.
    @Test func ourSentencesMatchTheWebsite() throws {
        let page = try String(contentsOf: repo.appending(path: "web/src/ui/CoachForms.tsx"), encoding: .utf8)
        let ground = try String(contentsOf: repo.appending(path: "web/src/ground.ts"), encoding: .utf8)
        let sentence = try String(contentsOf: repo.appending(path: "web/src/ui/Sentence.tsx"), encoding: .utf8)
        let ability = try #require(madeUp().habits.first?.ability)
        #expect(sentence.contains("FIRST_WORDS = firstWords({ ability: '\(ability)' })"))
        let first = sentence.replacingOccurrences(of: "${ability.toLowerCase()}", with: ability.lowercased())
        #expect(first.contains("=> `\(Sentences.first)`"))
        #expect(page.contains("rewords(old.habit.ability.toLowerCase())"))
        let examples = page.replacingOccurrences(of: "${thing}", with: ability.lowercased())
        #expect(Sentences.rewords.count == 2)
        for reword in Sentences.rewords {
            #expect(examples.contains("say: '\(reword.say)', text: `\(reword.text)`"))
        }
        #expect(ground.contains("ABILITIES = [\(Sentences.abilities.map { "'\($0)'" }.joined(separator: ", "))]"))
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
        for text in [Sentences.leaveOpen, Sentences.cardGuide, Sentences.newSentence] { #expect(form.contains(text)) }
        let steps = try page("routes/Steps.tsx")
        for text in [Sentences.again, Sentences.lastLine, Sentences.lastRound] { #expect(steps.contains(">\(text)<")) }
        #expect(try page("reveal/Reveal.tsx").contains(Sentences.playersSaid))
        #expect(Sentences.noClaim == "You can see if the plans changed. We cannot tell if the new words helped.")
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
