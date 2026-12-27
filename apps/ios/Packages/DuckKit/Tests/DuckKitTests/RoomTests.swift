import Testing
import DuckKit

// No @testable here on purpose: these tests see only what a screen can see.
@Suite("The rules of a practice room") struct RoomTests {
    let content: Content
    init() throws { content = try madeUp() }

    func drawing(_ words: String = "Clear the box before we go in.") throws -> Room {
        var room = Room(content: content)
        try room.send(words)
        return room
    }

    func lockAll(_ room: inout Room, to place: String = "Long gate") throws {
        for seat in Seat.allCases {
            try room.lock(content.walk(seat, to: place, in: room.scene.id), seat: seat, round: room.roundID)
        }
    }

    @Test func theCoachWritesFirstAndSeesOnlyTheEarlyCount() throws {
        let room = Room(content: content)
        guard case .writing(let page) = room.view else { Issue.record("not writing"); return }
        #expect(page.notes.text == "The Geese set the alarm box here in 30 of 50 rounds.")
        #expect(page.notes.early.dates == "Jan 10, 2030 to Apr 10, 2030")
        #expect(!String(reflecting: page).contains("2030-06-10"))
    }

    @Test func anEmptyOrVeryLongSentenceIsRefused() {
        for words in ["", "  \n ", "?!.", String(repeating: "a", count: 201)] {
            var room = Room(content: content)
            #expect(throws: Refusal(why: "Write one sentence first.", fix: "Keep it under 200 letters.")) { try room.send(words) }
        }
    }

    @Test func seatsComeInOrderOneToFive() throws {
        var room = try drawing()
        var order: [Seat] = []
        while case .drawing(let page) = room.view, let seat = page.next {
            order.append(seat)
            try room.lock(content.walk(seat, to: "Long gate", in: room.scene.id), seat: seat, round: room.roundID)
        }
        #expect(order == Seat.allCases)
        guard case .drawing(let page) = room.view else { Issue.record("not drawing"); return }
        #expect(page.next == nil)
        #expect(page.locked == Seat.allCases)
    }

    @Test func aSecondLockChangesNothing() throws {
        var room = try drawing()
        let first = try content.walk(.one, to: "Long gate", in: room.scene.id)
        try room.lock(first, seat: .one, round: room.roundID)
        try room.lock(content.walk(.one, to: "Garden", in: room.scene.id, leaveAt: 5), seat: .one, round: room.roundID)
        try room.reveal()
        guard case .revealed(let now, _) = room.view else { Issue.record("not revealed"); return }
        #expect(now.answers.count == 1)
        #expect(now.answers.first?.draft == first)
    }

    @Test func anEmptyDrawingADotAndATinyLineAreRefused() throws {
        var room = try drawing()
        let start = room.scene.start(of: .one)
        let none = Refusal(why: "There is no path yet.", fix: "Drag from your dot to where you would go, or choose a place.")
        let short = Refusal(why: "That path is too short to read.", fix: "Drag a little further.")
        #expect(throws: none) { try room.lock(Draft(path: []), seat: .one, round: room.roundID) }
        #expect(throws: none) { try room.lock(Draft(path: [start]), seat: .one, round: room.roundID) }
        #expect(throws: short) { try room.lock(Draft(path: [start, Point(x: start.x + 0.5, y: start.y)]), seat: .one, round: room.roundID) }
        guard case .drawing(let page) = room.view else { Issue.record("not drawing"); return }
        #expect(page.locked.isEmpty)
    }

