import Foundation
import Testing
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
        for text in ["bad", #"{"type":"view","view":{"phase":"waiting-for-coach"}}"#, "bad",
                     #"{"type":"new"}"#, #"{"type":"new"}"#, "pong"] {
            if let event = LiveSeat.frame(text) { _ = seat.step(event, at: 2) }
            #expect(seat.status != .stopped)
        }
        #expect(seat.step(.unreadable, at: 3) == [.disconnect])
        #expect(seat.fault?.why == "Could not read the room.")
        #expect(seat.step(.rejoin, at: 4) == [.connect])
        #expect(seat.step(.opened, at: 5) == [.send(.key("made-up-key"))])
    }

    @Test func firstWordsSurviveReopening() throws {
        let content = try madeUp()
        let files = MemoryStore()
        let saved = SavedPlay(store: files)
        let room = Room(content: content)
        saved.saveSolo(room, page: .arrows, line: LastLine(), sentence: "Wait here.")
        #expect(SavedPlay(store: files).solo(content)?.sentence == "Wait here.")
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

    @Test func aReplacementSurvivesClosingBeforeOK() throws {
        let files = MemoryStore()
        let content = try madeUp()
        let broken = Data("broken".utf8)
        files[.solo] = broken
        let saved = SavedPlay(store: files)
        #expect(saved.solo(content) == nil)
        saved.saveSolo(Room(content: content), page: .arrows, line: LastLine(), sentence: "Go.")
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
