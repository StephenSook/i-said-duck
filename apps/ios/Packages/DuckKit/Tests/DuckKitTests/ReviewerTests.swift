import Foundation
import Synchronization
import Testing
@testable import DuckKit

final class MemoryStore: PlayStore {
    private let failing = Mutex(false)
    private let blockedFile = Mutex<SaveFile?>(nil)
    private let onMain = Mutex(false)
    private let data = Mutex<[SaveFile: Data]>([:])
    var fail: Bool {
        get { failing.withLock { $0 } }
        set { failing.withLock { $0 = newValue } }
    }
    var blocked: SaveFile? {
        get { blockedFile.withLock { $0 } }
        set { blockedFile.withLock { $0 = newValue } }
    }
    var soloOnMain: Bool { onMain.withLock { $0 } }
    func read(_ file: SaveFile) -> Data? { files[file] }
    func write(_ data: Data?, to file: SaveFile) throws {
        if file == .solo { onMain.withLock { $0 = Thread.isMainThread } }
        if fail || blocked == file { throw CocoaError(.fileWriteUnknown) }
        self[file] = data
    }
    var files: [SaveFile: Data] { data.withLock { $0 } }
    subscript(file: SaveFile) -> Data? {
        get { files[file] }
        set { data.withLock { $0[file] = newValue } }
    }
}

@Suite struct ReviewerTests {
    private let store = MemoryStore()
    private var saved: SavedPlay { SavedPlay(store: store) }
    private let content: Content
    init() throws { content = try madeUp() }

