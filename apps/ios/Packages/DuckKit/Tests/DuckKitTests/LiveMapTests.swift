import Foundation
import Testing
@testable import DuckKit

@Suite struct LiveMapTests {
    @Test func crowdedSeats() {
        for width in [320.0, 390, 768, 1366] {
            let bounds = CGRect(x: 0, y: 0, width: width, height: width * 0.7)
            let side = max(21, width / 40)
            let dot = CGRect(x: 1, y: 1, width: side, height: side)
            let alone = dot.offsetBy(dx: width / 2, dy: width / 2)
            let starts = [dot.insetBy(dx: -side / 4, dy: 0), dot, dot, dot, alone]
            let labels = seatLabels(starts, in: bounds)
            #expect(labels.count == starts.count)
            #expect(labels.last == alone)
            for (i, box) in labels.enumerated() {
                #expect(bounds.contains(box))
                #expect(box.size == starts[i].size)
                #expect(!labels.prefix(i).contains(where: { $0.intersects(box) }))
                if i < 4 { #expect(!box.contains(CGPoint(x: dot.midX, y: dot.midY))) }
            }
        }
    }

    @Test func onlyCoachLinksCanInterrupt() throws {
        let site = RoomSite("https://example.org", debug: true)
        let pair = String(repeating: "a", count: 22) + "." + String(repeating: "b", count: 22)
        let link = site.origin + "/play#" + pair
        let invite = try site.universalLink(URL(string: link)!)
        #expect(invite.socket.absoluteString.hasSuffix("/socket"))
        #expect(!invite.socket.absoluteString.contains(invite.code))
        #expect(!String(describing: invite).contains(invite.code))
        #expect(!String(reflecting: invite).contains(invite.code))
        for bad in ["http://localhost/play#", "https://other.test/play#", "http://example.org/play#",
                    "https://example.org:444/play#", "https://example.org/play/?a#",
                    "https://example.org/play?x#", "https://example.org/p%6Cay#", "https://example.org/play#x"] {
            #expect(throws: Invite.Fault.self) { try site.universalLink(URL(string: bad + pair)!) }
        }
        #expect(throws: Invite.Fault.closed) { try RoomSite("", debug: true).universalLink(URL(string: link)!) }
        var player = LiveSeat(code: invite.code)
        _ = player.step(.start, at: 0)
        _ = player.step(.message(.refused(Refusal(field: "seatCode", why: invite.code, fix: invite.code))), at: 1)
        let fault = try #require(player.fault)
        #expect(!fault.why.contains(invite.code) && !fault.fix.contains(invite.code))
    }

    @Test func liveClock() throws {
        let content = try madeUp()
        let json = """
        {"id":"one","wording":"Go","roundEndsAt":20,"entryAt":2,
         "scene":{"madeUp":true,"id":"only-live","players":[
          {"seat":1,"ours":true,"x":6,"y":6},{"seat":2,"ours":true,"x":7,"y":21},
          {"seat":3,"ours":true,"x":5,"y":29},{"seat":4,"ours":true,"x":15,"y":25},
          {"seat":5,"ours":true,"x":19,"y":34}]},
         "notes":{"text":"Watch here.","early":{"hits":1,"rounds":2,"from":"2030-01-01","to":"2030-01-02"},
                  "spotLevel":0,"spot":[{"x":5,"y":18},{"x":7,"y":18},{"x":6,"y":20}]},
         "answers":[{"roundId":"one","seat":1,"path":[{"x":6,"y":6},{"x":6,"y":30}],"stamp":null,"leaveAt":1,"endLevel":0}],
         "goals":[],"reasons":[],"reading":{"goalsMet":[],"sure":true,"groups":[],"uncoveredFor":1,"seats":[],
         "arrivals":[{"seat":1,"at":3}]}}
        """
        let live = try JSONDecoder().decode(LiveShown.self, from: Data(json.utf8))
        let table = TableModel(content: content, live: live)
        for second in stride(from: 0.0, through: table.end, by: 0.1) {
            let frame = table.playback(at: second)
            #expect(frame.shares.keys.sorted() == [.one])
            #expect(frame.status == table.status(at: second))
            #expect(frame.tick(playing: true, reducedMotion: false) == (second >= 3 && second < table.limit))
            #expect(!frame.tick(playing: false, reducedMotion: false))
            #expect(!frame.tick(playing: true, reducedMotion: true))
        }
        #expect(table.playback(at: 1).shares[.one] == 0)
        #expect(table.playback(at: 2).status == .open)
        #expect(table.playback(at: 3).status == .covered)
        #expect(table.playback(at: 3).shares[.one] == content.constants.runSpeed * 2 / 24)
        #expect(table.playback(at: table.end).shares[.one] == 1)

        // A close call stays a close call at every second of the replay.
        let close = try JSONDecoder().decode(LiveShown.self, from: Data(json.replacingOccurrences(of: "\"sure\":true", with: "\"sure\":false").utf8))
        let unsure = TableModel(content: content, live: close)
        for second in [0, 2, 3, unsure.end] {
            let frame = unsure.playback(at: second)
            #expect(frame.status.rawValue == TableWords.unsure)
            #expect(!frame.tick(playing: true, reducedMotion: false))
            #expect(TableWords.spoken(unsure, at: second, following: nil, status: frame.status).contains(TableWords.unsure))
        }
    }
}
