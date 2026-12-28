import Foundation
import Testing
@testable import DuckKit

/// The phone must refuse what the website refuses, in the same words. The rule is isUsable in reader/ts/read.ts.
/// Seat 1 stands at 6, 6 in the first round, which ends at second 19.
@Suite("Can this drawing be read") struct UsableTests {
    let content: Content
    let start = Point(x: 6, y: 6)
    init() throws { content = try madeUp() }

    let empty = Refusal(why: "There is no path yet.", fix: "Drag from your dot to where you would go.")
    let short = Refusal(why: "That path is too short to read.", fix: "Drag a little further.")
    let loops = Refusal(why: "That path loops too much to read.", fix: "Draw one line to where you would go.")
    let tooFar = Refusal(why: "That takes more than the usual top speed.", fix: "Leave earlier or go somewhere closer.")
    let dot = Refusal(why: "The path must start at your dot.", fix: "Drag from your dot.")
    let wall = Refusal(why: "That is behind a wall.", fix: "Drag from your dot and go around it.")

    /// What seat 1 is told when they lock this. Nil means it was locked.
    func told(_ draft: Draft) throws -> Refusal? {
        var room = Room(content: content)
        try room.send("Clear the box.")
        #expect(room.scene.start(of: .one) == start)
        #expect(room.endsAt == 19)
        var refusal: Refusal?
        do { try room.lock(draft, seat: .one, round: room.roundID) } catch { refusal = error }
        guard case .drawing(let page) = room.view else { Issue.record("not drawing"); return refusal }
        #expect(page.locked == (refusal == nil ? [.one] : []))
        return refusal
    }

    func down(_ metres: Double, leaveAt: Double = 0, stamp: Stamp? = nil) -> Draft {
        Draft(path: [start, Point(x: start.x, y: start.y + metres)], leaveAt: leaveAt, stamp: stamp)
    }

    /// A long line that turns once, so it meets no wall.
    func thereAndBack(_ metres: Double, leaveAt: Double) -> Draft {
        Draft(path: [start, Point(x: 6, y: 26), Point(x: 6, y: 26 - (metres - 20))], leaveAt: leaveAt)
    }

    @Test func aWalkNobodyCouldFinishInTimeIsRefused() throws {
        var walk = try content.walk(.one, to: "Long gate", in: "pond-1", leaveAt: 19)
        #expect(abs(walk.path.metres - 26.68) < 0.01)
        #expect(try told(walk) == tooFar)
        // 4 seconds at top speed is 27 metres. 3 seconds is 20.25.
        walk.leaveAt = 15
        #expect(try told(walk) == nil)
        walk.leaveAt = 16
        #expect(try told(walk) == tooFar)
    }

    @Test func theLimitIsTheTimeLeftTimesTheTopSpeed() throws {
        for (second, metres) in [(13.0, 40.5), (14, 33.75), (16, 20.25)] {
            #expect(try told(thereAndBack(metres, leaveAt: second)) == nil)
            #expect(try told(thereAndBack(metres + 0.01, leaveAt: second)) == tooFar)
        }
        #expect(try told(down(1, leaveAt: 19)) == tooFar)
    }

    /// The Leave list says which seconds are too late. This is where it gets that from.
    @Test func theLeaveListKnowsWhichSecondsAreTooLate() throws {
        let room = Room(content: content)
        func late(_ path: [Point]) -> [Int] { (0...19).filter { room.isTooFar(path, leavingAt: Double($0)) } }
        // Before anything is drawn, only the last second leaves no time for any path.
        #expect(late([start]) == [19])
        #expect(late(try content.walk(.one, to: "Long gate", in: "pond-1").path) == [16, 17, 18, 19])
        #expect(late(try content.walk(.one, to: "Garden", in: "pond-1").path) == Array(9...19))
        // It never says a second is fine and then refuses it, for any place, seat or round.
        for record in content.scenes {
            for (place, seat) in content.places[record.scene.id]!.flatMap({ place in Seat.allCases.map { (place, $0) } }) {
                let path = place.routeFrom[seat]!
                for second in 0...Int(record.roundEndsAt) {
                    let fault = content.constants.fault(in: Draft(path: path, leaveAt: Double(second)), roundEndsAt: record.roundEndsAt)
                    let late = content.constants.isTooFar(path, leavingAt: Double(second), roundEndsAt: record.roundEndsAt)
                    #expect(late == (fault == tooFar), "\(place.name) \(seat) \(second)")
                }
            }
        }
    }

