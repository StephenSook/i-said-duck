import DuckCore
import Foundation
import Testing
@testable import NearbyKit

private func testFolder() -> URL {
    repo.appending(path: "apps/ios/Packages/NearbyKit/.build/\(UUID())")
}

@Test func roomFileReplacesTheTextAndClearsBothFiles() throws {
    let folder = testFolder()
    defer { try? FileManager.default.removeItem(at: folder) }
    let invite = try #require(try newCoachRoom().invites().first)
    let store = try RoomFile(folder: folder, invite: invite)
    try store.save(state: #"{"madeUp":true}"#)
    try store.save(state: #"{"madeUp":true,"new":true}"#)
    let saved = try RoomFile.read(store.id, in: folder)
    let intact = saved.invite == invite && saved.state.contains("new")
    #expect(intact)
    try Data().write(to: folder.appending(path: store.id + ".new"))
    try store.clear()
    try store.clear()
    #expect(try FileManager.default.contentsOfDirectory(atPath: folder.path).isEmpty)
}

@Test func aSaveWeCannotReadShowsWhatCameAndNeverWaits() throws {
    let folder = testFolder()
    defer { try? FileManager.default.removeItem(at: folder) }
    let invite = try #require(try newCoachRoom().invites().first)
    let store = try RoomFile(folder: folder, invite: invite)
    try store.save(state: #"{"state":"{\"now\":null}","madeUp":true}"#)
    #expect(!store.roundFlags.shown)
    try store.save(state: #"{"madeUp":true,"another":"shape"}"#)
    #expect(store.roundFlags.shown)
}

@Test func failedReplacementKeepsTheLastWholeRoom() throws {
    let folder = testFolder()
    defer { try? FileManager.default.removeItem(at: folder) }
    #expect(try RoomFile.ids(in: folder).isEmpty)
    let invite = try #require(try newCoachRoom().invites().first)
    let store = try RoomFile(folder: folder, invite: invite)
    try store.save(state: #"{"madeUp":true}"#)
    let next = folder.appending(path: store.id + ".new")
    try FileManager.default.createDirectory(at: next, withIntermediateDirectories: false)
    #expect(throws: ToolError.self) { try store.save(state: #"{"madeUp":true,"new":true}"#) }
    let previous = try RoomFile.read(store.id, in: folder)
    let intact = previous.invite == invite && previous.state == #"{"madeUp":true}"#
    #expect(intact)
    #expect(RoomFault.message(DuckError.NotSaved(why: "")) == RoomFault.notSaved.rawValue)
}

@Test func realCoreForgetsTheKeyOnEnd() throws {
    let folder = testFolder()
    defer { try? FileManager.default.removeItem(at: folder) }
    let invite = try #require(try newCoachRoom().invites().first)
    let store = try RoomFile(folder: folder, invite: invite)
    do {
        let phone = try joinRoom(invite: invite, store: store)
        defer { try? phone.end() }
        let saved = try RoomFile.read(store.id, in: folder)
        try phone.end()
        do {
            _ = try comeBack(invite: invite, state: saved.state, store: store)
            Issue.record("The old room still opened.")
        } catch DuckError.CannotComeBack(why: .keyGone) {}
    } catch DuckError.ToolsFailed(let why) where why.contains("keychain") {
        Issue.record("DuckCore could not use the system Keychain.")
    } catch {
        Issue.record("The room could not complete the key check.")
    }
}

@Test @MainActor func scanRecoversAKeyWithNoText() throws {
    let folder = testFolder(), keys = MemoryKeys()
    defer { try? FileManager.default.removeItem(at: folder) }
    let invite = try newCoachRoom().invites()[0]
    let file = try RoomFile(folder: folder, invite: invite)
    let player = PlayerRoom(line: MemoryLine(MemoryAir()), folder: folder)
    player.tools = keys
    defer { player.leave() }
    try autoreleasepool {
        let owner = PlayerRoom(line: MemoryLine(MemoryAir()), folder: folder)
        owner.tools = keys
        owner.join(NearbyWire.code(invite))
        try file.clear()
        player.join(NearbyWire.code(invite))
        #expect(player.state.fault == RoomFault.busy.rawValue)
        #expect(owner.savedID == file.id)
    }
    try #require(keys.hasKey)
    player.join(NearbyWire.code(invite))
    #expect(player.state.fault == nil)
    #expect(player.savedID == file.id)
}

@Test @MainActor func scanFinishesAnInterruptedLeave() throws {
    let folder = testFolder(), keys = MemoryKeys()
    defer { try? FileManager.default.removeItem(at: folder) }
    let invite = try newCoachRoom().invites()[0]
    let file = try RoomFile(folder: folder, invite: invite)
    do {
        let room = try PhoneRoom(invite: invite, tools: keys, store: file)
        keys.failForget.withLock { $0 = true }
        #expect(throws: DuckError.self) { try room.end() }
        keys.failForget.withLock { $0 = false }
    }
    try #require(try RoomFile.ids(in: folder).isEmpty && keys.hasKey)
    let player = PlayerRoom(line: MemoryLine(MemoryAir()), folder: folder)
    player.tools = keys
    defer { player.leave() }
    player.join(NearbyWire.code(invite))
    #expect(player.savedID == file.id && player.state.fault == nil)
}

@Test @MainActor func onlyAScanRejoinsWhenTheKeyIsGone() throws {
    let folder = testFolder()
    defer { try? FileManager.default.removeItem(at: folder) }
    let invite = try newCoachRoom().invites()[0]
    let file = try RoomFile(folder: folder, invite: invite)
    _ = try PhoneRoom(invite: invite, tools: MemoryKeys(), store: file)
    let player = PlayerRoom(line: MemoryLine(MemoryAir()), folder: folder)
    let keys = MemoryKeys()
    player.tools = keys
    defer { player.leave() }
    player.comeBack(file.id)
    #expect(player.state.fault == "This phone lost its key. Start a new room.")
    #expect(try RoomFile.ids(in: folder) == [file.id] && !keys.hasKey)
    player.join(NearbyWire.code(invite))
    #expect(player.savedID == file.id && keys.hasKey && player.state.fault == nil)
}

@Test(arguments: [true, false]) @MainActor func leavingDamagedTextWithAReadableInviteForgetsItsKey(missing: Bool) throws {
    let folder = testFolder(), keys = MemoryKeys()
    defer { try? FileManager.default.removeItem(at: folder) }
    let invite = try newCoachRoom().invites()[0]
    let file = try RoomFile(folder: folder, invite: invite)
    _ = try PhoneRoom(invite: invite, tools: keys, store: file)
    if missing {
        try JSONEncoder().encode(["invite": invite]).write(to: folder.appending(path: file.id + ".json"))
    } else {
        try file.save(state: "damaged")
    }
    let player = PlayerRoom(line: MemoryLine(MemoryAir()), folder: folder)
    player.tools = keys
    player.comeBack(file.id)
    #expect(player.state.fault == RoomFault.damaged.rawValue && keys.hasKey)
    player.leave()
    #expect(!keys.hasKey)
    #expect(try RoomFile.ids(in: folder).isEmpty)
}

@Test func alreadyJoinedPointsToTheSavedRoom() {
    #expect(RoomFault.message(DuckError.AlreadyJoined) == "This phone is in that room already. Open your saved room.")
}

@Test @MainActor func leaveRemovesOnlyTheFileWithTheBadInvite() throws {
    let folder = testFolder()
    defer { try? FileManager.default.removeItem(at: folder) }
    let invites = try newCoachRoom().invites()
    let extra = String(invites[0].dropLast()) + #","madeUp":true}"#
    let bad = try RoomFile(folder: folder, invite: extra)
    let other = try RoomFile(folder: folder, invite: invites[1])
    try bad.save(state: "damaged")
    try other.save(state: "damaged")
    let player = PlayerRoom(line: MemoryLine(MemoryAir()), folder: folder)
    player.tools = MemoryKeys()
    player.comeBack(bad.id)
    try #require(player.state.fault == CodeFault.invalid.rawValue)
    player.leave()
    #expect(player.state.fault == nil)
    #expect(try RoomFile.ids(in: folder) == [other.id])
}

@Test @MainActor func keyReadFailureDoesNotTurnIntoPermissionToClear() throws {
    let folder = testFolder(), keys = MemoryKeys()
    defer { try? FileManager.default.removeItem(at: folder) }
    let invite = try newCoachRoom().invites()[0]
    let file = try RoomFile(folder: folder, invite: invite)
    _ = try PhoneRoom(invite: invite, tools: keys, store: file)
    let player = PlayerRoom(line: MemoryLine(MemoryAir()), folder: folder)
    player.tools = keys
    keys.failRead.withLock { $0 = true }
    player.comeBack(file.id, active: false)
    player.leave()
    #expect(player.state.fault != nil && keys.hasKey)
    #expect(try RoomFile.ids(in: folder) == [file.id])
}

@Test(arguments: [true, false]) @MainActor func keyFailureKeepsTheFileForAnotherTry(damaged: Bool) throws {
    let folder = testFolder(), keys = MemoryKeys()
    defer { try? FileManager.default.removeItem(at: folder) }
    let invite = try newCoachRoom().invites()[0]
    let file = try RoomFile(folder: folder, invite: invite)
    _ = try PhoneRoom(invite: invite, tools: keys, store: file)
    if damaged { try file.save(state: "damaged") }
    let player = PlayerRoom(line: MemoryLine(MemoryAir()), folder: folder)
    player.tools = keys
    player.comeBack(file.id)
    keys.failForget.withLock { $0 = true }
    player.leave()
    #expect(player.state.fault != nil && keys.hasKey)
    #expect(try RoomFile.ids(in: folder) == [file.id])
    keys.failForget.withLock { $0 = false }
    player.leave()
    #expect(!keys.hasKey && player.state.fault == nil)
    #expect(try RoomFile.ids(in: folder).isEmpty)
}
