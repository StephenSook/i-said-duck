import Foundation
import Testing
import Synchronization
@testable import DuckKit

@Suite struct PhoneTests {
    @Test func wordLimitUsesTheWordOnTheButton() throws {
        let content = try madeUp()
        let limit = String(repeating: "a", count: 140)
        var valid = Room(content: content)
        try valid.send("Go \(limit)!")
        for long in [limit + "a", String(repeating: "a", count: 70) + "-" + String(repeating: "b", count: 70)] {
            var room = Room(content: content)
            do {
                try room.send("Go \(long).")
                Issue.record("Accepted a word over the limit")
            } catch {
                #expect(error == Refusal(field: "wording", why: "One word is longer than 140 characters.",
                                         fix: "Shorten it or split it into smaller words."))
            }
        }
    }

    @Test func unreadableRoomKeepsTheSeatForRetry() {
        var seat = LiveSeat(code: "made-up")
        _ = seat.step(.start, at: 0)
        _ = seat.step(.message(.welcome(.one, "made-up-key")), at: 1)
        _ = seat.step(.message(.view(.waiting)), at: 1)
        #expect(seat.step(.unreadable, at: 2) == [.disconnect, .connect])
        #expect(seat.step(.opened, at: 2) == [.send(.key("made-up-key"))])
        _ = seat.step(.message(.welcome(.one, "made-up-key")), at: 2)
        _ = seat.step(.message(.view(.waiting)), at: 2)
        #expect(seat.status == .online)
        #expect(seat.step(.unreadable, at: 2) == [.disconnect, .connect])
        for text in [#"{"type":"new"}"#, "pong"] {
            if let event = LiveSeat.frame(text) { _ = seat.step(event, at: 2) }
            #expect(seat.status != .stopped)
        }
        #expect(seat.step(.unreadable, at: 3) == [.disconnect])
        #expect(seat.fault?.why == "Could not read the room.")
        #expect(seat.step(.rejoin, at: 4) == [.connect])
        #expect(seat.step(.opened, at: 5) == [.send(.key("made-up-key"))])
    }

    @MainActor @Test func firstWordsSurviveReopeningWithoutGoalField() throws {
        let content = try madeUp()
        let files = MemoryStore()
        let saved = SavedPlay(store: files)
        let room = Room(content: content)
        saved.saveDraft(room, sentence: "Wait here.")
        saved.flushDrafts()
        let bytes = try #require(files[.solo])
        var json = try #require(JSONSerialization.jsonObject(with: bytes) as? [String: Any])
        var snapshot = try #require(json["room"] as? [String: Any])
        snapshot["draftGoals"] = nil
        json["room"] = snapshot
        files[.solo] = try JSONSerialization.data(withJSONObject: json)
        let restored = try #require(SavedPlay(store: files).solo(content))
        #expect(restored.sentence == "Wait here.")
        guard case .writing(let writing) = restored.room.view else { Issue.record("Lost draft"); return }
        #expect(writing.goals == [.oneClears])
    }

    @MainActor @Test func restoredDraftUsesItsOwnGoals() throws {
        let content = try madeUp()
        let files = MemoryStore()
        let saved = SavedPlay(store: files)
        var room = Room(content: content)
        for goals: [Goal] in [[.goAround, .ignore], []] {
            room.markGoals(goals)
            saved.saveDraft(room, sentence: "Wait here.")
            saved.flushDrafts()
            let restored = try #require(SavedPlay(store: files).solo(content))
            #expect(restored.sentence == "Wait here.")
            guard case .writing(let writing) = restored.room.view else { Issue.record("Lost draft"); return }
            #expect(writing.goals == goals)
            var reopened = restored.room
            if !goals.isEmpty {
                try reopened.send(try #require(restored.sentence))
                try reopened.lock(.staying(at: reopened.scene.start(of: .one)), seat: .one, round: reopened.roundID)
                try reopened.reveal()
                guard case .revealed(let shown, _) = reopened.view else { Issue.record("Lost reveal"); return }
                #expect(shown.goals == goals)
            }
        }
    }

    @MainActor @Test func typingWritesOffMainAndKeepsTheLastEdit() throws {
        let content = try madeUp()
        let files = MemoryStore()
        let saved = SavedPlay(store: files)
        for words in ["Wait", "Wait here."] {
            saved.saveDraft(Room(content: content), sentence: words)
        }
        #expect(saved.solo(content)?.sentence == "Wait here.")
        #expect(!files.soloOnMain)
    }

    /// Full storage must not put a message in front of every letter.
    @MainActor @Test(arguments: [false, true]) func aFailedDraftWarnsOnceUntilSavingWorks(brokenBackup: Bool) async throws {
        let content = try madeUp()
        let files = MemoryStore()
        if brokenBackup { files[.solo] = Data("broken".utf8) }
        files.fail = true
        let saved = SavedPlay(store: files)
        _ = saved.solo(content)
        while saved.notice != nil { saved.dismiss() }
        func type(_ words: String) async {
            saved.saveDraft(Room(content: content), sentence: words)
            saved.flushDrafts()
            await withCheckedContinuation { done in DispatchQueue.main.async { done.resume() } }
        }
        let line = brokenBackup ? "Saving is off. Keep the app open." : "Could not save your changes."
        await type("W")
        #expect(saved.notice == line)
        saved.dismiss()
        await type("Wa")
        #expect(saved.notice == nil)
        files.fail = false
        await type("Wai")
        #expect(SavedPlay(store: files).solo(content)?.sentence == "Wai")
        files.fail = true
        await type("Wait")
        #expect(saved.notice == "Could not save your changes.")
    }

    @MainActor @Test func failedBackupIsRetriedBeforeReplacingTheRound() throws {
        let content = try madeUp()
        let files = MemoryStore()
        let broken = Data("broken".utf8)
        files[.solo] = broken
        files.blocked = .damagedSolo
        let saved = SavedPlay(store: files)
        #expect(saved.solo(content) == nil)
        #expect(files[.solo] == broken)
        files.blocked = nil
        saved.saveDraft(Room(content: content), sentence: "Go.")
        saved.flushDrafts()
        #expect(files[.damagedSolo] == broken)
        #expect(SavedPlay(store: files).solo(content)?.sentence == "Go.")
    }

    @MainActor @Test func blockedRoundBackupWarnsBeforeAnyMoreWorkIsLost() throws {
        let content = try madeUp()
        let files = MemoryStore()
        let broken = Data("broken".utf8)
        files[.solo] = broken
        files.blocked = .damagedSolo
        let saved = SavedPlay(store: files)
        #expect(saved.solo(content) == nil)
        let room = Room(content: content)
        saved.saveDraft(room, sentence: "Wait.")
        saved.flushDrafts()
        #expect(saved.notice == "Saving is off. Keep the app open.")
        #expect(files[.solo] == broken)
        var again = Room(content: content)
        #expect(saved.restoreOpening(&again) == "Wait.")
        saved.clearSolo()
        saved.saveSolo(room, page: .arrows, line: LastLine())
        #expect(files[.solo] == broken)
    }

    @Test func blockedBackupStopsDrawingWritesEvenAfterOK() throws {
        let room = Room(content: try madeUp())
        let files = MemoryStore()
        let broken = Data("broken".utf8)
        files[.liveDrawing] = broken
        files.blocked = .damagedLiveDrawing
        let saved = SavedPlay(store: files)
        saved.dismiss()
        saved.dismiss()
        let invite = try Invite("http://localhost/play#abcdefghijklmnopqrstuv.abcdefghijklmnopqrstuw", site: "", local: true)
        let id = DrawingID(round: room.roundID, seat: .one, invite: invite)
        let stay = Draft.staying(at: room.scene.start(of: .one))
        saved.save(stay, for: id)
        #expect(files[.liveDrawing] == broken)
        #expect(saved.notice == "Saving is off. Keep the app open.")
        files.blocked = nil
        saved.save(stay, for: id)
        #expect(files[.damagedLiveDrawing] == broken)
        #expect(files[.liveDrawing] != broken)
    }

    @Test func brokenSaveStaysUntilNotice() throws {
        let folder = repo.appending(path: "apps/ios/Packages/DuckKit/.build/").appending(path: UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: folder) }
        let files = PlayFiles(folder: folder)
        let broken = Data("broken".utf8)
        try files.write(broken, to: .solo)
        let content = try madeUp()
        let saved = SavedPlay(store: files)
        #expect(saved.solo(content) == nil)
        #expect(try files.read(.solo) == nil)
        #expect(try files.read(.damagedSolo) == broken)
        #expect(saved.notice == "Could not read your saved round.")
        saved.dismiss()
        #expect(saved.notice == nil)
        #expect(try files.read(.damagedSolo) == nil)
        #expect(try files.read(.solo) == nil)
    }

    @Test @MainActor func keepOldSingleDrawingWhenAnotherSeatDraws() throws {
        let room = Room(content: try madeUp())
        let files = MemoryStore()
        let invite = try CoachSessionTests().ticket().invite
        let ids = [Seat.one, .two].map { DrawingID(round: room.roundID, seat: $0, invite: invite) }
        let first = Draft.staying(at: room.scene.start(of: .one))
        SavedPlay(store: files).save(first, for: ids[0])
        let legacy = try #require(files[.liveDrawing])
        #expect(legacy.first == 123)
        SavedPlay(store: files).save(.staying(at: room.scene.start(of: .two)), for: ids[1])
        let back = SavedPlay(store: files)
        #expect(back.drawing(ids[0], scene: room.scene, endsAt: 10, content: room.content) == first)
    }

    @Test(arguments: [SaveFile.liveDrawing, .locks])
    func failedReadMergesSeatsOnRecovery(_ file: SaveFile) throws {
        final class Store: PlayStore {
            let files = MemoryStore()
            let blocked = Mutex<SaveFile?>(nil)
            func read(_ key: SaveFile) throws -> Data? {
                if blocked.withLock({ $0 }) == key { throw CocoaError(.fileReadUnknown) }
                return files[key]
            }
            func write(_ data: Data?, to key: SaveFile) throws { try files.write(data, to: key) }
        }
        let room = Room(content: try madeUp())
        let store = Store()
        let saved = SavedPlay(store: store)
        func invite(_ code: String) throws -> Invite {
            try Invite("http://localhost/play#abcdefghijklmnopqrstuv." + String(repeating: code, count: 22), site: "", local: true)
        }
        let first = try invite("a"), second = try invite("b")
        func save(_ seat: Seat, _ link: Invite) {
            let draft = Draft.staying(at: room.scene.start(of: seat))
            if file == .locks {
                var player = LiveSeat(code: link.code)
                _ = player.step(.start, at: 0)
                _ = player.step(.message(.welcome(seat, "made-up")), at: 1)
                player.restoreLock(seat: seat, round: room.roundID, draft: draft, reason: nil)
                saved.sync(player, in: link)
            } else {
                saved.save(draft, for: DrawingID(round: room.roundID, seat: seat, invite: link))
            }
        }
        save(.one, first)
        let bytes = try #require(store.files[file])
        let json = try JSONSerialization.jsonObject(with: bytes)
        let row = try #require((json as? [[String: Any]])?.first ?? json as? [String: Any])
        var stale = row
        stale["boot"] = "another start"
        stale["savedAt"] = Date.now.timeIntervalSinceReferenceDate - 86_401
        let original = try JSONSerialization.data(withJSONObject: [row, stale])
        store.files[file] = original
        store.blocked.withLock { $0 = file }
        save(.two, second)
        #expect(store.files[file] == original)
        #expect(saved.notice == "Could not restore your drawing.")
        store.blocked.withLock { $0 = nil }
        func has(_ play: SavedPlay, _ seat: Seat, _ link: Invite) -> Bool {
            if file == .locks { return play.resume(link, token: "made-up").held }
            let id = DrawingID(round: room.roundID, seat: seat, invite: link)
            return play.drawing(id, scene: room.scene, endsAt: 10, content: room.content) != nil
        }
        #expect(has(saved, .two, second))
        let back = SavedPlay(store: store)
        #expect(has(back, .one, first))
        #expect(has(back, .two, second))
    }

    @Test(arguments: [true, false])
    func forgetErasesWhatItCannotRead(_ writable: Bool) throws {
        final class Store: PlayStore {
            let files = MemoryStore()
            let fault = Mutex<(read: Bool, write: Bool)>((false, false))
            func read(_ key: SaveFile) throws -> Data? {
                if fault.withLock({ $0.read }) { throw CocoaError(.fileReadUnknown) }
                return files[key]
            }
            func write(_ data: Data?, to key: SaveFile) throws {
                if fault.withLock({ $0.write }) { throw CocoaError(.fileWriteUnknown) }
                try files.write(data, to: key)
            }
        }
        let room = Room(content: try madeUp())
        let store = Store()
        let link = try Invite("http://localhost/play#abcdefghijklmnopqrstuv.abcdefghijklmnopqrstuw", site: "", local: true)
        let id = DrawingID(round: room.roundID, seat: .one, invite: link)
        let saved = SavedPlay(store: store)
        saved.save(Draft.staying(at: room.scene.start(of: .one)), for: id)
        #expect(store.files[.liveDrawing] != nil)
        store.fault.withLock { $0 = (true, !writable) }
        _ = saved.drawing(id, scene: room.scene, endsAt: 10, content: room.content)
        saved.dismiss()
        saved.clearRooms()
        #expect((store.files[.liveDrawing] == nil) == writable)
        #expect((saved.notice == nil) == writable)
        store.fault.withLock { $0 = (false, false) }
        #expect(saved.drawing(id, scene: room.scene, endsAt: 10, content: room.content) == nil)
        #expect(store.files[.liveDrawing] == nil)
    }

    @Test func aLostLiveDraftIsDifferentFromALock() throws {
        let files = MemoryStore()
        let saved = SavedPlay(store: files)
        let room = Room(content: try madeUp())
        let invite = try Invite("http://localhost/play#abcdefghijklmnopqrstuv.abcdefghijklmnopqrstuw", site: "", local: true)
        let id = DrawingID(round: room.roundID, seat: .one, invite: invite)
        saved.save(.staying(at: room.scene.start(of: .one)), for: id)
        var player = LiveSeat(code: invite.code)
        _ = player.step(.start, at: 0)
        _ = player.step(.message(.welcome(.one, "made-up")), at: 1)
        _ = player.step(.message(.view(.waiting)), at: 2)
        saved.sync(player, in: invite)
        #expect(saved.notice == "Could not restore your drawing.")
        #expect(files[.liveDrawing] == nil)
        #expect(files.files.count == 1)
        saved.dismiss()
        #expect(files[.liveDrawing] == nil)
    }

    @Test func reopeningJoinBeforeOKCleansUpOnce() {
        let play = SavedPlay(store: MemoryStore())
        var removed = 0
        play.tell("Could not save your changes.")
        for _ in 0..<2 {
            play.onDismiss("Could not restore your seat.") { removed += 1 }
        }
        play.dismiss()
        #expect(removed == 0)
        play.dismiss()
        #expect(removed == 1)
        #expect(play.notice == nil)
    }

    @MainActor @Test func aReplacementSurvivesClosingBeforeOK() throws {
        let files = MemoryStore()
        let content = try madeUp()
        let broken = Data("broken".utf8)
        files[.solo] = broken
        let saved = SavedPlay(store: files)
        #expect(saved.solo(content) == nil)
        saved.saveDraft(Room(content: content), sentence: "Go.")
        saved.flushDrafts()
        let reopened = SavedPlay(store: files)
        #expect(reopened.solo(content)?.sentence == "Go.")
        #expect(reopened.notice == "Could not read your saved round.")
        #expect(files.files.values.contains(broken))
        reopened.dismiss()
        #expect(!files.files.values.contains(broken))
        #expect(SavedPlay(store: files).solo(content)?.sentence == "Go.")
    }

    @Test func drawingsSurviveClosingBeforeOK() throws {
        let content = try madeUp()
        let room = Room(content: content)
        let invite = try Invite("http://localhost/play#abcdefghijklmnopqrstuv.abcdefghijklmnopqrstuw", site: "", local: true)
        let files = MemoryStore()
        let broken = Data("broken".utf8)
        files[.soloDrawing] = broken
        files[.liveDrawing] = broken
        let play = SavedPlay(store: files)
        let ids = [DrawingID(round: room.roundID, seat: .one), DrawingID(round: room.roundID, seat: .one, invite: invite)]
        let stay = Draft.staying(at: room.scene.start(of: .one))
        for id in ids {
            #expect(play.drawing(id, scene: room.scene, endsAt: room.endsAt, content: content) == nil)
            play.save(stay, for: id)
        }
        let reopened = SavedPlay(store: files)
        for id in ids {
            #expect(reopened.drawing(id, scene: room.scene, endsAt: room.endsAt, content: content) == stay)
        }
        #expect(files.files.values.filter { $0 == broken }.count == 2)
        reopened.dismiss()
        #expect(files.files.count == 2)
        #expect(!files.files.values.contains(broken))
    }

    @Test func failedWritesLeaveGoodDataAlone() throws {
        let files = MemoryStore()
        let saved = SavedPlay(store: files)
        let room = Room(content: try madeUp())
        let id = DrawingID(round: room.roundID, seat: .one)
        let draft = Draft.staying(at: room.scene.start(of: .one))
        saved.save(draft, for: id)
        let good = try #require(files[.soloDrawing])
        var bad = draft
        bad.leaveAt = .nan
        saved.save(bad, for: id)
        #expect(saved.notice == "Could not save your changes.")
        #expect(files[.soloDrawing] == good)
        saved.dismiss()
        saved.save(bad, for: id)
        #expect(saved.notice == nil)
        saved.save(draft, for: id)
        let latest = try #require(files[.soloDrawing])
        files.fail = true
        saved.save(draft, for: id)
        #expect(saved.notice == "Could not save your changes.")
        #expect(files[.soloDrawing] == latest)
    }
}

@Test func cancelRewriteRestoresTheLastResultAfterRestart() throws {
    let content = try madeUp()
    var room = Room(content: content)
    try room.send("Wait.", goals: [.ignore])
    try room.lock(.staying(at: room.scene.start(of: .one)), seat: .one, round: room.roundID)
    try room.reveal()
    try room.next()
    room.markGoals([])
    var back = try Room.Snapshot(room).restore(content)
    back.cancelRewrite()
    guard case .revealed(let result, _) = back.view else { Issue.record("Missing result"); return }
    #expect(result.goals == [.ignore] && result.answers.count == 1)
    try back.next()
    try back.send("Go.")
    back.cancelRewrite()
    if case .drawing = back.view {} else { Issue.record("Already started") }
}