    /// Every round has its own end. It is read from the record, never worked out from the entry.
    @Test func everyRoundEndsWhenItsRecordSays() throws {
        #expect(content.scenes.map(\.roundEndsAt) == [19, 17, 18, 20])
        var room = Room(content: content)
        try room.send("Clear the box.")
        try room.lock(down(5), seat: .one, round: room.roundID)
        try room.reveal()
        try room.next()
        #expect(room.scene.id == "pond-2")
        #expect(room.endsAt == 17)
    }

    @Test func leavingBeforeTheFreezeOrAfterTheRoundIsRefused() throws {
        for second in [-1, 19.5, 100, .nan, .infinity] { #expect(try told(down(5, leaveAt: second)) == empty, "\(second)") }
    }

    @Test func noPathAndATinyPathAreRefused() throws {
        #expect(try told(Draft(path: [])) == empty)
        #expect(try told(Draft(path: [start])) == short)
        #expect(try told(down(0.9)) == short)
        #expect(try told(down(1)) == nil)
    }

    @Test func aScribbleIsRefused() throws {
        // Six turns around a small ring next to the dot.
        let ring = (0...120).map { Point(x: 5 + cos(Double($0) / 3), y: 6 + sin(Double($0) / 3)) }
        #expect(try told(Draft(path: ring)) == loops)
        // One turn is only a way around something.
        #expect(try told(Draft(path: Array(ring.prefix(19)))) == nil)
    }

    @Test func aPathMustStartAtTheDot() throws {
        #expect(try told(Draft(path: [Point(x: 6.1, y: 6), Point(x: 6.1, y: 12)])) == dot)
    }

    @Test func aPathThroughAWallIsRefused() throws {
        #expect(try told(Draft(path: [start, Point(x: 40, y: 6)])) == wall)
    }

    @Test func anAbilityOffThePathIsRefused() throws {
        for at in [-1, 1.5, .nan, .infinity] { #expect(try told(down(5, stamp: Stamp(ability: "Drone", at: at))) == empty, "\(at)") }
        for at in [0, 0.5, 1] { #expect(try told(down(5, stamp: Stamp(ability: "Drone", at: at))) == nil, "\(at)") }
    }

    @Test func aFloodOfPointsAndPointsFarOffAnyMapAreRefused() throws {
        #expect(try told(Draft(path: (0...600).map { Point(x: start.x, y: start.y + Double($0) / 100) })) == empty)
        #expect(try told(Draft(path: (0..<600).map { Point(x: start.x, y: start.y + Double($0) / 100) })) == nil)
        for y in [1e12, -1001, .nan] { #expect(try told(Draft(path: [start, Point(x: 6, y: y)])) == empty, "\(y)") }
    }

    /// The words live in the website's code, not in a shared file. This catches a drift.
    @Test func theWordsAreTheWebsites() throws {
        func page(_ path: String) throws -> String { try String(contentsOf: repo.appending(path: "web/src").appending(path: path), encoding: .utf8) }
        let faults = try page("draw/faults.ts")
        for refusal in [empty, short, loops, tooFar] { #expect(faults.contains("['\(refusal.why)', '\(refusal.fix)']"), "\(refusal.why)") }
        #expect(try page("local/room.ts").contains("'\(dot.why)', '\(dot.fix)'"))
        #expect(try page("draw/DrawPad.tsx").contains("'\(wall.why) \(wall.fix)'"))
    }
}
