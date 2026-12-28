import DuckCore
import Foundation
import Testing

private let goals = #"[{"who":"any","how":"ignore","grade":"best"}]"#

/// Only an arrow holds .701. A hash or a signature never has a dot, so a test can look for it in what was sent.
private func draft(_ seat: Int) -> String {
    #"{"path":[{"x":2,"y":\#(2 * seat)},{"x":\#(20 + seat).701,"y":3}],"leaveAt":1,"stamp":null,"endLevel":0}"#
}

/// The table: a coach's device and some phones, played by the classes in Example.swift.
/// Texts wait in line, because no real line calls back at once.
private final class Table {
    var sent: [String] = []
    var phoneAt: [PhoneState?] = Array(repeating: nil, count: 5)
    var coachAt: CoachState?
    var coach: CoachDesk!
    var phones: [Player] = []
    private var waiting: [() throws -> Void] = []
    private var lineOf: [Int64?] = [nil, 1, 2, 3, 4, 5]

    init(_ count: Int) throws {
        coach = try CoachDesk(send: { [unowned self] line, text in
            guard let seat = lineOf.firstIndex(of: line), seat <= phones.count else { return }
            waiting.append { [unowned self] in try phones[seat - 1].lineSays(text) }
        }, show: { [unowned self] in coachAt = $0 })
        for seat in 1...count {
            phones.append(try Player(invite: coach.invites[seat - 1], send: { [unowned self] text in
                sent.append(text)
                guard let line = lineOf[seat] else { return }
                waiting.append { [unowned self] in try coach.lineSays(line, text) }
            }, show: { [unowned self] in phoneAt[seat - 1] = $0 }))
        }
    }

    func run(_ step: () throws -> Void) throws {
        try step()
        while !waiting.isEmpty { try waiting.removeFirst()() }
    }
    func drop(_ seat: Int) throws {
        guard let line = lineOf[seat] else { return }
        lineOf[seat] = nil
        try run { try coach.lineIsGone(line) }
    }
    func back(_ seat: Int, line: Int64) throws {
        lineOf[seat] = line
        try run { try phones[seat - 1].lineIsUp() }
    }
    func startDrawing() throws {
        for phone in phones { try run(phone.lineIsUp) }
        #expect(!sent.contains { $0.contains("signature") }, "a join is not signed, or it gives the key away")
        try run(coach.closeJoining)
        for phone in phones { try run(phone.digitsMatch) }
        let msg = try #require(try example("nearby/round.json")["msg"] as? Fields)
        let round = try text(try #require(msg["round"]))
        try run { try coach.startRound(round, goals: goals) }
        #expect(coachAt?.fault == nil)
    }
}

@Test func fivePhonesPlayOneRoundAndEveryArrowStaysHomeUntilTheEnd() throws {
    let t = try Table(5)
    try t.startDrawing()
    let digits = try #require(t.coachAt?.digits)
    #expect(digits.count == 6 && t.phoneAt.allSatisfy { $0?.digits == digits && $0?.phonesIn == 5 })
    for seat in 1...4 { try t.run { try t.phones[seat - 1].lock(draft(seat)) } }
    try t.run { try t.phones[0].because(#"{"word":"kettle","basis":"chose-it"}"#) }
    #expect(t.coachAt?.lockedCount == 4)
    #expect(!t.sent.contains { $0.contains(".701") || $0.contains("kettle") }, "an arrow or a reason left before the round was closed")
    #expect(t.phoneAt.allSatisfy { $0?.seats == nil && $0?.goals == .notOpened })
    try t.run { try t.phones[4].lock(draft(5)) }
    for state in t.phoneAt.compactMap({ $0 }) {
        #expect(state.seats == Array(repeating: .answered, count: 5))
        #expect(state.own == .fine && state.goals == .opened(goalsJson: goals))
        #expect(state.answersJson == t.coachAt?.answersJson)
        #expect(state.warnings.isEmpty && state.fault == nil)
    }
    let answers = try #require(t.coachAt?.answersJson)
    #expect((1...5).allSatisfy { answers.contains("\(20 + $0).701") })
    #expect(t.coachAt?.reasons.map(\.seat) == [1])
}

@Test func aPhoneThatDropsAfterItsLockComesBackAndOpensLate() throws {
    let t = try Table(4)
    try t.startDrawing()
    try t.run { try t.phones[1].lock(draft(2)) }
    try t.drop(2)
    for seat in [1, 3, 4] { try t.run { try t.phones[seat - 1].lock(draft(seat)) } }
    #expect(t.coachAt?.seats?[1] == .lockedNotOpened)
    try t.back(2, line: 12)
    let wanted: [SeatState] = [.answered, .openedLate, .answered, .answered, .noAnswer]
    #expect(t.coachAt?.seats == wanted)
    #expect(t.phoneAt.prefix(4).allSatisfy { $0?.seats == wanted })
}

@Test func aBadDrawingOrABadCodeIsSaidOutLoud() throws {
    #expect(throws: DuckError.BadInvite) { try joinRoom(invite: "https://example.com") }
    let t = try Table(3)
    try t.run { try t.phones[0].lock(draft(1)) }
    #expect(t.phoneAt[0]?.fault != nil, "locked before the digits were compared")
    try t.startDrawing()
    try t.run { try t.phones[0].lock(#"{"path":[{"x":2,"y":2}],"leaveAt":1,"stamp":null,"endLevel":0}"#) }
    #expect(t.phoneAt[0]?.fault == "That path is too short to read." && t.phoneAt[0]?.locked == false)
    try t.run { try t.phones[0].lock(draft(1)) }
    #expect(t.phoneAt[0]?.locked == true)
}
