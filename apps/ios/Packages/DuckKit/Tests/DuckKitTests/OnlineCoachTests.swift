import Foundation
import Testing
@testable import DuckKit

private func sample(_ name: String, _ side: String = "server") throws -> String {
    let url = repo.appending(path: "contracts/fixtures/\(side)/\(name).json")
    let data = try JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any]
    try #require(data?["madeUp"] as? Bool == true)
    return String(decoding: try JSONSerialization.data(withJSONObject: data?["msg"] as Any), as: UTF8.self)
}

// madeUp: true
private let sealed = Calendar(identifier: .iso8601).date(from: DateComponents(timeZone: .gmt, year: 2026, month: 12, day: 31, hour: 17, minute: 42, second: 10))!

private func waitingMessage(_ goals: [[String: String]], sealHash: String = String(repeating: "0", count: 11) + "1" + String(repeating: "0", count: 52)) throws -> String {
    let data = try JSONSerialization.jsonObject(with: Data(sample("view-coach-waiting").utf8)) as! [String: Any]
    var view = data["view"] as! [String: Any]
    var round = view["round"] as! [String: Any]
    round["sealedAt"] = sealed.formatted(.iso8601.year().month().day().time(includingFractionalSeconds: true).timeZone(separator: .colon))
    round["sealHash"] = sealHash
    view["round"] = round
    view["goals"] = goals
    var message = data
    message["view"] = view
    return String(decoding: try JSONSerialization.data(withJSONObject: message), as: UTF8.self)
}

private struct Desk {
    var room = LiveSeat(coachToken: "made-up-token-3", packedMaps: ["Teapot"])
    var time = 0.0
    var wall = LiveSeat.matchEnd.addingTimeInterval(-1)

    @discardableResult mutating func give(_ event: LiveSeat.Event) -> [LiveSeat.Effect] {
        room.step(event, at: time, wall: wall)
    }

