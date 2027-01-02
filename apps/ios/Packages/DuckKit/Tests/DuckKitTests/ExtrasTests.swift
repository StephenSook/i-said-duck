import DuckKit
import Foundation
import Testing

@Suite struct ExtrasTests {
    @Test func onlyAnEmptyPadShowsDrag() {
        #expect(PhoneHints.showDrag(points: 0, holding: false))
        #expect(PhoneHints.showDrag(points: 1, holding: false))
        #expect(!PhoneHints.showDrag(points: 2, holding: false))
        #expect(!PhoneHints.showDrag(points: 1, holding: true))
    }

    @Test func onlyWaitingPagesShowKeepOpen() {
        for notice in [LockNotice.room, .locked(1, 5)] {
            #expect(notice.showKeepOpen(waiting: true))
            #expect(!notice.showKeepOpen(waiting: false))
        }
        #expect(!LockNotice.opened.showKeepOpen(waiting: true))
    }

    @Test func privateWordsWaitForTheReveal() throws {
        var room = Room(content: try madeUp())
        #expect(room.bigScreen == .ready)
        let words = Sentences.first + " Private words."
        try room.send(words, goals: [.goAround])
        let waiting = room.bigScreen
        #expect(waiting == .waiting(nil))
        #expect(BigScreen.waitingText == "Getting the answers. Waiting for the others.")
        try room.lock(.staying(at: room.scene.start(of: .two), using: "Private mark"), seat: .two, round: room.roundID)
        #expect(room.bigScreen == waiting)
        #expect(room.bigScreen.finishedLine == nil)
        #expect(room.bigScreen.coachNotice(locked: 1, total: 5)?.text == "Room open. 1 of 5 locked.")
        try room.reveal()
        guard case .open(let map) = room.bigScreen else { Issue.record("Missing map"); return }
        #expect(map.words == words)
        #expect(map.arrows.map(\.seat) == [.two])
        #expect(map.arrows.first?.hold == true)
        #expect(room.bigScreen.finishedLine == nil)
        #expect(room.bigScreen.coachNotice(locked: 1, total: 5)?.text == "The arrows are open.")
        try room.next()
        #expect(room.bigScreen == .ready)
        try room.send("Wait.")
        #expect(room.bigScreen == .waiting(nil))
    }

    @Test func onlyTheFinishedLineGoesToTheWidget() throws {
        var room = Room(content: try madeUp())
        try room.send(Sentences.first)
        guard case .waiting(let sentence) = room.bigScreen else { Issue.record("Not waiting"); return }
        #expect(sentence?.text == Sentences.first)
        for seat in Seat.allCases {
            try room.lock(.staying(at: room.scene.start(of: seat)), seat: seat, round: room.roundID)
        }
        #expect(room.bigScreen.finishedLine == nil)
        try room.reveal()
        try room.finish(LastLine(leftOpen: true))
        guard case .finished(let card) = room.view else { Issue.record("Missing card"); return }
        let line = try #require(room.bigScreen.finishedLine)
        #expect(line.text == card.text)
        #expect(line.madeUp)
        #expect(room.bigScreen.coachNotice(locked: 5, total: 5) == nil)
        let keys = try #require(JSONSerialization.jsonObject(with: JSONEncoder().encode(line)) as? [String: Any])
        #expect(Set(keys.keys) == ["madeUp", "text"])
    }

    @Test func builtInRetryAndSmallChanges() throws {
        var room = Room(content: try madeUp())
        try room.send(Sentences.first)
        try room.lock(.staying(at: room.scene.start(of: .one)), seat: .one, round: room.roundID)
        try room.reveal()
        guard case .revealed(let shown, _) = room.view else { Issue.record("Expected reveal"); return }
        let when = try #require(shown.rewords.when)
        try room.next()
        try room.send(when)
        guard case .waiting(let sentence) = room.bigScreen else { Issue.record("Not waiting"); return }
        #expect(sentence?.text == when)
        #expect(room.bigScreen.hidingEdits(true) == .waiting(nil))
        #expect(BuiltInSentence(when + "!", content: room.content) == nil)
    }

    @Test func liveWidgetNeverCopiesThePersonalLine() throws {
        let count = #"{"hits":1,"rounds":2,"from":"2030-01-01","to":"2030-01-02"}"#
        let json = """
        {"madeUp":true,"phase":"finished","line":"Wait.","mine":"My own words.",
         "card":{"who":"","withWhat":"","when":"","skipIf":"","leftOpen":true,"early":\(count),"later":\(count),"others":\(count)}}
        """
        let view = try JSONDecoder().decode(ServerMsg.View.self, from: Data(json.utf8))
        #expect(view.notice == nil)
        let line = try #require(view.finishedLine)
        #expect(line.text == "Wait.")
        let data = try JSONEncoder().encode(line)
        let keys = try #require(JSONSerialization.jsonObject(with: data) as? [String: Any])
        #expect(Set(keys.keys) == ["madeUp", "text", "expires"])
        let expiry = try #require(line.expires)
        #expect(line.visible(at: expiry.addingTimeInterval(-1)))
        #expect(!line.visible(at: expiry))
    }

    @Test func playerNoticesHaveNoNumbers() throws {
        let view = ServerMsg.View.waiting
        #expect(view.notice?.text == "Room open.")
        #expect(view.finishedLine == nil)
        #expect(LockNotice.opened.text == "The arrows are open.")
        #expect(LockNotice.locked(3, 5).text == "Room open. 3 of 5 locked.")
    }

    @Test func shareOnlyPlayerLinksFromOurServer() {
        let site = RoomSite("https://example.org", debug: true)
        let pair = String(repeating: "a", count: 22) + "." + String(repeating: "b", count: 22)
        let good = site.origin + "/play#" + pair
        #expect(site.playerLink(good)?.absoluteString == good)
        for prefix in ["https://example.org/coach#", "https://other.test/play#", "http://localhost/play#",
                       "isaidduck-nearby:1:", "https://example.org/play?key=1#"] {
            #expect(site.playerLink(prefix + pair) == nil)
        }
        #expect(RoomSite("", debug: true).playerLink(good) == nil)
    }

    @Test func silenceShowsOnlyForTheTryThatIsStillWaiting() {
        let first = UUID(), second = UUID()
        var silence = SpeechSilence()
        silence.start(first)
        #expect(!silence.shows)
        silence.timeUp(first)
        #expect(silence.shows)
        silence.end()
        #expect(!silence.shows)
        silence.timeUp(first)
        #expect(!silence.shows)
        silence.start(first)
        silence.start(second)
        silence.timeUp(first)
        #expect(!silence.shows)
        silence.timeUp(second)
        #expect(silence.shows)
    }

    @Test func typingStopsLateSpeech() {
        var speech = SpeechDraft("Start")
        #expect(speech.take("Go", current: "Start") == "Go")
        #expect(speech.take("Go now", current: "Wait") == nil)
        #expect(speech.take("Go again", current: "Go") == nil)
    }
}
