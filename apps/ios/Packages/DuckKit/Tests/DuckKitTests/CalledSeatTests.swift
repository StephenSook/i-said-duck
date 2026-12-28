import Foundation
import Testing
@testable import DuckKit

@Suite struct CalledSeatTests {
    @Test func callsMatchTheWebsite() throws {
        struct Calls: Decodable {
            struct Row: Decodable { let wording: String; let seat: Seat? }
            let madeUp: Bool
            let cases: [Row]
        }
        let file = madeUpFolder.appending(path: "called-seat.json")
        let calls = try JSONDecoder().decode(Calls.self, from: Data(contentsOf: file))
        try #require(calls.madeUp && !calls.cases.isEmpty)
        for row in calls.cases { #expect(calledSeat(row.wording) == row.seat, "\(row.wording)") }
    }

    @Test func liveCardKeepsTheMoveWithoutSayingNothingChanged() throws {
        let url = repo.appending(path: "apps/android/room/src/test/resources/last-line.json")
        let table = try #require(JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any])
        try #require(table["madeUp"] as? Bool == true)
        var now = try #require(table["now"] as? [String: Any])
        var habit = try #require(now["habit"] as? [String: Any])
        habit["state"] = "alive"
        now["habit"] = habit
        now["wording"] = "Seat 2, clear it."
        var reading = try #require(now["reading"] as? [String: Any])
        reading["arrivals"] = [["seat": 1, "at": 5, "cleared": true]]
        now["reading"] = reading
        let shown = try JSONDecoder().decode(LiveShown.self, from: JSONSerialization.data(withJSONObject: now))
        let fields = try #require(table["card"] as? [String: Any])
        let card = try JSONDecoder().decode(ServerMsg.LastCard.self, from: JSONSerialization.data(withJSONObject: fields))
        var player = LiveSeat(code: "made-up")
        _ = player.step(.start, at: 0)
        _ = player.step(.message(.welcome(.two, "made-up")), at: 0)
        _ = player.step(.message(.view(.revealed(shown, nil, nil))), at: 1)
        _ = player.step(.message(.view(.finished("", card, nil))), at: 2)
        guard case .finished(_, _, let mine) = player.display(in: try madeUp()) else { Issue.record("Expected card"); return }
        #expect(mine == "Stay where you start, as you chose. Seat 1 checks Low road.")
    }

    @Test func clearedFromTheStart() throws {
        let content = try madeUp()
        var room = Room(content: content)
        try room.send("Seat 2, clear it.")
        for seat in [Seat.one, .three] {
            try room.lock(.staying(at: room.scene.start(of: seat)), seat: seat, round: room.roundID)
        }
        try room.reveal()
        guard case .revealed(let shown, _) = room.view else { Issue.record("Expected reveal"); return }
        let held = shown.reveal
        #expect(held.title == "2 stayed put.")
        func result(_ clears: [Seat], met: Bool = true) -> RevealFacts {
            RevealFacts(round: held.round, arrows: held.arrows, missing: held.missing, result: met ? .met : .missed,
                        goals: [.oneClears], owners: [], arrivals: [], clears: clears, used: clears,
                        plans: held.plans, goalsMet: [met], clearOne: [clears.count == 1])
        }
        let facts = result([.three])
        #expect(facts.title == "Seat 3 cleared it.")
        #expect(facts.countLine?.hasPrefix("2 arrows, ") == true)
        #expect(facts.headline(alone: true) == "The call named Seat 2.")
        #expect(facts.requestLine(alone: true) == "You asked for one. One cleared it. The call named Seat 2.")
        #expect(facts.requestLine(alone: false) == "The coach asked for one. One cleared it. The call named Seat 2.")
        #expect(facts.goalLine == "This matches an answer the coach marked. The call named Seat 2.")
        #expect(facts.spoken.contains("Seats 2, 4 and 5: no answer."))
        #expect(result([.three, .one]).title == "Seats 1 and 3 cleared it.")
        #expect(result([.one, .three], met: false).title == "2 stayed put.")
    }
}
