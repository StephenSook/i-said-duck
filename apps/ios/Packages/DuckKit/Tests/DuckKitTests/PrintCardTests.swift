import ImageIO
import PDFKit
import Testing
@testable import DuckKit

@Suite struct PrintCardTests {
    private let content: Content
    init() throws { content = try madeUp() }
    private let letter = CGRect(x: 0, y: 0, width: 612, height: 792)
    private let a4 = CGRect(x: 0, y: 0, width: 595, height: 842)

    private func printPage(_ card: Card, on paper: CGRect) throws -> String {
        try printPage(CardSheet(card, world: content.world), on: paper)
    }

    @Test func nearbyPrintUsesOnlyTheLastLineAndItsExample() throws {
        let habit = content.habits[0]
        let sheet = CardSheet(nearby: "Wait here.", habit: habit, shown: nil)
        let page = try printPage(sheet, on: a4)
        for line in ["Room with no internet", "Wait here.", Sentences.madeUp] + habit.countLines {
            #expect(page.contains(line.filter { !$0.isWhitespace }))
        }
        #expect(!page.contains("alone"))
        #expect(try !cardPicture(sheet, world: content.world).isEmpty)
    }

    private func printPage(_ card: CardSheet, on paper: CGRect) throws -> String {
        var box = paper
        let data = NSMutableData()
        let consumer = try #require(CGDataConsumer(data: data))
        let context = try #require(CGContext(consumer: consumer, mediaBox: &box, nil))
        context.beginPDFPage(nil)
        context.translateBy(x: 0, y: paper.height)
        context.scaleBy(x: 1, y: -1)
        drawCard(card, world: content.world, in: context, paper: paper, printable: paper)
        context.endPDFPage()
        context.closePDF()
        let pdf = try #require(PDFDocument(data: data as Data))
        #expect(pdf.pageCount == 1)
        let page = try #require(pdf.page(at: 0))
        #expect(page.bounds(for: .mediaBox) == paper)
        let words = try #require(page.string)
        // Only the map puts a digit on a line by itself.
        let labels = words.components(separatedBy: .newlines).compactMap(Int.init).sorted()
        #expect(labels == (card.shown?.arrows.map { $0.seat.rawValue } ?? []))
        for i in 0..<page.numberOfCharacters {
            let bounds = page.characterBounds(at: i)
            if !bounds.isEmpty { #expect(paper.insetBy(dx: 28, dy: 28).contains(bounds)) }
        }
        return words.filter { !$0.isWhitespace }
    }

    @Test func coachReadingOnPaper() throws {
        var room = Room(content: content)
        try room.send(Sentences.first)
        try room.lock(.staying(at: room.scene.start(of: .one)), seat: .one, round: room.roundID)
        try room.reveal()
        try room.readRound(room.roundID, .unsure)
        try room.finish(LastLine(leftOpen: true))
        guard case .finished(let card) = room.view else { Issue.record("Missing card"); return }
        let words = try printPage(card, on: letter)
        #expect(words.contains("Thecoachreaditthisway.Thecoachcannottell."))
        #expect(words.contains("Ourreadingwasthatnobodyclearedit."))
        #expect(!words.contains("Tooclosetocall"))
    }

    @Test func teamAndCoachChoice() throws {
        var start = Room(content: content)
        try start.send("Keep watch.", goals: [.ignore])
        for seat in Seat.allCases {
            try start.lock(.staying(at: start.scene.start(of: seat)), seat: seat, round: start.roundID)
        }
        try start.reveal()
        for pick in [false, true] {
            var room = start
            let draft = LastLine(who: "seat 2", withWhat: "a drone", when: "now", skipIf: "they move it")
            try room.finish(draft.cardJob(.ignore, pick: pick))
            guard case .finished(let card) = room.view else { Issue.record("Missing card"); return }
            let png = try cardPicture(CardSheet(card, world: content.world), world: content.world)
            let source = try #require(CGImageSourceCreateWithData(png as CFData, nil))
            let image = try #require(CGImageSourceCreateImageAtIndex(source, 0, nil))
            #expect(image.width == 1224 && image.height == 1584)
            let words = try printPage(card, on: letter)
            let done = "Done means: nobody spends anything on the corner."
            #expect(words.contains((card.text + done).filter { !$0.isWhitespace }))
            #expect(card.shareText.hasPrefix(card.text + "\n" + done + "\n"))
            guard case .finished(let saved) = try Room.Snapshot(room).restore(content).view else {
                Issue.record("Missing saved card"); return
            }
            #expect(saved.shareText.hasPrefix(card.text + "\n" + done + "\n"))
            let nearby = CardSheet(nearby: card.text, habit: card.habit, shown: card.shown)
            #expect(nearby.caption == [done])
            #expect(nearby.shareText.contains(card.text + "\n" + done + "\n"))
            #expect(try printPage(nearby, on: a4).contains((card.text + done).filter { !$0.isWhitespace }))
            if pick {
                #expect(words.contains("Seat2.Thisisyourjob.Checkthecornerwithadrone,now.Skipitiftheymoveit."))
                #expect(words.contains("Seat2checksthecorner."))
                #expect(!words.contains("Coach'spick"))
            } else {
                #expect(words.contains("Teamplan"))
                #expect(!words.contains("drone"))
                for seat in Seat.allCases {
                    #expect(words.contains("Seat\(seat.rawValue).Saveyourabilitiesatthecorner.Staywhereyoustart,asyouchose."))
                }
            }
        }
    }

    @Test func handOffAfterClearingOnTheWay() throws {
        var room = Room(content: content)
        try room.send("Seat 3, clear it.")
        for seat in [Seat.three, .four] {
            try room.lock(.staying(at: room.scene.start(of: seat)), seat: seat, round: room.roundID)
        }
        let path = [Point(x: 7, y: 21), Point(x: 40, y: 19), Point(x: 50, y: 19)]
        try room.lock(Draft(path: path, stamp: Stamp(ability: "Drone", at: 0.75)), seat: .two, round: room.roundID)
        try room.reveal()
        try room.finish(LastLine(who: "Seat 1", withWhat: "a drone", when: "now", skipIf: "their box is gone"))
        guard case .finished(let card) = room.view else { Issue.record("Expected card"); return }
        #expect(card.handOff("the corner") == "You drew the corner. Leave the check to Seat 1.")
        let words = try printPage(card, on: letter)
        #expect(words.contains("Seat2.LeavethecheckatthecornertoSeat1.GonearMiddlegap,asyoudrewit."))
        #expect(words.contains("Seat3.Staywhereyoustart,asyouchose."))
        #expect(words.contains("Seat4.Nochangeforyou.Staywhereyoustart,asyouchose."))
    }

    @Test func allFiveAndLongestWords() throws {
        let sentence = String(repeating: "M", count: 140) + " " + String(repeating: "M", count: 59)
        let tool = String(repeating: "W", count: 140)
        let time = String(repeating: "N", count: 140)
        let skip = "their " + String(repeating: "X", count: 134)
        var room = Room(content: content)
        try room.send(sentence, goals: [.ignore])
        for seat in Seat.allCases {
            try room.lock(content.walk(seat, to: "Long gate", in: room.scene.id), seat: seat, round: room.roundID)
        }
        try room.reveal()
        try room.finish(LastLine(who: "Seat 2", withWhat: tool, when: time, skipIf: skip))
        guard case .finished(let card) = room.view else { Issue.record("Expected card"); return }
        #expect(card.shown?.arrows.count == 5)
        for paper in [letter, a4] {
            let words = try printPage(card, on: paper)
            let h = card.habit
            for fact in [card.text, sentence, h.stillTrue, "Made-up", "All five are you.", "Long gate",
                         "Early: The Geese set the alarm box here in", "Later: The Geese set the alarm box here in", "Other teams", Sentences.cardGuide, "Do they still do this?"] + Seat.allCases.map({ "Seat \($0.rawValue)." }) {
                #expect(words.contains(fact.filter { !$0.isWhitespace }))
            }
            for count in [h.early, h.later, h.others] {
                #expect(words.contains("\(count.share), \(count.dates)".filter { !$0.isWhitespace }))
            }
            #expect(!words.contains("Noanswer"))
            #expect(words.contains("1personalone.Allfiveareyou.1round."))

            // Test the renderer beyond the form, which accepts only seat labels for "who".
            var longest = card.line
            longest.who = String(repeating: "W", count: 140)
            let stress = Card(line: longest, habit: h, result: .met, shown: card.shown)
            let full = try printPage(stress, on: paper)
            #expect(full.contains(longest.text.filter { !$0.isWhitespace }))
            #expect(full.contains(sentence.filter { !$0.isWhitespace }))
        }
    }

    @Test func heldMissingAndLeftOpen() throws {
        var room = Room(content: content)
        try room.send("Keep watch.")
        try room.lock(.staying(at: room.scene.start(of: .one)), seat: .one, round: room.roundID)
        try room.reveal()
        try room.finish(LastLine(who: "Seat 4", withWhat: "unused", leftOpen: true))
        guard case .finished(let card) = room.view else { Issue.record("Expected card"); return }
        #expect(card.shown?.arrows.map(\.hold) == [true])
        let words = try printPage(card, on: letter)
        #expect(words.contains("Stillopen:nobodyhasthisjob."))
        #expect(words.contains("Seat1.Staywhereyoustart."))
        for n in 2...5 { #expect(words.contains("Seat\(n).Noarrowfromyouinthisone.")) }
        #expect(!words.contains("unused"))
        let close = Card(line: card.line, habit: card.habit, result: .uncertain, shown: card.shown)
        let closeWords = try printPage(close, on: a4)
        #expect(closeWords.contains("Thedrawingdidnotsettleit.Stillopen:nobodyhasthisjob."))
        #expect(words.contains("Roundrecap"))
        #expect(words.contains("Answersyouwouldbehappywithwerelockedat"))
        guard case .finished(let saved) = try Room.Snapshot(room).restore(content).view else { Issue.record("Missing card"); return }
        #expect(!saved.lockLine.contains("locked at"))
        // The coach may give the job to somebody who drew nothing. The assignment is separate from their arrow.
        let job = LastLine(who: "Seat 2", withWhat: "a drone", when: "before anyone goes in", skipIf: "their alarm box is gone")
        let given = try printPage(Card(line: job, habit: card.habit, result: .met, shown: card.shown), on: letter).lowercased()
        #expect(given.contains("seat2.noanswer.thisisyourjob.checkthecornerwithadrone"))
        #expect(given.contains("seat3.nochangeforyou.noarrowfromyouinthisone.") && !given.contains("seat3.nochangeforyou.noarrowfromyouinthisone.check"))
        let gone = try #require(content.habits.first { $0.state == .dead })
        let old = Card(line: card.line, habit: gone, result: .missed, shown: card.shown, seenBefore: true)
        let oldWords = try printPage(old, on: letter)
        #expect(oldWords.contains("Stillopen:nobodyhasthisjob."))
        #expect(oldWords.contains("Skipthischeckunlessyouseeit."))
        #expect(oldWords.contains("Yousawthisroundbefore."))
    }
}
