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