    @discardableResult mutating func receive(_ text: String) throws -> [LiveSeat.Effect] {
        guard let event = room.event(text) else { throw CocoaError(.fileReadCorruptFile) }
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
    guard case .waiting(let round, _, _, let from, _) = desk.room.coachPage else {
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

@Test func onlineCoachWaitingShowsTheSealedGoals() throws {
    let cases: [([[String: String]], String)] = [
        ([["how": "clear-with-ability", "who": "one"]], "One person clears it with an ability."),
        ([["how": "clear-with-ability", "who": "one"], ["how": "go-around", "who": "any"]],
         "One person clears it with an ability. Everyone goes around it.")
    ]
    for (goals, words) in cases {
        var desk = Desk()
        try desk.join()
        try desk.receive(waitingMessage(goals))
        guard case .waiting(_, _, _, _, let line) = desk.room.coachPage else {
            Issue.record("Expected the lock line on the waiting page")
            return
        }
        let clock = DateFormatter()
        clock.locale = Locale(identifier: "en_US_POSIX")
        clock.dateFormat = "h:mm a"
        #expect(line == "Locked at \(clock.string(from: sealed)), before anyone drew: \(words) Code 2222 2223")
    }
}

@Test func onlineCoachWaitingWithNoGoalsShowsNoLockLine() throws {
    var desk = Desk()
    try desk.join()
    try desk.receive(waitingMessage([]))
    guard case .waiting(_, _, _, _, let line) = desk.room.coachPage else {
        Issue.record("Expected the waiting page")
        return
    }
    #expect(line == nil)
}

@Test func onlineCoachWaitingOmitsAnInvalidSealCode() throws {
    var desk = Desk()
    try desk.join()
    try desk.receive(waitingMessage([["how": "clear-with-ability", "who": "one"]], sealHash: "not-a-hash"))
    guard case .waiting(_, _, _, _, let line) = desk.room.coachPage else {
        Issue.record("Expected the waiting page")
        return
    }
    #expect(line?.contains("before anyone drew: One person clears it with an ability.") == true)
    #expect(line?.contains("Code") == false)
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
    guard case .coachView(.waiting(let round, _, _, let from, _), _, _) = desk.room.event(page) else {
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

@Test func writingListsNumbersAndOnlyCurrentChoices() throws {
    var desk = Desk()
    try desk.join()
    let pick = CoachAction.pick("made-up-habit-1")
    try desk.receive(sample("view-lobby-coach"))
    try desk.receive(sample("view-writing"))
    #expect(desk.room.coachSeats == nil && desk.room.coachHabits == nil)
    #expect(desk.give(.command(pick)).isEmpty)
    let writing = try sample("view-writing-seats", "new-code")
    try desk.receive(writing)
    #expect(desk.give(.command(pick)).isEmpty) // It is open already.
    try desk.receive(writing.replacingOccurrences(of: #""habitId":"made-up-habit-1""#, with: #""habitId":"made-up-habit-0""#))
    #expect(desk.room.coachSeats == [.one, .two, .four])
    #expect(desk.give(.command(.pick("missing"))).isEmpty)
    #expect(desk.give(.command(pick)) == [.post(pick)])
    try desk.receive(writing.replacingOccurrences(of: "[1,2,4]", with: "[]"))
    #expect(desk.room.coachSeats?.isEmpty == true)
}

// madeUp: true
@Test func replacementPreservesUnnumberedInvites() throws {
    let old = (1...5).map { [String(repeating: String($0), count: 22), "made-up"] }
    var keys = try SeatKeys(JSONEncoder().encode(old))
    let fresh = String(repeating: "a", count: 22)
    keys.set(fresh, token: "made-up", packed: nil, seat: .two)
    let back = try SeatKeys(JSONEncoder().encode(keys.rows))
    let preserved = old.allSatisfy { back.row($0[0]) != nil } && back.row(fresh) != nil
    #expect(preserved)
}

@Test func replacementKeepsOtherSeatsOnThisPhone() throws {
    var keys = try SeatKeys(nil)
    let samples = (1...6).map { String(repeating: String($0), count: 22) }
    for seat in Seat.allCases {
        keys.set(samples[seat.rawValue - 1], token: "made-up", packed: seat)
    }
    let fresh = samples[5]
    var player = LiveSeat(code: fresh, token: keys.row(fresh)?[1])
    _ = player.step(.start, at: 0)
    let usedInvite = player.step(.opened, at: 0) == [.send(.seat(fresh))]
    #expect(usedInvite)
    keys.set(fresh, token: "made-up", packed: nil, seat: .two)
    let replaced = keys.rows.count == 5 && keys.row(samples[1]) == nil && keys.row(fresh) != nil
    #expect(replaced)
}

// madeUp: true
@Test func onlyAnUnusedReplacementSurvivesAnEmptyLobbyCode() throws {
    let site = RoomSite("https://example.org", debug: false)
    let values = (0...8).map { String(repeating: String($0), count: 22) }
    let original = [site.origin, values[0], values[1], "new"] + Array(values[3...7]) + [values[2]]
    var ticket = try CoachTicket(saved: original, site: site)
    ticket.notes.offered = [.three]
    let empty = ServerMsg.Place(seat: .three, joined: false, code: nil)
    ticket.updateSeats([empty])
    let missing = ticket.link(empty) == nil && !ticket.available.contains { $0.seat == .three }
    #expect(missing)
    var desk = Desk()
    try desk.join()
    try desk.receive(sample("view-writing-seats", "new-code"))
    guard case .writing(let round, _) = desk.room.coachPage else { Issue.record("Missing draft"); return }
    ticket.notes.draft = .init(round, words: "Stay here.", goals: [.ignore])
    desk.give(.command(.newCode(.three)))
    let reply = try desk.receive(#"{"type":"new-code","seat":3,"code":"\#(values[8])"}"#)
    guard case .replaceCode(let replacement) = reply.first else { Issue.record("Missing reply"); return }
    let hidden = !String(reflecting: reply).contains(values[8])
    #expect(hidden)
    ticket.replaceCode(replacement.seat, with: replacement.code)
    #expect(ticket.mayBeTaken(replacement.seat))
    ticket.notes.offered?.insert(replacement.seat)
    var back = try CoachTicket(saved: ticket.stored(match: false), site: site)
    back.updateSeats([empty])
    let current = back.link(empty)?.absoluteString.hasSuffix("." + values[8]) == true &&
        !back.saved.contains(values[5]) && back.screenLink == ticket.screenLink
    #expect(current)
    let spoken = back.spokenCode(empty)?.replacingOccurrences(of: " ", with: "") == values[8]
    #expect(spoken)
    let safe = !String(reflecting: back.unused).contains(values[8]) && !back.invite.socket.absoluteString.contains(values[8])
    #expect(safe)
    #expect(back.unused.map(\.seat).contains(.three))
    #expect(back.notes.draft?.words == "Stay here.")
    ticket.replaceCode(.three, with: nil)
    #expect(!ticket.mayBeTaken(.three))
    ticket.updateSeats([empty])
    let lost = ticket.link(empty) == nil
    #expect(lost)
    back.updateTaken([.three])
    back.updateSeats([empty])
    let spent = back.link(empty) == nil
    #expect(spent)
}

@Test func lobbyMayHaveNoCodeAndLaterPagesDoNotReportJoins() throws {
    var desk = Desk()
    try desk.join()
    let seats = Seat.allCases.map { ["seat": $0.rawValue, "joined": $0 == .one, "code": NSNull()] as [String: Any] }
    let page: [String: Any] = ["phase": "lobby", "seats": seats, "habits": []]
    let data = try JSONSerialization.data(withJSONObject: ["type": "view", "view": page])
    try desk.receive(String(decoding: data, as: UTF8.self))
    #expect(desk.room.coachSeats == [.one])
    for name in ["view-coach-waiting", "view-revealed"] {
        try desk.receive(sample(name))
        #expect(desk.room.coachSeats == nil && desk.room.coachHabits == nil)
    }
}

@Test func coachReadsThePrivateReplyAndIgnoresExtraMessages() throws {
    var desk = Desk()
    try desk.join()
    try desk.receive(sample("view-lobby-coach"))
    let ignored = desk.room.event(#"{"type":"future"}"#) == nil
    #expect(ignored)
    let effects = try desk.receive(sample("reply", "new-code"))
    #expect(effects.isEmpty && desk.room.status == .online)
}

@Test func aPlayerWhoJoinsDoesNotEndTheCoachsWait() throws {
    let writing = try sample("view-writing-seats", "new-code")
    let old = writing.replacingOccurrences(of: #""habitId":"made-up-habit-1""#, with: #""habitId":"made-up-habit-0""#)
    #expect(old != writing)
    var desk = Desk()
    try desk.join()
    try desk.receive(old)
    let pick = CoachAction.pick("made-up-habit-1")
    #expect(desk.give(.command(pick)) == [.post(pick)])
    try desk.receive(old.replacingOccurrences(of: "[1,2,4]", with: "[1,2,3,4]"))
    #expect(desk.room.waiting && desk.room.wakeAt == 5)
    let seal = CoachAction.seal("made-up-round-1", "Wait here.", [.oneClears])
    #expect(desk.give(.command(seal)).isEmpty)
    try desk.receive(writing)
    #expect(!desk.room.waiting)
    #expect(desk.give(.command(seal)) == [.post(seal)])
    try desk.receive(writing.replacingOccurrences(of: "[1,2,4]", with: "[1,2,3,4]"))
    #expect(desk.room.waiting)
    try desk.receive(sample("view-coach-waiting"))
    #expect(!desk.room.waiting)
}

// madeUp: true
@Test func aLostHabitChangeEndsWithTheNewLine() throws {
    let old = try sample("view-writing-seats", "new-code").replacingOccurrences(of: #""habitId":"made-up-habit-1""#, with: #""habitId":"made-up-habit-0""#)
    let pick = CoachAction.pick("made-up-habit-1")
    var desk = Desk()
    try desk.join()
    try desk.receive(old)
    #expect(desk.give(.command(pick)) == [.post(pick)])
    desk.give(.lost(0))
    desk.time = 1
    #expect(desk.give(.tick) == [.connect])
    desk.give(.opened)
    desk.give(.coachWelcome("made-up-token-3"))
    try desk.receive(old)
    #expect(!desk.room.waiting)
    #expect(desk.give(.command(pick)) == [.post(pick)])
}

// madeUp: true
@Test func onlyTheRequestedReplyEndsTheWait() throws {
    let action = CoachAction.newCode(.three)
    let ask = try JSONSerialization.jsonObject(with: Data(sample("ask", "new-code").utf8)) as? NSDictionary
    let body = try JSONSerialization.jsonObject(with: JSONEncoder().encode(action)) as? NSDictionary
    #expect(body == ask)
    let reply = try sample("reply", "new-code")
    for page in try [sample("view-lobby-coach"), sample("view-writing-seats", "new-code"),
                     sample("view-coach-waiting"), sample("view-revealed")] {
        var desk = Desk()
        try desk.join()
        try desk.receive(page)
        #expect(desk.give(.command(action)) == [.post(action)])
        try desk.receive(page)
        let other = try desk.receive(reply.replacingOccurrences(of: #""seat":3"#, with: #""seat":2"#))
        #expect(other.isEmpty)
        if let event = desk.room.event(reply.replacingOccurrences(of: "{", with: #"{"roomId":"other","#)) {
            let ignored = desk.give(event).isEmpty
            #expect(ignored)
        }
        #expect(desk.room.waiting && desk.room.wakeAt == 5)
        #expect(desk.give(.command(action)).isEmpty)
        let received = try desk.receive(reply)
        #expect(!received.isEmpty && !desk.room.waiting && desk.room.status == .online)
    }
}

@Test func lostReplyNeedsAnotherPressOnTheNewLine() throws {
    var desk = Desk()
    try desk.join()
    let page = try sample("view-coach-waiting")
    try desk.receive(page)
    let action = CoachAction.newCode(.three)
    #expect(desk.give(.command(action)) == [.post(action)])
    desk.give(.lost(0))
    desk.time = 1
    #expect(desk.give(.tick) == [.connect])
    desk.give(.opened)
    desk.give(.coachWelcome("made-up-token-3"))
    let effects = try desk.receive(page)
    #expect(effects.isEmpty && !desk.room.waiting)
    let late = try desk.receive(sample("reply", "new-code"))
    #expect(late.isEmpty)
    #expect(desk.give(.command(action)) == [.post(action)])
}

// madeUp: true
@MainActor @Test func replacementCancelsOnlyItsOwnRetry() throws {
    let writes = SeatWrites()
    let room = try #require(URL(string: "https://example.org"))
    var retries = [Seat]()
    for seat in [Seat.one, .two] {
        writes.save(room, seat: "old-\(seat.rawValue)", number: seat) { latest in
            if !latest { retries.append(seat) }
            return false
        }
    }
    writes.save(room, seat: "fresh", number: .two) { _ in true }
    writes.retry()
    writes.cancelAll()
    #expect(retries == [.one])
}