    @Test(arguments: [Goal.ignore, .goAround]) func oldCardKeepsAnswers(_ goal: Goal) throws {
        var room = Room(content: content)
        try room.send("Stay.", goals: [.ignore])
        for seat in Seat.allCases {
            try room.lock(.staying(at: room.scene.start(of: seat)), seat: seat, round: room.roundID)
        }
        try room.reveal()
        var line = LastLine(who: "Seat 2", withWhat: "a drone", when: "now", skipIf: "their box is gone")
        try room.finish(line)
        saved.saveSolo(room, page: .arrows, line: LastLine())
        let text = String(decoding: try #require(store[.solo]), as: UTF8.self)
        if goal == .goAround {
            store[.solo] = Data(text.replacing(Goal.ignore.rawValue, with: goal.rawValue).utf8)
        } else {
            store[.solo] = Data(text.replacing(line.skipIf, with: "we are late").utf8)
            line.skipIf = "we are late"
        }
        let back = try #require(saved.solo(content))
        #expect(back.room.needsNewCard)
        #expect(back.page == .lastLine && back.line == line)
        guard case .revealed(let now, _) = back.room.view else { Issue.record("Lost answers"); return }
        #expect(now.answers.count == 5)
    }

    @Test func soloKeepsThePageAndOnlyTheUnfinishedSeat() throws {
        var room = Room(content: content)
        try room.send("Cover the corner.", goals: [.goAround])
        let first = DrawingID(round: room.roundID, seat: .one)
        let hold = Draft.staying(at: room.scene.start(of: .one), using: "Drone")
        saved.save(hold, for: first)
        let restoredHold = try #require(saved.drawing(first, scene: room.scene, endsAt: room.endsAt, content: content))
        #expect(restoredHold == hold)
        #expect(restoredHold.stamp?.at == 0)
        #expect(restoredHold.useAtWhenMoving == Stamp.destination)
        try room.lock(hold, seat: .one, round: room.roundID)
        saved.saveSolo(room, page: .arrows, line: LastLine())
        #expect(store[.soloDrawing] == nil)
        try room.reveal()
        saved.saveSolo(room, page: .table, line: LastLine())
        let restored = try #require(saved.solo(content))
        #expect(restored.page == .table)
        room = restored.room
        try room.next()
        try room.send("Try again.")
        try room.lock(.staying(at: room.scene.start(of: .one)), seat: .one, round: room.roundID)
        saved.saveSolo(room, page: .arrows, line: LastLine())
        let second = DrawingID(round: room.roundID, seat: .two)
        var walk = try content.walk(.two, to: "Garden", in: room.scene.id, leaveAt: 2)
        walk.stamp = Stamp(ability: "Flash", at: 0.5)
        walk.endLevel = 1
        saved.save(walk, for: second)
        var resumed = try #require(saved.solo(content)).room
        guard case .drawing(let drawing) = resumed.view else { Issue.record("Lost drawing page"); return }
        #expect(drawing.next == .two && drawing.locked == [.one])
        #expect(drawing.round.id == room.roundID && drawing.round.wording == "Try again.")
        let restoredWalk = try #require(saved.drawing(second, scene: resumed.scene, endsAt: resumed.endsAt, content: content))
        #expect(restoredWalk == walk)
        #expect(restoredWalk.useAtWhenMoving == 0.5)
        try resumed.reveal()
        let line = LastLine(who: "Seat 1", withWhat: "Smoke", when: "Now", skipIf: "their alarm is gone")
        saved.saveSolo(resumed, page: .lastLine, line: line)
        #expect(store[.soloDrawing] == nil)
        let last = try #require(saved.solo(content))
        #expect(last.page == .lastLine && last.line == line)
        guard case .revealed(_, let before) = last.room.view else { Issue.record("Lost reveal"); return }
        #expect(before?.answers.first?.draft == hold)
        try resumed.finish(line)
        saved.saveSolo(resumed, page: .arrows, line: line)
        guard case .finished = saved.solo(content)?.room.view else { Issue.record("Lost card"); return }
        saved.clearSolo()
        #expect(store.files.isEmpty)
    }

    @Test func liveDrawingIsPrivateAndScoped() throws {
        let room = Room(content: content)
        let code = String(repeating: "c", count: 22)
        let key = "made-up-private-key"
        let invite = try Invite("https://example.org/play#abcdefghijklmnopqrstuv.\(code)", site: "https://example.org", local: false)
        var player = LiveSeat(code: code, token: key)
        _ = player.step(.start, at: 0)
        #expect(player.step(.opened, at: 1) == [.send(.key(key))])
        #expect(player.statusText == "Joining")
        _ = player.step(.message(.welcome(.one, key)), at: 2)
        let scene = try JSONSerialization.jsonObject(with: JSONEncoder().encode(room.scene))
        let view: [String: Any] = ["id": room.roundID, "scene": scene, "roundEndsAt": room.endsAt, "wording": "Go",
            "notes": ["text": "Watch", "spot": [["x": 1, "y": 1], ["x": 2, "y": 1], ["x": 1, "y": 2]],
                      "early": ["hits": 1, "rounds": 2, "from": "2030-01-01", "to": "2030-01-02"]]]
        let current = try JSONDecoder().decode(LiveRound.self, from: JSONSerialization.data(withJSONObject: view))
        _ = player.step(.message(.view(.drawing(current, nil, nil))), at: 3)
        #expect(player.statusText == "Connected")
        let id = try #require(player.drawingID(in: invite))
        let walk = try content.walk(.one, to: "Garden", in: room.scene.id)
        func load(_ id: DrawingID) -> Draft? {
            saved.drawing(id, scene: room.scene, endsAt: room.endsAt, content: content)
        }
        saved.save(walk, for: id)
        let bytes = try #require(store[.liveDrawing])
        let file = SaveFile.liveDrawing.rawValue + String(decoding: bytes, as: UTF8.self)
        #expect(file.contains("abcdefghijklmnopqrstuv"))
        #expect(!file.contains(code) && !file.contains(key))
        #expect(load(id) == walk)
        _ = player.step(.submit(.lock(room.roundID, walk)), at: 4)
        #expect(player.statusText == "Sending")
        _ = player.step(.pause, at: 5)
        #expect(player.statusText == "Reconnecting. Will send when back.")
        #expect(player.drawingID(in: invite) == id)
        _ = player.step(.start, at: 6)
        _ = player.step(.message(.welcome(.one, key)), at: 7)
        var mine = try #require(JSONSerialization.jsonObject(with: JSONEncoder().encode(walk)) as? [String: Any])
        mine["seat"] = 1
        mine["roundId"] = room.roundID
        let answer = try JSONDecoder().decode(LiveAnswer.self, from: JSONSerialization.data(withJSONObject: mine))
        _ = player.step(.message(.view(.drawing(current, answer, nil))), at: 8)
        saved.sync(player, in: invite)
        #expect(store[.liveDrawing] == nil)
        saved.save(walk, for: id)
        _ = player.step(.lost(4004), at: 9)
        saved.sync(player, in: invite)
        #expect(store[.liveDrawing] == nil)
        let other = try Invite("https://example.org/play#zyxwvutsrqponmlkjihgfe.\(code)", site: "https://example.org", local: false)
        for wrong in [DrawingID(round: "new", seat: .one, invite: invite),
                      DrawingID(round: room.roundID, seat: .two, invite: invite),
                      DrawingID(round: room.roundID, seat: .one, invite: other),
                      DrawingID(round: room.roundID, seat: .one)] {
            saved.save(walk, for: id)
            #expect(load(wrong) == nil)
        }
        saved.save(walk, for: id)
        saved.leave(invite)
        #expect(store[.liveDrawing] == nil)
    }

    @Test(arguments: [-172800.0, 172800.0]) func clockJumpKeepsAnActiveDrawing(_ shift: Double) throws {
        let room = Room(content: content)
        let invite = try Invite("http://localhost/play#abcdefghijklmnopqrstuv.abcdefghijklmnopqrstuw", site: "", local: true)
        let id = DrawingID(round: room.roundID, seat: .one, invite: invite)
        let draft = Draft.staying(at: room.scene.start(of: .one))
        saved.save(draft, for: id)
        let data = try #require(store[.liveDrawing])
        var row = try #require(JSONSerialization.jsonObject(with: data) as? [String: Any])
        row["savedAt"] = Date().timeIntervalSinceReferenceDate + shift
        store[.liveDrawing] = try JSONSerialization.data(withJSONObject: row)
        #expect(saved.drawing(id, scene: room.scene, endsAt: room.endsAt, content: content) == draft)
        row["uptime"] = try #require(row["uptime"] as? Double) - 86_401
        store[.liveDrawing] = try JSONSerialization.data(withJSONObject: row)
        #expect(saved.drawing(id, scene: room.scene, endsAt: room.endsAt, content: content) == nil)
        #expect(store[.liveDrawing] == nil)
    }

    /// Saved an hour after one start, off for two days, opened two hours after the next start.
    @Test func aRestartDoesNotMakeAnOldDrawingYoung() throws {
        let room = Room(content: content)
        let invite = try Invite("http://localhost/play#abcdefghijklmnopqrstuv.abcdefghijklmnopqrstuw", site: "", local: true)
        let id = DrawingID(round: room.roundID, seat: .one, invite: invite)
        saved.save(Draft.staying(at: room.scene.start(of: .one)), for: id)
        let data = try #require(store[.liveDrawing])
        var row = try #require(JSONSerialization.jsonObject(with: data) as? [String: Any])
        #expect((row["boot"] as? String)?.isEmpty == false)
        row["boot"] = "another start"
        row["uptime"] = 1.0
        row["savedAt"] = Date().timeIntervalSinceReferenceDate - 172_800
        store[.liveDrawing] = try JSONSerialization.data(withJSONObject: row)
        #expect(saved.drawing(id, scene: room.scene, endsAt: room.endsAt, content: content) == nil)
        #expect(store[.liveDrawing] == nil)
    }

    @Test func filesSurviveANewStoreAndRejectOldVersions() throws {
        let folder = repo.appending(path: "apps/ios/Packages/DuckKit/.build/").appending(path: UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: folder) }
        let files = PlayFiles(folder: folder)
        let room = Room(content: content)
        let invite = try Invite("http://localhost/play#abcdefghijklmnopqrstuv.abcdefghijklmnopqrstuw", site: "", local: true)
        let id = DrawingID(round: room.roundID, seat: .one, invite: invite)
        let draft = Draft.staying(at: room.scene.start(of: .one), using: "Drone")
        SavedPlay(store: files).save(draft, for: id)
        let reopened = SavedPlay(store: PlayFiles(folder: folder))
        #expect(reopened.drawing(id, scene: room.scene, endsAt: room.endsAt, content: content) == draft)
        #expect(try FileManager.default.contentsOfDirectory(atPath: folder.path) == ["liveDrawing"])
        let data = try #require(try files.read(.liveDrawing))
        let row = try #require(JSONSerialization.jsonObject(with: data) as? [String: Any])
        for field in ["version", "savedAt"] {
            var stale = row
            stale[field] = 0
            stale["uptime"] = nil // Legacy saves have only the calendar date.
            try files.write(JSONSerialization.data(withJSONObject: stale), to: .liveDrawing)
            let play = SavedPlay(store: files)
            #expect(play.notice == (field == "savedAt" ? nil : "Could not restore your drawing."))
            #expect(try files.read(.liveDrawing) == nil)
            play.dismiss()
            #expect(try FileManager.default.contentsOfDirectory(atPath: folder.path).isEmpty)
        }
        try files.write(Data("bad".utf8), to: .liveDrawing)
        let play = SavedPlay(store: files)
        #expect(play.notice == "Could not restore your drawing.")
        play.dismiss()
        #expect(try files.read(.liveDrawing) == nil)
    }

