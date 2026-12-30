import Foundation
import Testing
@testable import DuckKit

// madeUp: true
@MainActor struct CoachSessionTests {
    let site = RoomSite("https://example.org", debug: false)
    let codes = (0...9).map { String(repeating: String($0), count: 22) }

    func ticket() throws -> CoachTicket {
        try CoachTicket(saved: [site.origin, codes[0], codes[1], "new"] + Array(codes[2...6]), site: site)
    }

    @Test func coachStateHidesTheKeyBeforeSaving() throws {
        let old = try ticket()
        let seat = LiveSeat(coachToken: old.token)
        let hidden = [String(describing: seat), String(reflecting: seat)].allSatisfy { !$0.contains(old.token) }
        #expect(hidden)
    }

    @Test func saveOnceAndRestoreAfterTheRoomEnds() throws {
        let old = try ticket()
        let page = CoachSession(old)
        let post = try #require(page.save())
        #expect(page.save() == nil)
        #expect(post.httpMethod == "POST")
        #expect(post.url?.absoluteString == "https://example.org/api/sessions")
        #expect(post.value(forHTTPHeaderField: "Content-Type") == "application/json")
        #expect(post.value(forHTTPHeaderField: "Authorization") == "Bearer " + codes[1])
        #expect(post.httpBody == Data(#"{"roomId":"\#(codes[0])"}"#.utf8))
        #expect(!post.httpShouldHandleCookies && post.timeoutInterval == 5)
        page.receive(201, json: true, body: response())
        let receipt = try #require(page.receipt)
        #expect(page.waiting == nil && page.shouldClearWaiting)
        let stored = try JSONEncoder().encode([receipt])
        let restored = try #require(try JSONDecoder().decode([SessionReceipt].self, from: stored).first)
        let later = try #require(CoachSession(restored, site: site))
        #expect(CoachSession(restored, site: RoomSite("https://other.org", debug: false)) == nil)
        #expect(later.link?.absoluteString == "https://example.org/saved#" + codes[7])
        let get = try #require(later.open())
        #expect(get.url?.absoluteString == "https://example.org/api/sessions/" + codes[7])
        #expect(get.httpMethod == "GET" && get.httpBody == nil)
        #expect(get.value(forHTTPHeaderField: "Authorization") == nil)
        #expect(later.remove() == nil)
        later.receive(404, json: true)
        let delete = try #require(later.remove())
        #expect(delete.url == get.url && delete.httpMethod == "DELETE" && delete.httpBody == nil)
        #expect(delete.value(forHTTPHeaderField: "Authorization") == "Bearer " + codes[8])
        #expect(delete.value(forHTTPHeaderField: "Content-Type") == nil)
        #expect(later.remove() == nil)
        for value: Any in [old, page, receipt, later, post, get, delete] {
            for key in [codes[1], codes[8]] {
                #expect(!String(describing: value).contains(key))
                #expect(!String(reflecting: value).contains(key))
            }
        }
        later.receive(204, json: false)
        #expect(later.gone && later.receipt == nil && later.link == nil)
    }

