import Foundation
import Testing
@testable import DuckKit

private func sample(_ name: String, _ side: String = "server") throws -> String {
    let url = repo.appending(path: "contracts/fixtures/\(side)/\(name).json")
    let data = try JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any]
    try #require(data?["madeUp"] as? Bool == true)
    return String(decoding: try JSONSerialization.data(withJSONObject: data?["msg"] as Any), as: UTF8.self)
}

private struct Desk {
    var room = LiveSeat(coachToken: "made-up-token-3", packedMaps: ["Teapot"])
    var time = 0.0
    var wall = LiveSeat.matchEnd.addingTimeInterval(-1)

    @discardableResult mutating func give(_ event: LiveSeat.Event) -> [LiveSeat.Effect] {
        room.step(event, at: time, wall: wall)
    }

    @discardableResult mutating func receive(_ text: String) throws -> [LiveSeat.Effect] {
        let event = try #require(room.event(text))
        return give(event)
    }

    mutating func join() throws {
        give(.start)
        let hello = give(.opened)
        #expect(hello == [.send(.key("made-up-token-3"))])
        let welcome = try sample("welcome").replacingOccurrences(of: #""role":3"#, with: #""role":"coach""#)
        let receipt = try receive(welcome)
        #expect(receipt.isEmpty)
    }
}

@Test func coachReadingMessages() throws {
    let cases: [(CoachReading?, String)] = [
        (.seats([.two]), "[2]"), (.seats([.one, .two]), "[1,2]"),
        (.seats([]), "[]"), (.unsure, #""unsure""#), (nil, "null")
    ]
    for (choice, value) in cases {
        let action = CoachAction.readRound("made-up-round-1", choice)
        let encoder = JSONEncoder()
        encoder.outputFormatting = .sortedKeys
        let text = String(decoding: try encoder.encode(action), as: UTF8.self)
        #expect(text == #"{"coachReading":\#(value),"roundId":"made-up-round-1","type":"coach-reading"}"#)
    }
}

@Test func coachReadingFitsOnlyTheCurrentReveal() throws {
    var desk = Desk()
    try desk.join()
    let action = CoachAction.readRound("made-up-round-1", .unsure)
    try desk.receive(sample("view-coach-waiting"))
    #expect(!action.fits(desk.room.coachPage, desk.room.view, at: desk.wall))
    try desk.receive(sample("view-revealed"))
    #expect(action.fits(nil, desk.room.view, at: desk.wall))
    #expect(!CoachAction.readRound("made-up-round-2", nil).fits(nil, desk.room.view, at: desk.wall))
    #expect(!CoachAction.readRound("made-up-round-1", .seats([.five])).fits(nil, desk.room.view, at: desk.wall))
}

@Test func coachReadingWaitsForTheRoomBeforeSuggestingASeat() throws {
    var desk = Desk()
    try desk.join()
    let content = try madeUp()
    func suggestion(_ room: LiveSeat) -> String? {
        guard case .revealed(let now, _, _) = room.view else { return nil }
        return now.reveal(in: content).suggestedLine.who
    }
    try desk.receive(sample("view-revealed"))
    let read = CoachAction.readRound("made-up-round-1", .seats([.two]))
    #expect(desk.give(.command(read)) == [.post(read)])
    #expect(desk.give(.command(read)).isEmpty)
    #expect(suggestion(desk.room) == "Seat 1")
    try desk.receive(sample("view-revealed-corrected"))
    #expect(suggestion(desk.room) == "Seat 2")
    let undo = CoachAction.readRound("made-up-round-1", nil)
    #expect(desk.give(.command(undo)) == [.post(undo)])
    #expect(suggestion(desk.room) == "Seat 2")
    try desk.receive(sample("view-revealed"))
    #expect(suggestion(desk.room) == "Seat 1")
}

@Test func liveCountdownCoachWaitsOnlyOnTheLiveTransition() throws {
    var desk = Desk()
    try desk.join()
    try desk.receive(sample("view-coach-waiting"))
    try desk.receive(sample("view-revealed"))
    #expect(desk.room.wakeAt == 0.6)
    #expect(desk.room.countdown == 3)
    desk.give(.pause)
    try desk.join()
    try desk.receive(sample("view-revealed"))
    #expect(desk.room.wakeAt == 15)
}

@Test func liveCountdownDoesNotCoverACoachRefusal() throws {
    var desk = Desk()
    try desk.join()
    try desk.receive(sample("view-coach-waiting"))
    try desk.receive(sample("refused"))
    try desk.receive(sample("view-revealed"))
    #expect(desk.room.fault?.field == "roundId")
    #expect(desk.room.countdown == nil)
}

@Test func onlineCoachRefusalSurvivesView() throws {
    var desk = Desk()
    try desk.join()
    try desk.receive(sample("view-writing"))
    try desk.receive(sample("refused"))
    try desk.receive(sample("view-writing"))
    #expect(desk.room.fault?.why == "The words changed after you drew this.")
    #expect(desk.room.fault?.fix == "Read the new words and draw again.")
}

@Test func onlineCoachReconnectAndExpiry() throws {
    var desk = Desk()
    try desk.join()
    try desk.receive(sample("view-lobby-coach"))
    #expect(desk.room.status == .online)
    #expect(!desk.room.hasMatch)
    desk.give(.lost(4010))
    desk.time = 1
    #expect(desk.give(.tick) == [.connect])
    try desk.join()
    try desk.receive(sample("view-writing").replacingOccurrences(of: #""madeUp":true"#, with: #""madeUp":false"#))
    #expect(desk.room.hasMatch)
    desk.give(.pause)
    desk.wall = LiveSeat.matchEnd
    #expect(desk.give(.tick).contains(.forget))
    #expect(desk.room.matchEnded)
}

@Test func onlineCoachOnlyGetsCounts() throws {
    var desk = Desk()
    try desk.join()
    let old = try sample("view-revealed-compare").replacingOccurrences(of: #""basis":"#, with: #""feel":"sure","basis":"#)
    try desk.receive(old)
    guard case .revealed(let now, let before?, let control) = desk.room.view else {
        Issue.record("Missing coach comparison")
        return
    }
    for round in [now, before, control].compactMap({ $0 }) {
        #expect(round.reasons.allSatisfy { $0.reason.feel == nil })
    }
    #expect(now.feelCount?.sure == 1)
}

@Test func onlineCoachButtons() throws {
    let id = "made-up-round-1"
    let plan = LastLine(who: "Seat 1", withWhat: "drone", when: "before the entry", skipIf: "the kettle is already clear")
    let cases: [(String, String, CoachAction)] = [
        ("lobby-coach", "pick", .pick("made-up-habit-1")),
        ("writing", "seal", .seal(id, "Someone clear the kettle first.", [.oneClears, .goAround])),
        ("coach-waiting", "reveal", .reveal(id)),
        ("revealed", "next", .next(id)),
        ("revealed", "finish", .finish(id, plan))
    ]
    for (page, name, action) in cases {
        var desk = Desk()
        try desk.join()
        try desk.receive(sample("view-" + page))
        let effects = desk.give(.command(action))
        guard case .post(let message) = effects.first else {
            Issue.record("No message for \(name)")
            continue
        }
        // The sample includes a fine grade. The website's three checkboxes all mark best.
        let expected = try sample(name, "client").replacingOccurrences(of: #""fine""#, with: #""best""#)
        let sent = try JSONSerialization.jsonObject(with: JSONEncoder().encode(message)) as? NSDictionary
        #expect(sent == (try JSONSerialization.jsonObject(with: Data(expected.utf8)) as? NSDictionary))
        #expect(desk.give(.command(action)).isEmpty)
    }
}

@Test func onlineCoachNeverReplaysOldWords() throws {
    var desk = Desk()
    try desk.join()
    try desk.receive(sample("view-writing"))
    let seal = CoachAction.seal("made-up-round-1", "Go around.", [.goAround])
    #expect(desk.give(.command(seal)) == [.post(seal)])
    desk.give(.pause)
    try desk.join()
    let effects = try desk.receive(sample("view-writing-again"))
    #expect(effects.isEmpty)
    #expect(desk.give(.command(seal)).isEmpty)
    guard case .writing(let round, let before) = desk.room.coachPage else {
        Issue.record("Missing similar round")
        return
    }
    #expect(round.id == "made-up-round-2")
    #expect(before?.round.id == "made-up-round-1")
}

@Test func onlineCoachTicket() throws {
    let site = RoomSite("https://example.org/", debug: false)
    let values = (0...7).map { String(repeating: String($0), count: 22) }
    let body: [String: Any] = ["madeUp": true, "roomId": values[0], "coachToken": values[1],
                               "screenCode": values[2], "seatCodes": Array(values.suffix(5))]
    let ticket = try CoachTicket.created(JSONSerialization.data(withJSONObject: body), site: site)
    var coach = ticket
    coach.notes.taken = [.two]
    let failed = coach.offering(.one, lobby: false) { _ in false }
    #expect(failed == nil && coach.unused.contains { $0.seat == .one })
    var savedInvite: [String]?
    let offered = coach.offering(.one, lobby: false) { next in
        savedInvite = try? next.stored(match: false)
        return savedInvite != nil
    }
    coach = try #require(offered)
    let storedInvite = try CoachTicket(saved: #require(savedInvite), site: site)
    #expect(!storedInvite.unused.contains { $0.seat == .one })
    #expect(coach.offering(.one, lobby: false) { _ in true } == nil)
    var desk = Desk()
    try desk.join()
    try desk.receive(sample("view-writing"))
    guard case .writing(let round, _) = desk.room.coachPage else { Issue.record("Expected writing"); return }
    coach.notes.draft = .init(round, words: "Stay here.", goals: [])
    let reopened = try CoachTicket(saved: coach.stored(match: false), site: site)
    #expect(reopened.unused.map(\.seat) == [.three, .four, .five])
    #expect(reopened.notes.draft?.words == "Stay here.")
    let stored = try coach.stored(match: true)
    for value in ["draft", round.scene.id, "Stay here."] {
        #expect(!stored.joined().contains(value))
    }
    #expect(coach.notes.draft?.words == "Stay here.")
    var marked = try CoachTicket(saved: stored, site: site)
    marked.notes.draft = coach.notes.draft
    #expect(try !marked.stored(match: false).joined().contains(round.scene.id))
    try desk.receive(sample("view-writing").replacingOccurrences(of: #""madeUp":true"#, with: #""madeUp":false"#))
    guard case .writing(let other, _) = desk.room.coachPage else { Issue.record("Expected writing"); return }
    #expect(!other.scene.madeUp)
    coach.notes.draft = .init(other, words: "Stay here.", goals: [])
    #expect(try !coach.stored(match: false).joined().contains(other.scene.id))
    #expect(reopened.notes.draft?.goals.isEmpty == true)
    #expect(try CoachTicket(saved: ticket.saved, site: site).unused.isEmpty)
    let place = ServerMsg.Place(seat: .one, joined: false, code: values[3])
    let url = try #require(ticket.link(place))
    let player = try site.universalLink(url)
    #expect(ticket.saved.count == 10)
    #expect(ticket.saved.last == values[2])
    #expect(ticket.screenLink == URL(string: "https://example.org/screen#\(values[0]).\(values[2])"))
    #expect(player.socket == ticket.invite.socket)
    #expect(player.code == values[3])
    #expect(ticket.link(.init(seat: .one, joined: true, code: values[3])) == nil)
    #expect(ticket.link(.init(seat: .one, joined: false, code: values[1])) == nil)
    #expect(ticket.invite.socket.fragment == nil)
    #expect(try CoachTicket(saved: ticket.saved, site: site).invite.socket == player.socket)
    #expect(throws: (any Error).self) { try CoachTicket(saved: ticket.saved, site: RoomSite("https://example.net", debug: false)) }

    let old = try CoachTicket(saved: Array(ticket.saved.dropLast()), site: site)
    #expect(old.saved.count == 9)
    #expect(old.screenLink == nil)
}

@Test func onlineCoachTicketRefusesBadScreenCodesAndKeepsThemOutOfDescription() throws {
    let site = RoomSite("https://example.org/", debug: false)
    let values = (0...7).map { String(repeating: String($0), count: 22) }
    let saved = [site.origin, values[0], values[1], "new"] + Array(values.suffix(5)) + [values[2]]

    var broken = saved
    broken[9] = "broken"
    #expect(throws: (any Error).self) { try CoachTicket(saved: broken, site: site) }

    var repeated = saved
    repeated[9] = saved[4]
    #expect(throws: (any Error).self) { try CoachTicket(saved: repeated, site: site) }

    let ticket = try CoachTicket(saved: saved, site: site)
    #expect(!ticket.description.contains(values[2]))
}

@Test func onlineCoachClosedRoomClearsLobby() throws {
    var desk = Desk()
    try desk.join()
    try desk.receive(sample("view-lobby-coach"))
    guard case .lobby = desk.room.coachPage else { Issue.record("Expected open seats"); return }
    let effects = desk.give(.lost(4004))
    #expect(effects.contains(.forget))
    if desk.room.coachPage != nil { Issue.record("Closed room kept the seat codes") }
    #expect(desk.room.status == .stopped)
}

@Test func onlineCoachWaitsForRevealAndStopsAtCard() throws {
    var desk = Desk()
    try desk.join()
    try desk.receive(sample("view-coach-waiting"))
    guard case .waiting(let round, _, _, let from) = desk.room.coachPage else {
        Issue.record("Expected the lock count")
        return
    }
    let reveal = CoachAction.reveal(round.id)
    desk.wall = from.addingTimeInterval(-1)
    #expect(desk.give(.command(reveal)).isEmpty)
    desk.wall = from
    #expect(desk.give(.command(reveal)) == [.post(reveal)])
    try desk.receive(sample("view-revealed"))
    let end = try desk.receive(sample("view-finished"))
    #expect(end.contains(.forget))
    #expect(desk.room.status == .finished)
    #expect(desk.give(.command(.next(round.id))).isEmpty)
}

@Test func onlineCoachOldWritingHidesConfidence() throws {
    var desk = Desk()
    try desk.join()
    try desk.receive(sample("view-writing-again").replacingOccurrences(of: #""basis":"#, with: #""feel":"sure","basis":"#))
    guard case .writing(_, let before?) = desk.room.coachPage else { Issue.record("Expected the last round"); return }
    #expect(before.feelCount?.sure == 1)
    #expect(before.reasons.allSatisfy { $0.reason.feel == nil })
}

@Test func aSlowPhoneClockWaitsThirtySecondsAtMost() throws {
    var desk = Desk()
    let page = try sample("view-coach-waiting")
    guard case .coachView(.waiting(let round, _, _, let from)) = desk.room.event(page) else {
        Issue.record("Missing waiting page")
        return
    }
    desk.wall = from.addingTimeInterval(-3600)
    try desk.join()
    try desk.receive(page)
    desk.wall += 20
    // Each lock sends the page again. That may not start the wait again.
    try desk.receive(page)
    #expect(desk.give(.command(.reveal(round.id))).isEmpty)
    desk.wall += 10
    #expect(desk.give(.command(.reveal(round.id))) == [.post(.reveal(round.id))])
}

@Test func pickAgainOnlyBeforeTheFirstSeal() throws {
    var desk = Desk()
    try desk.join()
    let pick = CoachAction.pick("made-up-habit-1")
    for (name, allowed) in [("view-writing", true), ("view-coach-waiting", false), ("view-writing-again", false)] {
        try desk.receive(sample(name))
        #expect(pick.fits(desk.room.coachPage, desk.room.view, at: desk.wall) == allowed)
    }
}