    @Test func aPathMustStartAtTheDotAndMayNotCrossAWall() throws {
        var room = try drawing()
        let start = room.scene.start(of: .one)
        #expect(throws: Refusal(why: "The path must start at your dot.", fix: "Drag from your dot.")) {
            try room.lock(Draft(path: [Point(x: 1, y: 1), Point(x: 9, y: 9)]), seat: .one, round: room.roundID)
        }
        #expect(throws: Refusal(why: "That path goes through a wall.", fix: "Go around it.")) {
            try room.lock(Draft(path: [start, Point(x: 40, y: 6)]), seat: .one, round: room.roundID)
        }
        #expect(throws: Refusal(why: "That line is too long to read.", fix: "Draw one line to where you would go.")) {
            let scribble = (0...content.constants.maxPoints).map { Point(x: start.x + Double($0 % 2), y: start.y) }
            try room.lock(Draft(path: scribble), seat: .one, round: room.roundID)
        }
    }

    @Test func aLockedArrowNeverShowsBeforeTheReveal() throws {
        var room = try drawing()
        let start = room.scene.start(of: .one)
        let secret = Draft(path: [start, Point(x: 11.6180, y: 5.7721)], leaveAt: 3, stamp: Stamp(ability: "SecretMark", at: 0.5))
        try room.lock(secret, seat: .one, round: room.roundID)
        let before = String(reflecting: room.view)
        #expect(before.contains("Clear the box"))
        for leak in ["11.618", "5.7721", "SecretMark"] { #expect(!before.contains(leak)) }

        try room.reveal()
        let after = String(reflecting: room.view)
        for shown in ["11.618", "5.7721", "SecretMark"] { #expect(after.contains(shown)) }
    }

    @Test func revealNeedsOneArrowAndNeverMakesUpTheRest() throws {
        var room = try drawing()
        #expect(throws: Refusal(why: "Nobody has drawn yet.", fix: "Lock one arrow first.")) { try room.reveal() }
        try room.lock(content.walk(.one, to: "Long gate", in: room.scene.id), seat: .one, round: room.roundID)
        try room.reveal()
        guard case .revealed(let now, let before) = room.view else { Issue.record("not revealed"); return }
        #expect(now.answers.map(\.seat) == [.one])
        #expect(now.missing == [.two, .three, .four, .five])
        #expect(now.missingLine == "No answer from seat 2, seat 3, seat 4, seat 5.")
        #expect(before == nil)
    }

    @Test func theSimilarRoundIsADifferentRound() throws {
        var room = try drawing()
        let first = room.scene
        let firstRound = room.roundID
        try lockAll(&room)
        try room.reveal()
        try room.next()
        #expect(room.scene.id != first.id)
        #expect(room.roundID != firstRound)
        for seat in Seat.allCases { #expect(room.scene.start(of: seat) != first.start(of: seat)) }

        try room.send("Seat 2 clears the box with a drone.")
        guard case .drawing(let page) = room.view else { Issue.record("not drawing"); return }
        #expect(page.locked.isEmpty)
        #expect(page.next == .one)

        // An arrow for the old words never counts for the new ones.
        #expect(throws: Refusal(why: "The words changed while you were drawing.", fix: "Look at the new sentence and draw again.")) {
            try room.lock(content.walk(.one, to: "Long gate", in: first.id), seat: .one, round: firstRound)
        }
        try lockAll(&room, to: "Garden")
        try room.reveal()
        guard case .revealed(let now, let before) = room.view else { Issue.record("not revealed"); return }
        #expect(before?.round.scene.id == first.id)
        #expect(before?.kind == .first)
        #expect(now.kind == .newWords)
    }

    @Test func theSameWordsAgainAreCalledThat() throws {
        var room = try drawing("Clear the box.")
        try lockAll(&room)
        try room.reveal()
        try room.next()
        try room.send("  clear THE box ")
        try lockAll(&room)
        try room.reveal()
        guard case .revealed(let now, _) = room.view else { Issue.record("not revealed"); return }
        #expect(now.kind == .sameWords)
    }

    @Test func stepsOutOfOrderAreRefused() throws {
        var room = Room(content: content)
        #expect(throws: Refusal.self) { try room.reveal() }
        #expect(throws: Refusal.self) { try room.next() }
        #expect(throws: Refusal.self) { try room.lock(Draft(path: []), seat: .one, round: room.roundID) }
        try room.send("Go.")
        #expect(throws: Refusal.self) { try room.send("Go again.") }
        #expect(throws: Refusal.self) { try room.next() }
    }

    @Test func theCardIsTheCoachsOwnLine() throws {
        var room = try drawing()
        try lockAll(&room)
        try room.reveal()
        #expect(throws: Refusal(why: "The line needs who, with what, when, and when to skip it.", fix: "Fill in all four.")) {
            try room.finish(LastLine(who: "Seat 2", withWhat: "", when: "first", skipIf: "it is gone"))
        }
        try room.finish(LastLine(who: "Seat 2", withWhat: "a drone", when: "before anyone goes in", skipIf: "you see it is not there"))
        guard case .finished(let card) = room.view else { Issue.record("not finished"); return }
        #expect(card.line.text == "Seat 2 checks it with a drone, before anyone goes in. Skip it if you see it is not there.")
        #expect(card.habit.later.share == "12 of 20 rounds")
        #expect(card.shareText.contains("Jan 10, 2030 to Apr 10, 2030"))
        #expect(card.shareText.contains("May 10, 2030 to Jun 10, 2030"))
        #expect(card.shareText.contains("made up"))
    }

    @Test func leavingItOpenNeedsNoNames() throws {
        var room = try drawing()
        try lockAll(&room)
        try room.reveal()
        try room.finish(LastLine(leftOpen: true))
        guard case .finished(let card) = room.view else { Issue.record("not finished"); return }
        #expect(card.line.text == "Still open: nobody has this job.")
    }
}