    @Test func invalidFilesAreDiscardedAfterNotice() throws {
        let room = Room(content: content)
        let id = DrawingID(round: room.roundID, seat: .one)
        for bytes in [Data("broken".utf8), Data(#"{"version":0}"#.utf8)] {
            store[.solo] = bytes
            store[.soloDrawing] = bytes
            let play = saved
            #expect(play.solo(content) == nil)
            #expect(play.notice == "Could not read your saved round.")
            #expect(store[.solo] == nil && store[.soloDrawing] == nil)
            #expect(store.files.values.filter { $0 == bytes }.count == 2)
            play.dismiss()
            #expect(store.files.isEmpty)
        }
        var bad = Draft(path: [room.scene.start(of: .one)], leaveAt: 1e100)
        for draft in [bad, Draft(path: [Point(x: -5, y: -5)])] {
            saved.save(draft, for: id)
            let play = saved
            #expect(play.drawing(id, scene: room.scene, endsAt: room.endsAt, content: content) == nil)
            #expect(play.notice == "Could not restore your drawing.")
            play.dismiss()
            #expect(store[.soloDrawing] == nil)
        }
        bad.leaveAt = 1
        bad.stamp = Stamp(ability: "Drone", at: 0.72)
        saved.save(bad, for: id)
        #expect(saved.drawing(id, scene: room.scene, endsAt: room.endsAt, content: content) == nil)
    }

    @Test func aboutAndRoomAvailability() {
        for site in ["", "  ", "not a site", "http://example.org", "https://example.org/#code"] {
            #expect(!RoomSite(site, debug: false).canJoin)
            #expect(RoomSite(site, debug: true).canJoin)
            #expect(RoomSite(site, debug: true).privacy == nil)
        }
        let site = RoomSite("https://example.org/", debug: false)
        #expect(site.canJoin)
        #expect(site.privacy?.absoluteString == "https://example.org/privacy")
        for phrase in ["seat number", "arrow", "times", "word you tap", "name", "24 hours", "coach", "makes a seat key", "sends it back", "Remove last line", "Keychain"] {
            #expect(RoomSite.notice.contains(phrase))
        }
    }

    @Test func mapOnlyNamesAnOpponentInTheScene() throws {
        var room = Room(content: content)
        try room.send(Sentences.first)
        guard case .drawing(let drawing) = room.view else { Issue.record("Expected drawing"); return }
        let round = drawing.round
        #expect(round.mapLabel(world: content.world, seat: .one).contains("one opponent"))
        let scene = PublicScene(id: "alone", madeUp: true, players: room.scene.players.filter(\.ours))
        let alone = Round(id: round.id, scene: scene, notes: round.notes, wording: round.wording)
        let label = alone.mapLabel(world: content.world, seat: .one)
        #expect(!label.contains("opponent") && label.contains("seat 1") && label.contains("They set up"))
    }
}