    func response() -> Data {
        Data(#"{"id":"\#(codes[7])","deleteKey":"\#(codes[8])"}"#.utf8)
    }

    @Test func waitingTicketCanRetryForOneDayWithoutChangingItsRequest() throws {
        let started = Date(timeIntervalSince1970: 1_000)
        let record = WaitingSession(try ticket(), savedAt: started)
        #expect(record.isFresh(at: started.addingTimeInterval(-1)))
        #expect(record.isFresh(at: started.addingTimeInterval(86_399)))
        #expect(!record.isFresh(at: started.addingTimeInterval(86_400)))
        let stored = try JSONDecoder().decode(WaitingSession.self, from: JSONEncoder().encode(record))
        let page = try #require(CoachSession(stored, site: site, now: started.addingTimeInterval(1)))
        let post = try #require(page.save())
        #expect(page.waiting?.savedAt == started)
        #expect(post.value(forHTTPHeaderField: "Authorization") == "Bearer " + codes[1])
        #expect(post.httpBody == Data(#"{"roomId":"\#(codes[0])"}"#.utf8))
        #expect(String(describing: stored) == "Waiting session")
        #expect(String(reflecting: stored) == "Waiting session")
        page.receive(201, json: true, body: response())
        #expect(page.shouldClearWaiting && page.waiting == nil)
        #expect(page.link?.absoluteString == "https://example.org/saved#" + codes[7])
    }

    private final class Item: SessionItem {
        var data: Data?
        var writable = true
        func readData() -> Data? { data }
        func write(_ words: some Encodable) -> Bool {
            guard writable else { return false }
            data = try? JSONEncoder().encode(words)
            return data != nil
        }
        func remove() -> Bool { data = nil; return true }
    }

    private let receipts = Item()
    private let tickets = Item()
    private func restart() -> SavedSessions {
        SavedSessions(site: site, item: receipts, waitingItem: tickets)
    }

    @Test func finishedWinsOverActiveAtStartupAndOnDiscard() throws {
        let old = try ticket()
        let active = Item()
        func open() -> SavedSessions {
            SavedSessions(site: site, item: receipts, waitingItem: tickets, activeItem: active)
        }
        _ = open().keepFinished(old)
        #expect(active.write(try old.stored(match: false)))
        let back = open()
        #expect(active.data == nil)
        #expect(active.write(old.saved))
        back.discard(try #require(back.finished.first))
        #expect(active.data == nil && open().finished.isEmpty)
        var other = old.saved
        other[1] = codes[8]
        #expect(active.write(other))
        _ = back.keepFinished(old)
        let next = open()
        next.discard(try #require(next.finished.first))
        #expect(active.data != nil)
    }

    @Test func finishedIsNeverSentUntilChosen() async throws {
        let sessions = restart()
        let old = try CoachTicket(saved: ticket().saved + [codes[7]], site: site)
        let restored = try CoachTicket(saved: old.stored(match: false), site: site)
        #expect(restored.notes.choices.isEmpty)
        var listed = old
        let choice = #"{"id":"h","team":"Secret team","map":"Map","side":"attack","ability":"Smoke","early":{"hits":31,"rounds":50,"from":"2026-08-01","to":"2026-08-02"}}"#
        listed.notes.choices = [try JSONDecoder().decode(CoachPage.Choice.self, from: Data(choice.utf8))]
        #expect(try !listed.stored(match: true).joined().contains("Secret team"))
        _ = sessions.keepFinished(restored)
        let back = restart()
        await back.retryPending { _ in Issue.record("No permission to publish") }
        let page = try #require(back.finished.first)
        #expect(back.waiting.isEmpty)
        let available = page.screenLink != nil
        #expect(available)
        back.discard(page)
        let removed = page.screenLink == nil
        #expect(removed)
        #expect(restart().finished.isEmpty)
        let another = sessions.keepFinished(old)
        #expect(another.save() != nil)
        #expect(sessions.storeWaiting(another))
        #expect(restart().waiting.count == 1 && restart().finished.isEmpty)
    }

    private func room(_ letter: String) throws -> CoachSession {
        var record = try ticket().saved
        record[1] = String(repeating: letter, count: 22)
        return CoachSession(try CoachTicket(saved: record, site: site))
    }

    @Test func savingAnotherRoomKeepsTheFirstRequestAcrossRestart() throws {
        let sessions = restart()
        let a = try room("a")
        let first = try #require(a.save())
        #expect(sessions.storeWaiting(a))
        a.receive(0, json: false)
        let b = try room("b")
        #expect(b.save() != nil)
        #expect(sessions.storeWaiting(b))
        b.receive(201, json: true, body: response())
        #expect(sessions.update(b))
        let back = restart()
        #expect(back.pages.count == 1)
        let sameLink = back.pages.first?.link == b.link && b.link != nil
        #expect(sameLink)
        #expect(back.waiting.count == 1)
        let retry = try #require(back.waiting.first?.save())
        let sameRequest = retry == first && retry.httpBody == first.httpBody
            && retry.allHTTPHeaderFields == first.allHTTPHeaderFields
        #expect(sameRequest)
    }

    @Test func comingBackToAWaitingRoomCanSaveItAgain() throws {
        let sessions = restart()
        let a = try room("a")
        let first = try #require(a.save())
        #expect(sessions.storeWaiting(a))
        a.receive(0, json: false)
        let back = restart()
        let again = try room("a")
        let same = try #require(again.save()).httpBody == first.httpBody
        #expect(same)
        #expect(back.storeWaiting(again) && back.waiting.count == 1 && again.note.isEmpty)
        again.receive(201, json: true, body: response())
        #expect(back.update(again))
        #expect(restart().waiting.isEmpty && restart().pages.count == 1)
    }

    @Test func deletePersistsOnThePageThatSaved() throws {
        let sessions = restart()
        let a = try room("a")
        #expect(a.save() != nil)
        #expect(sessions.storeWaiting(a))
        a.receive(201, json: true, body: response())
        #expect(sessions.update(a))
        #expect(restart().pages.count == 1)
        #expect(a.remove() != nil)
        a.receive(204, json: false)
        #expect(sessions.update(a))
        #expect(!restart().hasSessions)
    }

    @Test func oldSingleRecordCanStillRetry() throws {
        let old = WaitingSession(try ticket())
        #expect(tickets.write(old))
        let back = restart()
        #expect(!back.unreadable)
        #expect(back.waiting.first?.waiting?.savedAt == old.savedAt)
    }

    @Test func fourWaitAndTheFifthCannotSend() async throws {
        let sessions = restart()
        for letter in ["a", "b", "c", "d"] {
            let a = try room(letter)
            #expect(a.save() != nil)
            #expect(sessions.storeWaiting(a))
            a.receive(-1, json: false)
        }
        let fifth = try room("e")
        #expect(fifth.save() != nil)
        #expect(!sessions.storeWaiting(fifth))
        #expect(!fifth.busy && fifth.note == "Four rooms still wait for an answer. Try those again first.")
        await sessions.send(.save, on: fifth)
        #expect(fifth.note == "Four rooms still wait for an answer. Try those again first.")
        #expect(restart().waiting.count == 4)
    }

    @Test func forgetKeepsDeleteAndRecoveryUntilConfirmed() throws {
        let sessions = restart()
        let page = try room("a")
        #expect(page.save() != nil)
        #expect(sessions.storeWaiting(page))
        receipts.writable = false
        page.receive(201, json: true, body: response())
        #expect(!sessions.update(page))
        _ = sessions.keepFinished(try ticket())
        sessions.forgetWaiting()
        #expect(!page.discarded && sessions.pages.first === page)
        #expect(restart().waiting.count == 1 && restart().finished.isEmpty)
        #expect(page.remove() != nil)
        page.receive(503, json: false)
        #expect(page.remove() != nil && page.receipt != nil)
        page.receive(204, json: false)
        #expect(sessions.update(page))
        #expect(page.gone && !restart().hasSessions)
    }

    @Test func forgetDropsAllTicketsAndIgnoresALateReply() throws {
        let sessions = restart()
        let a = try room("a")
        let b = try room("b")
        for page in [a, b] {
            #expect(page.save() != nil)
            #expect(sessions.storeWaiting(page))
        }
        sessions.forgetWaiting()
        a.receive(201, json: true, body: response())
        if a.receipt != nil || a.shouldClearWaiting { _ = sessions.update(a) }
        #expect(a.waiting == nil && b.waiting == nil)
        #expect(!sessions.hasSessions && !restart().hasSessions)
    }

    @Test func retryStorageFailureLeavesOldTicketInPlace() async throws {
        let old = WaitingSession(try ticket())
        #expect(tickets.write(old))
        let sessions = restart()
        tickets.writable = false
        await sessions.retryPending()
        #expect(sessions.reason == "This phone could not keep the delete key. An earlier try may still have saved this room. Try again.")
        #expect(restart().waiting.first?.waiting?.savedAt == old.savedAt)
    }

    @Test func expiredTicketLeavesOnlyTheFreshRoom() throws {
        let old = WaitingSession(try ticket(), savedAt: .now.addingTimeInterval(-86_400))
        let fresh = try room("b")
        #expect(fresh.save() != nil)
        let record = try #require(fresh.waiting)
        #expect(tickets.write([old, record]))
        #expect(restart().waiting.count == 1)
        let data = try #require(tickets.data)
        let kept = try JSONDecoder().decode([WaitingSession].self, from: data)
        #expect(kept.count == 1 && kept.first?.savedAt == record.savedAt)
    }

    @Test func receiptWriteFailureKeepsTheOriginalTicketWhenAnotherRoomStarts() throws {
        let sessions = restart()
        let a = try room("a")
        let post = try #require(a.save())
        #expect(sessions.storeWaiting(a))
        receipts.writable = false
        a.receive(201, json: true, body: response())
        #expect(!sessions.update(a))
        let b = try room("b")
        #expect(b.save() != nil)
        #expect(sessions.storeWaiting(b))
        let back = restart()
        #expect(back.waiting.count == 2)
        let sameRequest = back.waiting.first?.save() == post
        #expect(sameRequest)
        receipts.writable = true
        b.receive(201, json: true, body: Data(#"{"id":"\#(codes[9])","deleteKey":"\#(codes[0])"}"#.utf8))
        #expect(sessions.update(b))
        let saved = restart()
        #expect(saved.pages.count == 2 && saved.waiting.isEmpty)
    }

    @Test func retryContinuesAfterRefusalAndKeepsTheReason() async throws {
        let sessions = restart()
        for letter in ["a", "b"] {
            let page = try room(letter)
            #expect(page.save() != nil)
            #expect(sessions.storeWaiting(page))
            page.receive(-1, json: false)
        }
        var calls = 0
        await sessions.retryPending { page in
            #expect(sessions.busy)
            #expect(page.save() != nil)
            #expect(sessions.storeWaiting(page))
            calls += 1
            page.receive(calls == 1 ? 404 : 201, json: true, body: response())
        }
        #expect(calls == 2 && !sessions.busy)
        #expect(sessions.reason == "This session is missing or was deleted.")
        let back = restart()
        #expect(back.waiting.isEmpty && back.pages.count == 1)
    }

    @Test func storageFailureDistinguishesAnEarlierSend() throws {
        let page = CoachSession(try ticket())
        for _ in 0..<2 {
            #expect(page.save() != nil)
            page.notSent()
            #expect(page.note == "This phone could not keep the delete key, so we did not save it. Try again.")
        }
        #expect(page.save() != nil)
        page.receive(0, json: false)
        let record = try #require(page.waiting)
        let restored = try #require(CoachSession(record, site: site))
        for retry in [page, restored] {
            #expect(retry.save() != nil)
            retry.notSent()
            #expect(retry.note == "This phone could not keep the delete key. An earlier try may still have saved this room. Try again.")
        }
    }

    @Test func refusedLostAndMalformedSavesCanRetry() throws {
        let refused = CoachSession(try ticket())
        #expect(refused.save() != nil)
        for wait in [408, 429] {
            refused.receive(wait, json: true, body: response())
            #expect(refused.waiting != nil)
            #expect(refused.save() != nil)
        }
        refused.receive(410, json: true, body: Data(#"{"why":"The match files are closed now."}"#.utf8))
        #expect(refused.waiting != nil && !refused.shouldClearWaiting)
        #expect(refused.note == "The match files are closed now. Try again later.")
        #expect(refused.save() != nil)
        refused.receive(410, json: true, body: Data(#"{"why":"This session was deleted."}"#.utf8))
        #expect(refused.save()?.httpMethod == nil && refused.shouldClearWaiting)

        let page = CoachSession(try ticket())
        let request = try #require(page.save())
        page.receive(503, json: true, body: response())
        #expect(page.note.contains("The room server could not do that. Try again."))
        #expect(page.link == nil)
        #expect(page.save() == request)
        page.receive(0, json: false)
        #expect(page.waiting != nil && !page.shouldClearWaiting)
        #expect(page.note.contains("The link may still work.") && page.note.contains("Check your connection."))
        #expect(page.save() == request)
        page.receive(-1, json: false)
        #expect(page.waiting != nil)
        #expect(page.save() == request)
        page.receive(201, json: false, body: response())
        #expect(page.waiting != nil)
        for bad in ["{}", #"{"id":"\#(codes[1])","deleteKey":"\#(codes[8])"}"#,
                    #"{"id":"\#(codes[7])","deleteKey":"\#(codes[7])"}"#] {
            #expect(page.save() == request)
            page.receive(201, json: true, body: Data(bad.utf8))
            #expect(page.link == nil && !page.note.contains(codes[1]))
        }
        #expect(page.save() == request)
        page.receive(201, json: true, body: response())
        #expect(page.save() == nil)
        for code in [0, 403, 404] {
            #expect(page.remove() != nil)
            page.receive(code, json: code != 404)
            #expect(page.link != nil && page.note == "The link may still work. Try deleting it again.")
        }
        #expect(page.remove() != nil)
        page.receive(404, json: true)
        #expect(page.gone && page.receipt == nil && page.remove() == nil)
    }
}

@MainActor @Test func aSaveIsNotSentWhenThePhoneCannotKeepItsTicket() async throws {
    let codes = (0..<9).map { String(repeating: String($0), count: 22) }
    let page = CoachSession(try CoachSessionTests().ticket())
    await page.send(.save, beforeSave: { false })
    #expect(!page.busy && page.link == nil && page.note.contains("we did not save it"))
    #expect(!page.note.contains(codes[1]) && page.save() != nil)
}

@Test func aSavedSessionIsNamedByItsTime() {
    #expect(sessionTime(Date(timeIntervalSince1970: 1_893_456_060), in: .gmt) == "Jan 1, 12:01 AM")
}
