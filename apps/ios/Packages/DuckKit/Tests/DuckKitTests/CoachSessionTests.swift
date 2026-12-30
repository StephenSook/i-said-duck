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

    @Test func refusedLostAndMalformedSavesCanRetry() throws {
        let refused = CoachSession(try ticket())
        #expect(refused.save() != nil)
        for wait in [408, 429] {
            refused.receive(wait, json: true, body: response())
            #expect(refused.waiting != nil)
            #expect(refused.save() != nil)
        }
        refused.receive(410, json: true, body: Data(#"{"why":"The match files are switched off."}"#.utf8))
        #expect(refused.waiting != nil && !refused.shouldClearWaiting)
        #expect(refused.note == "The match files are switched off. Try again later.")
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
