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
    var files: [RoomFile] = []
    private let folder = FileManager.default.temporaryDirectory.appending(path: "duck-\(UUID().uuidString)")
    private var waiting: [() throws -> Void] = []
    private var lineOf: [Int64?] = [nil, 1, 2, 3, 4, 5]

    init(_ count: Int) throws {
        coach = try CoachDesk(send: { [unowned self] line, text in
            guard let seat = lineOf.firstIndex(of: line), seat <= phones.count else { return }
            waiting.append { [unowned self] in try phones[seat - 1].lineSays(text) }
        }, show: { [unowned self] in coachAt = $0 })
        for seat in 1...count {
            files.append(try RoomFile(folder: folder.appending(path: "\(seat)")))
            phones.append(try open(seat))
        }
    }
    /// The keys are in this Mac's own keychain, so they are taken out again.
    deinit {
        for phone in phones { try? phone.leave() }
        try? FileManager.default.removeItem(at: folder)
    }
    private func open(_ seat: Int) throws -> Player {
        try Player(invite: coach.invites[seat - 1], file: files[seat - 1], send: { [unowned self] text in
            sent.append(text)
            guard let line = lineOf[seat] else { return }
            waiting.append { [unowned self] in try coach.lineSays(line, text) }
        }, show: { [unowned self] in phoneAt[seat - 1] = $0 })
    }
    /// The app is gone, with its line and everything in memory. Then it opens again on a new line.
    func closeAndOpen(_ seat: Int, line: Int64) throws {
        try drop(seat)
        phoneAt[seat - 1] = nil
        phones[seat - 1] = try open(seat)
        try back(seat, line: line)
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

@Test func anAppClosedBeforeTheLockAfterItAndAfterTheRevealIsStillInTheRoom() throws {
    let t = try Table(4)
    try t.startDrawing()
    try t.run { try t.phones[1].drew(draft(2)) }
    try t.closeAndOpen(2, line: 12)
    let drawing = try #require(t.phoneAt[1]?.drawingJson)
    #expect(try parsed(drawing) == parsed(draft(2)), "the drawing is gone")
    try t.run { try t.phones[1].lock(drawing) }
    let lock = t.sent.last
    try t.closeAndOpen(2, line: 13)
    #expect(t.sent.last == lock, "another lock went out")
    #expect(t.phoneAt[1]?.locked == true && t.coachAt?.lockedCount == 1)
    try t.run { try t.phones[1].lock(draft(3)) }
    #expect(t.phoneAt[1]?.fault != nil)
    #expect(!t.sent.contains { $0.contains(".701") })
    for seat in [1, 3, 4] { try t.run { try t.phones[seat - 1].lock(draft(seat)) } }
    let before = t.phoneAt[1]
    #expect(before?.seats?[1] == .answered)
    try t.closeAndOpen(2, line: 14)
    // Its arrow goes out once more, because it cannot know that it arrived. What is on the screen is the same.
    let after = t.phoneAt[1]
    #expect(after?.seats == before?.seats && after?.answersJson == before?.answersJson && after?.drawingJson == before?.drawingJson)
    #expect(after?.own == .fine && after?.goals == before?.goals && after?.digits == before?.digits)

    let copy = try #require(try t.files[1].text())
    #expect(throws: DuckError.CannotComeBack(why: .otherSeat)) { try comeBack(invite: t.coach.invites[0], state: copy, store: t.files[1]) }
    try t.phones[1].leave()
    #expect(try t.files[1].text() == nil)
    #expect(throws: DuckError.RoomOver) { try t.phones[1].lineIsUp() }
    #expect(throws: DuckError.CannotComeBack(why: .keyGone)) { try comeBack(invite: t.coach.invites[1], state: copy, store: t.files[1]) }
}

/// A new folder for one phone's text, and what is in it.
private func newFolder() throws -> (folder: URL, file: RoomFile, names: () throws -> [String]) {
    let folder = FileManager.default.temporaryDirectory.appending(path: "duck-\(UUID().uuidString)")
    return (folder, try RoomFile(folder: folder), { try FileManager.default.contentsOfDirectory(atPath: folder.path) })
}

@Test func anAppClosedHalfwayThroughLeavingStartsAgain() throws {
    let (folder, file, names) = try newFolder()
    defer { try? FileManager.default.removeItem(at: folder) }
    let stored = folder.appending(path: "room.json")
    let invite = try newCoachRoom().invites()[0]
    defer { try? forgetRoom(invite: invite, store: file) }
    func open() throws -> Player {
        var at: PhoneState?
        let player = try Player(invite: invite, file: file, send: { _ in }, show: { at = $0 })
        try player.lineIsUp()
        #expect(at?.locked == false)
        return player
    }
    _ = try open()
    // The text was cleared, and the key was not forgotten yet.
    try FileManager.default.removeItem(at: stored)
    _ = try open()
    let copy = try #require(try file.text())
    // The key is gone, and the text is still there.
    try forgetRoom(invite: invite, store: file)
    try Data(copy.utf8).write(to: stored)
    let last = try open()
    #expect(try file.text() != copy)
    try last.leave()
    #expect(try names() == [])
}

@Test func leavingAlsoTakesWhatASaveLeftThatStoppedHalfway() throws {
    let (folder, file, names) = try newFolder()
    defer { try? FileManager.default.removeItem(at: folder) }
    let (stored, next) = (folder.appending(path: "room.json"), folder.appending(path: "room.new"))
    // Something that cannot be replaced stops the save after the new text was written.
    try FileManager.default.createDirectory(at: stored.appending(path: "x"), withIntermediateDirectories: true)
    #expect(throws: (any Error).self) { try file.save(state: draft(1)) }
    #expect(try String(contentsOf: next, encoding: .utf8) == draft(1), "the save did not stop halfway")
    try FileManager.default.removeItem(at: stored)
    try file.clear()
    #expect(try names() == [], "the arrow is still on the phone")
    try file.save(state: "whole")
    try Data(draft(1).utf8).write(to: next)
    try file.clear()
    #expect(try names() == [])
    try file.clear()
}

/// No test here can cut the power. This one shows that a save fails when the folder cannot be synced, so it is not left out.
@Test func aSaveIsNotDoneBeforeItsFolderIsSynced() throws {
    let (folder, file, _) = try newFolder()
    defer { try? FileManager.default.removeItem(at: folder) }
    try file.save(state: "first")
    // Files can still be made and renamed in it, but nobody can open the folder itself.
    try FileManager.default.setAttributes([.posixPermissions: 0o300], ofItemAtPath: folder.path)
    defer { try? FileManager.default.setAttributes([.posixPermissions: 0o700], ofItemAtPath: folder.path) }
    #expect(throws: (any Error).self) { try file.save(state: "second") }
    #expect(throws: (any Error).self) { try file.clear() }
}

@Test func aBadDrawingOrABadCodeIsSaidOutLoud() throws {
    let t = try Table(3)
    #expect(throws: DuckError.BadInvite) { try joinRoom(invite: "https://example.com", store: t.files[0]) }
    try t.run { try t.phones[0].lock(draft(1)) }
    #expect(t.phoneAt[0]?.fault != nil, "locked before the digits were compared")
    try t.startDrawing()
    try t.run { try t.phones[0].lock(#"{"path":[{"x":2,"y":2}],"leaveAt":1,"stamp":null,"endLevel":0}"#) }
    #expect(t.phoneAt[0]?.fault == "That path is too short to read." && t.phoneAt[0]?.locked == false)
    try t.run { try t.phones[0].lock(draft(1)) }
    #expect(t.phoneAt[0]?.locked == true)
}
