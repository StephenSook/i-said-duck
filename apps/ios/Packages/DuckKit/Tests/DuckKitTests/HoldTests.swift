import Foundation
import Testing
@testable import DuckKit

/// "Stay here" is an answer like any other. It means the same as `hold` on the website.
@Suite("Staying on your dot") struct HoldTests {
    let content: Content
    init() throws { content = try madeUp() }

    @Test func itIsOnlyTheDotAtTheStartOfTheRound() {
        let dot = Point(x: 6, y: 6)
        let stay = Draft.staying(at: dot, using: "Drone")
        #expect(stay.path == [dot])
        #expect(stay.leaveAt == 0)
        #expect(stay.stamp == Stamp(ability: "Drone", at: 0))
        #expect(stay.hold)
        #expect(Draft.staying(at: dot).stamp == nil)
        #expect(!Draft(path: [dot]).hold)
    }

    @Test func everySeatMayStayInEveryRound() throws {
        for record in content.scenes {
            for seat in Seat.allCases {
                let stay = Draft.staying(at: record.scene.start(of: seat), using: "Smoke")
                #expect(content.constants.fault(in: stay, roundEndsAt: record.roundEndsAt) == nil, "\(record.scene.id) \(seat)")
            }
        }
    }

    @Test func aStayThatAlsoWalksOrWaitsIsRefused() throws {
        var room = Room(content: content)
        try room.send("Clear the box.")
        let dot = room.scene.start(of: .one)
        func told(_ change: (inout Draft) -> Void) -> Refusal? {
            var draft = Draft.staying(at: dot)
            change(&draft)
            var copy = room
            do { try copy.lock(draft, seat: .one, round: copy.roundID); return nil } catch { return error }
        }
        #expect(told { _ in } == nil)
        #expect(told { $0.path.append(Point(x: 6, y: 12)) } == .noPath)
        #expect(told { $0.leaveAt = 1 } == .noPath)
        #expect(told { $0.path = [Point(x: 8, y: 6)] } == .notAtTheDot)
        // A dot that does not say it stays is still only a dot.
        #expect(told { $0.hold = false } == .tooShort)
    }

    @Test func theRevealSaysTheyStayPut() throws {
        var room = Room(content: content)
        try room.send("Clear the box.")
        try room.lock(.staying(at: room.scene.start(of: .one), using: "Drone"), seat: .one, round: room.roundID)
        try room.lock(.staying(at: room.scene.start(of: .two)), seat: .two, round: room.roundID)
        try room.lock(content.walk(.three, to: "Garden", in: room.scene.id), seat: .three, round: room.roundID)
        try room.reveal()
        guard case .revealed(let now, _) = room.view else { Issue.record("not revealed"); return }
        #expect(now.arrows.map(\.hold) == [true, true, false])
        #expect(now.arrows[0].path == [room.scene.start(of: .one)])
        #expect(now.arrows[0].spoken == "Seat 1 stays put near \(now.arrows[0].endsNear), with a drone.")
        #expect(now.arrows[1].spoken == "Seat 2 stays put near \(now.arrows[1].endsNear).")
        #expect(now.missing == [.four, .five])
    }

    /// The words live in the website's code, not in a shared file. This catches a drift.
    @Test func theWordsAreTheWebsites() throws {
        func page(_ path: String) throws -> String { try String(contentsOf: repo.appending(path: "web/src").appending(path: path), encoding: .utf8) }
        let pad = try page("draw/DrawPad.tsx")
        #expect(pad.contains("'\(Sentences.stay)'"))
        #expect(pad.contains("'\(Sentences.staying)'"))
        #expect(try page("table/TableView.tsx").contains(">\(Sentences.stays)<"))
    }
}
