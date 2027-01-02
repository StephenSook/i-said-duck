import Foundation
import Testing
@testable import DuckKit

private let madeUpRound = """
{"id":"first","wording":"Go","roundEndsAt":25,"entryAt":4,
 "scene":{"madeUp":true,"map":"Orchard","id":"fruit","players":[
 {"seat":1,"ours":true,"x":2,"y":5},{"seat":2,"ours":true,"x":2,"y":4},
 {"seat":3,"ours":true,"x":2,"y":3},{"seat":4,"ours":true,"x":2,"y":2},
 {"seat":5,"ours":true,"x":2,"y":1}]},
 "notes":{"text":"Watch here.","early":{"hits":1,"rounds":2,"from":"2030-01-01","to":"2030-01-02"},
 "spotLevel":0,"spot":[{"x":8,"y":4},{"x":9,"y":5},{"x":8,"y":6}]},
 "answers":[{"roundId":"first","seat":1,"path":[{"x":2,"y":5},{"x":5,"y":1},{"x":8,"y":5}],"stamp":null,"leaveAt":1,"endLevel":0}],
 "goals":[],"reasons":[],"reading":{"goalsMet":[],"sure":true,"groups":[],"uncoveredFor":1,"seats":[],"arrivals":[{"seat":1,"at":3}]}}
"""

private func drawing(_ round: String) -> String {
    #"{"type":"view","view":{"phase":"drawing","round":\#(round),"mine":null,"myReason":null}}"#
}

@Test func phoneRoundBounds() throws {
    let decoder = JSONDecoder()
    for end in ["-1", "0", "600", "601", "1e300"] {
        let round = madeUpRound.replacing(#""roundEndsAt":25"#, with: "\"roundEndsAt\":\(end)")
        let valid = end == "0" || end == "600"
        let nearby = try? decoder.decode(LiveRound.self, from: Data(round.utf8))
        #expect((nearby != nil) == valid)
        if case .message(.view(.drawing)) = LiveSeat.frame(drawing(round)) {
            #expect(valid)
        } else {
            #expect(!valid)
        }
    }
    _ = try decoder.decode(LiveShown.self, from: Data(madeUpRound.utf8))
    for (field, value) in [
        ("x", "1e300"), ("y", "-1"), ("entryAt", "1e300"), ("leaveAt", "601"),
        ("at", "1e300"), ("uncoveredFor", "-1"), ("endLevel", "11"), ("spotLevel", "-10"),
        ("hits", "3"), ("rounds", "10000001")
    ] {
        let changed = madeUpRound.replacingOccurrences(of: "\"\(field)\":[0-9]+", with: "\"\(field)\":\(value)", options: .regularExpression)
        try #require(changed != madeUpRound)
        #expect(throws: DecodingError.self, "\(field)") { try decoder.decode(LiveShown.self, from: Data(changed.utf8)) }
    }
    let path = Array(repeating: Point(x: 1, y: 1), count: try madeUp().constants.maxPoints)
    let draft = Draft(path: path, stamp: Stamp(ability: "Drone"))
    _ = try decoder.decode(Draft.self, from: JSONEncoder().encode(draft))
    var extra = draft
    extra.path.append(path[0])
    var late = draft
    late.stamp?.at = 1e300
    for bad in [extra, late] {
        let bytes = try JSONEncoder().encode(bad)
        #expect(throws: DecodingError.self) { _ = try decoder.decode(Draft.self, from: bytes) }
    }
    let long = madeUpRound.replacing("Go", with: String(repeating: "a", count: 201))
    #expect(throws: DecodingError.self) { try decoder.decode(LiveRound.self, from: Data(long.utf8)) }
}

private func flipped(_ file: String) -> String {
    file.replacing(#""madeUp":true"#, with: #""madeUp":false"#)
}

@Test func onlyOnlineCanAskForAnotherSeason() throws {
    let round = flipped(madeUpRound)
    #expect(throws: DecodingError.self) { try JSONDecoder().decode(LiveRound.self, from: Data(round.utf8)) }
    guard case .message(.view(.drawing(let live, nil, nil))) = LiveSeat.frame(drawing(round)) else {
        Issue.record("The live room refused the round before it could ask for the floor.")
        return
    }
    #expect(!live.round.scene.madeUp)
}

private let madeUpFloor = """
{"madeUp":true,"name":"Orchard","size":{"w":10,"h":10},
 "walls":[[{"x":4,"y":3},{"x":6,"y":3},{"x":6,"y":7},{"x":4,"y":7}]],
 "places":[{"name":"Apple tree","at":{"x":8,"y":5},"level":0}]}
"""
private let madeUpMaps = #"{"madeUp":true,"maps":[\#(madeUpFloor)]}"#
private let madeUpWorld = madeUpFloor.replacing("Orchard", with: "Garden")
private let madeUpPlaces = #"{"madeUp":true,"places":{}}"#
private let answer = #"{"address":"/solo/v1_A-/"}"#
private let base = "https://example.org:8443"
private let room = String(repeating: "a", count: 22)
private let link = base + "/play#" + room + "." + String(repeating: "b", count: 22)

private func invite() throws -> Invite { try Invite(link, site: base, local: false) }

private struct Bytes: AsyncSequence, AsyncIteratorProtocol {
    var data: Data
    var index = 0
    func makeAsyncIterator() -> Self { self }
    mutating func next() async throws -> UInt8? {
        guard index < data.count else { return nil }
        defer { index += 1 }
        return data[index]
    }
}

private actor Site: SeasonHTTP {
    var requests: [URLRequest] = []
    var files = ["now": answer, "world.json": madeUpWorld, "maps.json": madeUpMaps, "places.json": madeUpPlaces]
    var version = "v1_A-"
    var type = "application/json; charset=UTF-8"
    var firstType = "application/json"
    var status = 200
    var delay = Duration.zero

    func set(_ key: String, _ value: String) { files[key] = value }
    func change(version: String = "v1_A-", type: String = "application/json", status: Int = 200, delay: Duration = .zero) {
        self.version = version
        self.type = type
        self.status = status
        self.delay = delay
    }
    func sendPage() { firstType = "text/html" }
    func flip() { files = files.mapValues(flipped) }

    func get(_ file: SeasonFile) async throws -> Data {
        let request = file.request
        requests.append(request)
        if delay > .zero { try await Task.sleep(for: delay) }
        let url = try #require(request.url)
        let first = url.path == "/solo/now"
        let text = try #require(files[url.lastPathComponent])
        var headers = ["Content-Type": first ? firstType : type]
        if !first { headers["X-Season-Version"] = version }
        let response = try #require(HTTPURLResponse(url: url, statusCode: first ? 200 : status, httpVersion: nil, headerFields: headers))
        return try await file.read(response, bytes: Bytes(data: Data(text.utf8)))
    }
}

private func view(_ text: String) throws -> ServerMsg.View {
    guard case .message(.view(let view)) = LiveSeat.frame(text) else { throw CocoaError(.coderReadCorrupt) }
    return view
}

@Suite @MainActor struct SeasonTests {
    @Test(arguments: [true, false])
    func anotherFloor(madeUp flag: Bool) async throws {
        let site = Site()
        if !flag { await site.flip() }
        let content = try madeUp()
        #expect(!content.examples.contains { $0.world.name == "Orchard" })
        let maps = LiveMaps(content: content, invite: try invite(), http: site, timeout: patient)
        maps.show(.waiting)
        #expect(maps.madeUp == nil, "no round has been shown yet")
        let raw = flag ? madeUpRound : flipped(madeUpRound)
        let input = try view(drawing(raw))
        maps.show(input)
        #expect(maps.madeUp == flag)
        #expect(maps.state == .loading)
        await maps.task?.value
        let floor = try #require(maps.current)
        #expect(floor.world.madeUp == flag)
        #expect(floor.world.name == "Orchard")
        let walks = await floor.walks()
        let path = try #require(walks.first?.routeFrom[.one])
        #expect(path.count > 2)
        #expect(zip(path, path.dropFirst()).allSatisfy { !floor.world.blocks(from: $0, to: $1) })
        #expect(floor.constants.fault(in: Draft(path: path), roundEndsAt: 25) == nil)
        let reveal = try view(#"{"type":"view","view":{"phase":"revealed","now":\#(raw),"before":null,"control":null}}"#)
        maps.show(reveal)
        guard case .revealed(let shown, _, _) = reveal else { Issue.record("Missing reveal"); return }
        #expect(shown.reveal(in: floor).plans.first?.place == "Apple tree")
        #expect(TableModel(content: floor, live: shown).world == floor.world)
        let requests = await site.requests
        #expect(requests.count == 4)
        // The room's id, and never the seat code beside it.
        #expect(Set(requests.compactMap { $0.url?.absoluteString }) == Set([base + "/solo/now?room=" + room] +
            ["world","maps","places"].map { base + "/solo/v1_A-/\($0).json" }))
        #expect(requests.allSatisfy { $0.httpMethod == "GET" && !$0.httpShouldHandleCookies && $0.cachePolicy == .reloadIgnoringLocalCacheData })
    }

    @Test func redirectCannotStartASecondRequest() async throws {
        let session = URLSession(configuration: SeasonConnection.configuration)
        defer { session.invalidateAndCancel() }
        let home = try #require(invite().site)
        let task = session.dataTask(with: home)
        let response = try #require(HTTPURLResponse(url: home, statusCode: 302, httpVersion: nil, headerFields: nil))
        let other = URLRequest(url: try #require(URL(string: "https://other.test/")))
        let next = await withCheckedContinuation { reply in
            SeasonConnection().urlSession(session, task: task, willPerformHTTPRedirection: response, newRequest: other) {
                reply.resume(returning: $0)
            }
        }
        #expect(next == nil)
    }

    @Test func onlyMismatchesFetch() async throws {
        let site = Site()
        let content = try madeUp()
        let maps = LiveMaps(content: content, invite: try invite(), http: site, timeout: patient)
        maps.show(.waiting)
        for example in content.examples {
            let raw = madeUpRound.replacing("Orchard", with: example.world.name)
            maps.show(try view(drawing(raw)))
            #expect(maps.current?.world == example.world)
        }
        #expect(await site.requests.isEmpty)
        await site.set("world.json", madeUpWorld.replacing("Garden", with: content.world.name))
        await site.flip()
        maps.show(try view(drawing(flipped(madeUpRound.replacing("Orchard", with: content.world.name)))))
        await maps.task?.value
        #expect(maps.current?.world.madeUp == false)
        #expect(await site.requests.count == 4)
    }

    @Test(arguments: ["version", "redirect", "status", "type", "big", "slow", "size", "name", "point", "missing",
                      "flags", "scene", "places", "foreign", "long", "empty", "query", "off", "a page", "not JSON", "extra"])
    func badSeason(_ why: String) async throws {
        let site = Site()
        switch why {
        case "version": await site.change(version: "other")
        case "redirect": await site.change(status: 302)
        case "status": await site.change(status: 206)
        case "type": await site.change(type: "application/json; charset=utf-16")
        case "big": await site.set("maps.json", madeUpMaps + String(repeating: " ", count: 2_000_001))
        case "slow": await site.change(delay: .milliseconds(70))
        case "size": await site.set("maps.json", madeUpMaps.replacing(#""w":10"#, with: #""w":0"#))
        case "name": await site.set("maps.json", madeUpMaps.replacing("Apple tree", with: " "))
        case "point": await site.set("world.json", madeUpWorld.replacing(#""x":8"#, with: #""x":1e999"#))
        case "missing": await site.set("maps.json", madeUpMaps.replacing("Orchard", with: "Hill"))
        case "scene": await site.flip()
        case "flags": await site.set("maps.json", flipped(madeUpMaps))
        case "places": await site.set("places.json", flipped(madeUpPlaces))
        case "foreign": await site.set("now", answer.replacing("/solo/", with: "https://other.test/solo/"))
        case "long": await site.set("now", answer.replacing("v1_A-", with: String(repeating: "x", count: 65)))
        case "empty": await site.set("now", answer.replacing("v1_A-", with: ""))
        case "query": await site.set("now", answer.replacing("v1_A-", with: "v1_A-?"))
        case "off": await site.set("now", #"{"address":null}"#)
        case "a page": await site.sendPage()
        case "not JSON": await site.set("now", "<html></html>")
        default: await site.set("maps.json", madeUpMaps.replacing(#""name":"Orchard""#, with: #""other":1,"name":"Orchard""#))
        }
        let maps = LiveMaps(content: try madeUp(), invite: try invite(), http: site,
                            timeout: why == "slow" ? .milliseconds(110) : .seconds(8))
        maps.show(try view(drawing(madeUpRound)))
        await maps.task?.value
        #expect(maps.state == .failed)
        #expect(maps.current == nil)
        if ["foreign", "long", "empty", "query", "off", "a page", "not JSON"].contains(why) {
            #expect(await site.requests.count == 1)
        }
    }
}

private let secondRound = madeUpRound.replacing("first", with: "second").replacing("Orchard", with: "Garden")

private func finished() throws -> ServerMsg.View {
    let count = #"{"hits":1,"rounds":2,"from":"2030-01-01","to":"2030-01-02"}"#
    return try view("""
    {"type":"view","view":{"phase":"finished","line":"Watch here.","mine":null,
     "card":{"who":"","withWhat":"","when":"","skipIf":"","leftOpen":true,"early":\(count),"later":\(count),"others":\(count)}}}
    """)
}

private final class NoWrites: PlayStore {
    func read(_ file: SaveFile) -> Data? { nil }
    func write(_ data: Data?, to file: SaveFile) { Issue.record("Unexpected write to \(file)") }
}

/// These tests run on the real clock, and a busy GitHub Mac used up the app's 8 seconds.
/// The app keeps its 8 seconds. Only the "slow" case above is about running out of time.
private let patient = Duration.seconds(120)

extension SeasonTests {
    @Test(arguments: [true, false])
    func onlyInMemory(flag: Bool) async throws {
        let site = Site()
        if !flag { await site.flip() }
        let content = try madeUp()
        let rooms = content.examples.map(\.world)
        let saved = SavedPlay(store: NoWrites())
        let maps = LiveMaps(content: content, invite: try invite(), http: site, timeout: patient)
        var player = LiveSeat(code: "made-up")
        _ = player.step(.start, at: 0, wall: .distantPast)
        _ = player.step(.message(.welcome(.one, "made-up")), at: 1, wall: .distantPast)
        let raw = flag ? madeUpRound : flipped(madeUpRound)
        _ = player.step(.message(.view(try view(drawing(raw)))), at: 2, wall: .distantPast)
        let start = maps.sync(&player, saved: saved)
        #expect(start == nil)
        await maps.task?.value
        let floor = try #require(maps.current)
        #expect(maps.packed == nil)
        let path = try #require(await floor.walks().first?.routeFrom[.one])
        let id = try #require(player.drawingID(in: invite()))
        maps.save(Draft(path: path), for: id, player: player, saved: saved)
        let lock = ClientMsg.lock("first", Draft(path: path))
        #expect(player.step(.submit(lock), at: 3, wall: .distantPast) == [.send(lock)])
        _ = maps.sync(&player, saved: saved)
        let reveal = try view(#"{"type":"view","view":{"phase":"revealed","now":\#(raw),"before":null,"control":null}}"#)
        _ = player.step(.message(.view(reveal)), at: 4, wall: .distantPast)
        _ = maps.sync(&player, saved: saved)
        _ = player.step(.message(.view(try finished())), at: 5, wall: .distantPast)
        let widget = maps.sync(&player, saved: saved)
        guard case .finished(_, _, let mine) = player.view else { Issue.record("No card"); return }
        #expect(mine?.contains("Apple tree") == true)
        #expect(widget == nil)
        #expect(maps.current == nil)
        if case .revealed(let shown, _, _) = reveal { #expect(maps.map(for: shown.round) == nil) }
        #expect(content.examples.map(\.world) == rooms)
        let settings = SeasonConnection.configuration
        #expect(settings.urlCache == nil && settings.httpCookieStorage == nil && !settings.httpShouldSetCookies)
        #expect(settings.urlCredentialStorage == nil)
    }

    @Test func packedDrawingsAndCardsStillSave() throws {
        let files = MemoryStore()
        let saved = SavedPlay(store: files)
        let content = try madeUp()
        let invite = try invite()
        let maps = LiveMaps(content: content, invite: invite, http: Site(), timeout: patient)
        var player = LiveSeat(code: invite.code)
        _ = player.step(.start, at: 0)
        _ = player.step(.message(.welcome(.one, "made-up")), at: 1)
        let raw = madeUpRound.replacing("Orchard", with: content.world.name)
        _ = player.step(.message(.view(try view(drawing(raw)))), at: 2)
        _ = maps.sync(&player, saved: saved)
        let draft = Draft.staying(at: Point(x: 2, y: 5))
        maps.save(draft, for: try #require(player.drawingID(in: invite)), player: player, saved: saved)
        #expect(files[.liveDrawing] != nil)
        _ = player.step(.submit(.lock("first", draft)), at: 3)
        _ = maps.sync(&player, saved: saved)
        #expect(files[.locks] != nil)
        _ = player.step(.message(.view(try finished())), at: 4)
        let widget = maps.sync(&player, saved: saved)
        #expect(widget?.text == "Watch here.")
        #expect(saved.instructions()?.line == widget?.text)
    }

    @Test func localDebugExceptionCannotChooseTheSeasonHost() async throws {
        let local = try Invite(link.replacing(base, with: "http://localhost"), site: base, local: true)
        let site = Site()
        let maps = LiveMaps(content: try madeUp(), invite: local, http: site, timeout: patient)
        maps.show(try view(drawing(madeUpRound)))
        await maps.task?.value
        #expect(maps.state == .failed)
        #expect(await site.requests.isEmpty)
    }

    @Test func storedWalksMustStartOnTheseDots() async throws {
        let site = Site()
        let maps = LiveMaps(content: try madeUp(), invite: try invite(), http: site, timeout: patient)
        let paths = (1...5).map { seat in
            #""\#(seat)":[{"x":2,"y":\#(6-seat)},{"x":2,"y":1},{"x":8,"y":1},{"x":8,"y":5}]"#
        }.joined(separator: ",")
        await site.set("places.json", """
        {"madeUp":true,"places":{"fruit":[{"name":"Apple tree","at":{"x":8,"y":5},"level":0,"routeFrom":{\(paths)}}]}}
        """)
        maps.show(try view(drawing(madeUpRound)))
        await maps.task?.value
        let floor = try #require(maps.current)
        #expect(floor.stored?.first?.routeFrom[.one]?.count == 4)
        let moved = madeUpRound.replacing(#""x":2,"y":5"#, with: #""x":1,"y":5"#)
        maps.show(try view(drawing(moved)))
        await maps.task?.value
        let next = try #require(maps.current)
        #expect(next.stored == nil)
        #expect(await next.walks().first?.routeFrom[.one]?.first == Point(x: 1, y: 5))
    }

    @Test func aMissingOlderFloorDoesNotHideThisReveal() async throws {
        let site = Site()
        let maps = LiveMaps(content: try madeUp(), invite: try invite(), http: site, timeout: patient)
        let gone = madeUpRound.replacing("Orchard", with: "Gone").replacing("\"first\"", with: "\"zero\"")
        let reveal = try view(#"{"type":"view","view":{"phase":"revealed","now":\#(madeUpRound),"before":\#(gone),"control":null}}"#)
        maps.show(reveal)
        await maps.task?.value
        #expect(maps.state == .ready)
        #expect(maps.current?.world.name == "Orchard")
        guard case .revealed(_, let before?, _) = reveal else { Issue.record("Missing the older round"); return }
        #expect(maps.map(for: before.round) == nil)
    }

    @Test func aTenthLevelOnAnotherFloorIsFine() async throws {
        let site = Site()
        await site.set("world.json", madeUpWorld.replacing(#""level":0"#, with: #""level":10"#))
        let maps = LiveMaps(content: try madeUp(), invite: try invite(), http: site, timeout: patient)
        maps.show(try view(drawing(madeUpRound)))
        await maps.task?.value
        #expect(maps.state == .ready)
    }

    @Test func seasonChangesBetweenRounds() async throws {
        let site = Site()
        let maps = LiveMaps(content: try madeUp(), invite: try invite(), http: site, timeout: patient)
        let first = try view(drawing(madeUpRound))
        maps.show(first)
        await maps.task?.value
        #expect(maps.current?.world.name == "Orchard")
        await site.set("now", answer.replacing("v1_A-", with: "summer"))
        await site.change(version: "summer")
        await site.set("maps.json", #"{"madeUp":true,"maps":[]}"#)
        await site.set("world.json", madeUpWorld.replacing("Apple tree", with: "Pear tree"))
        maps.show(try view(drawing(secondRound)))
        await maps.task?.value
        #expect(maps.current?.world.places.first?.name == "Pear tree")
        let compare = try view(#"{"type":"view","view":{"phase":"revealed","now":\#(secondRound),"before":\#(madeUpRound),"control":null}}"#)
        maps.show(compare)
        #expect(maps.state == .ready)
        guard case .drawing(let live, _, _) = first else { Issue.record("Missing first round"); return }
        #expect(maps.map(for: live.round)?.world.name == "Orchard")
        let requests = await site.requests
        #expect(requests.count == 8)
        #expect(requests.suffix(3).allSatisfy { $0.url?.path.hasPrefix("/solo/summer/") == true })
    }

    @Test func retryKeepsSeat() async throws {
        let site = Site()
        let invite = try invite()
        let maps = LiveMaps(content: try madeUp(), invite: invite, http: site, timeout: patient)
        var player = LiveSeat(code: invite.code)
        _ = player.step(.start, at: 0)
        _ = player.step(.message(.welcome(.two, "made-up")), at: 1)
        _ = player.step(.message(.view(try view(drawing(madeUpRound)))), at: 2)
        await site.set("now", "")
        let saved = SavedPlay(store: NoWrites())
        _ = maps.sync(&player, saved: saved)
        await maps.task?.value
        #expect(maps.state == .failed)
        await site.set("now", answer)
        _ = maps.sync(&player, saved: saved)
        #expect(maps.state == .failed)
        maps.retry()
        await maps.task?.value
        #expect(maps.current?.world.name == "Orchard")
        #expect(player.status == .online && player.seat == .two)
        #expect(await site.requests.count == 5)
    }
}

// Hold the first reply even after cancellation, so the test decides when it arrives.
private actor LateSite: SeasonHTTP {
    let site = Site()
    let (started, signal) = AsyncStream<Void>.makeStream()
    private var pending: CheckedContinuation<Void, Never>?
    private var first = true

    func get(_ file: SeasonFile) async throws -> Data {
        let data = try await site.get(file)
        if first {
            first = false
            await withCheckedContinuation { pending = $0; signal.yield(()) }
        }
        return data
    }

    func answer() {
        pending?.resume()
        pending = nil
    }
}

extension SeasonTests {
    @Test(arguments: [true, false])
    func lateReply(end: Bool) async throws {
        let site = LateSite()
        let maps = LiveMaps(content: try madeUp(), invite: try invite(), http: site, timeout: patient)
        maps.show(try view(drawing(madeUpRound)))
        let old = try #require(maps.task)
        var started = site.started.makeAsyncIterator()
        _ = await started.next()
        if end { maps.show(try finished()) }
        else {
            maps.show(try view(drawing(secondRound)))
            await maps.task?.value
        }
        await site.answer()
        await old.value
        #expect(old.isCancelled)
        #expect(maps.state == .ready)
        #expect(maps.current?.world.name == (end ? nil : "Garden"))
    }
}

extension SeasonTests {
    @Test(arguments: [true, false, nil] as [Bool?])
    func reopenedCard(_ match: Bool?) throws {
        let content = try madeUp()
        let invite = try invite()
        let saved = SavedPlay(store: NoWrites())
        var player = LiveSeat(code: invite.code)
        let maps = LiveMaps(content: content, invite: invite, http: Site())
        _ = player.step(.start, at: 0, wall: .distantPast)
        _ = player.step(.message(.welcome(.one, "made-up")), at: 1, wall: .distantPast)
        if let match {
            let round = match ? flipped(madeUpRound) : madeUpRound
            _ = player.step(.message(.view(try view(drawing(round)))), at: 2, wall: .distantPast)
            _ = maps.sync(&player, saved: saved)
        }
        var keys = try SeatKeys(nil)
        keys.set(invite.code, token: "made-up", packed: maps.packedSeat, seat: player.seat, match: player.matchSource)
        maps.end()
        let back = try SeatKeys(JSONEncoder().encode(keys.rows))
        let row = try #require(back.row(invite.code))
        #expect(row.count == (match == nil ? 3 : 4))
        player = saved.resume(invite, token: row[1], match: back.matchSource(invite.code))
        let fresh = LiveMaps(content: content, invite: invite, http: Site())
        _ = player.step(.start, at: 0, wall: .distantPast)
        _ = player.step(.message(.welcome(.one, "made-up")), at: 1, wall: .distantPast)
        _ = player.step(.message(.view(try finished())), at: 2, wall: .distantPast)
        _ = fresh.sync(&player, saved: saved)
        #expect(player.status == .finished)
        #expect(fresh.madeUp == match.map { !$0 })
        _ = player.step(.tick, at: 3, wall: LiveSeat.matchEnd)
        #expect((player.view == nil) == (match != false))
    }

    @Test(arguments: [false, true])
    func rejoinWaitsForTheSameFloor(_ guessing: Bool) async throws {
        let site = Site()
        await site.flip()
        let maps = LiveMaps(content: try madeUp(), invite: try invite(), http: site, timeout: patient)
        let saved = SavedPlay(store: NoWrites())
        var player = LiveSeat(code: "made-up")
        let raw = flipped(madeUpRound)
        let guess = #"{"type":"view","view":{"phase":"guessing","round":\#(raw),"aboutSeat":2,"myGuess":null}}"#
        let page = try view(guessing ? guess : drawing(raw))
        let welcome = LiveSeat.Event.message(.welcome(.one, "made-up"))
        for event in [LiveSeat.Event.start, welcome, .message(.view(page))] {
            _ = player.step(event, at: 0, wall: .distantPast)
        }
        _ = maps.sync(&player, saved: saved)
        await maps.task?.value
        #expect(maps.current?.world.name == "Orchard")
        _ = player.step(.unreadable, at: 1, wall: .distantPast)
        _ = player.step(.unreadable, at: 2, wall: .distantPast)
        try #require(player.canRejoin)
        maps.end()
        _ = player.step(.rejoin, at: 3, wall: .distantPast)
        _ = player.step(welcome, at: 4, wall: .distantPast)
        #expect(maps.waitingForMap(player))
        _ = player.step(.message(.view(page)), at: 5, wall: .distantPast)
        _ = maps.sync(&player, saved: saved)
        #expect(maps.waitingForMap(player))
        await maps.task?.value
        #expect(!maps.waitingForMap(player))
        #expect(maps.current?.world.name == "Orchard")
    }

    @Test(arguments: ["personal", "duplicate", "failed"])
    func finishBeforeFloor(_ result: String) async throws {
        let saved = SavedPlay(store: NoWrites())
        let site = Site()
        await site.flip()
        if result == "failed" { await site.set("now", "") }
        guard case .finished(let line, let card, _) = try finished() else { Issue.record("Missing finish"); return }
        let finish = ServerMsg.View.finished(line, card, result == "duplicate" ? line : nil)
        let maps = LiveMaps(content: try madeUp(), invite: try invite(), http: site, timeout: patient)
        let raw = flipped(madeUpRound)
            .replacing(#""reasons":[]"#, with: #""reasons":[{"seat":1,"reason":{"word":"Go","basis":"chose-it","feel":"guessing"}}]"#)
            .replacing(#""goals":[]"#, with: #""goals":[{"how":"clear-with-ability","who":"any"}]"#)
            .replacing(#""goalsMet":[]"#, with: #""goalsMet":[false]"#)
        let reveal = try view(#"{"type":"view","view":{"phase":"revealed","now":\#(raw),"before":null,"control":null}}"#)
        var cards = [[String?]]()
        for slow in [false, true] {
            var player = LiveSeat(code: "made-up")
            _ = player.step(.start, at: 0, wall: .distantPast)
            _ = player.step(.message(.welcome(.one, "made-up")), at: 1, wall: .distantPast)
            _ = player.step(.message(.view(reveal)), at: 2, wall: .distantPast)
            _ = maps.sync(&player, saved: saved)
            let load = try #require(maps.task)
            if !slow { await load.value }
            _ = player.step(.message(.view(finish)), at: 3, wall: .distantPast)
            _ = maps.sync(&player, saved: saved) {
                _ = maps.sync(&player, saved: saved)
            }
            if slow {
                guard case .finished("Watch here.", _, nil) = player.visibleView else { Issue.record("Missing team line"); return }
                #expect(!maps.waitingForMap(player))
                await load.value
            }
            guard case .finished(let team, let card, let mine) = player.view else { Issue.record("Missing card"); return }
            if result == "personal" { #expect(mine?.contains("Apple tree") == true) }
            else { #expect(mine == nil) }
            #expect((card.feelLine != nil) == (result != "failed"))
            #expect((card.doneMeans != nil) == (result != "failed"))
            cards.append([team, mine, card.feelLine, card.doneMeans])
            #expect(player.finishedRound == nil)
            #expect(maps.current == nil)
            #expect(maps.state == .ready)
        }
        #expect(cards.first == cards.last)
    }

    @Test(arguments: ["packed", "site", "unknown"])
    func firstViewIsFinish(_ last: String) throws {
        let files = MemoryStore()
        let saved = SavedPlay(store: files)
        let content = try madeUp()
        let invite = try invite()
        let maps = LiveMaps(content: content, invite: invite, http: Site(), timeout: patient)
        var player = LiveSeat(code: invite.code)
        _ = player.step(.start, at: 0)
        _ = player.step(.message(.welcome(.one, "made-up")), at: 1)
        if last != "unknown" {
            let raw = madeUpRound.replacing("Orchard", with: content.world.name)
            let reveal = try view(#"{"type":"view","view":{"phase":"revealed","now":\#(raw),"before":null,"control":null}}"#)
            _ = player.step(.message(.view(reveal)), at: 2)
            _ = maps.sync(&player, saved: saved)
        }
        if last == "site" {
            _ = player.step(.message(.view(try view(drawing(secondRound)))), at: 3)
            _ = maps.sync(&player, saved: saved)
        }
        let reopened = SavedPlay(store: files)
        let fresh = LiveMaps(content: content, invite: invite, packedSeat: maps.packedSeat)
        player = reopened.resume(invite, token: "made-up")
        _ = player.step(.start, at: 0)
        _ = player.step(.message(.welcome(.one, "made-up")), at: 1)
        _ = player.step(.message(.view(try finished())), at: 2)
        let widget = fresh.sync(&player, saved: reopened)
        let expected = last == "packed" ? "Watch here." : nil
        #expect(widget?.text == expected)
        #expect(SavedPlay(store: files).instructions()?.line == expected)
    }
}

extension SeasonTests {
    @Test func anotherSeatStartsAtTheTree() async throws {
        let maps = LiveMaps(content: try madeUp(), invite: try invite(), http: Site(), timeout: patient)
        let raw = madeUpRound.replacing(#""x":2,"y":4"#, with: #""x":8,"y":5"#)
        maps.show(try view(drawing(raw)))
        await maps.task?.value
        let floor = try #require(maps.current)
        let tree = try #require(await floor.walks().first { $0.name == "Apple tree" })
        #expect(tree.routeFrom[.one]?.last == tree.at)
        #expect(tree.routeFrom[.two] == nil)
    }
}

@Test(arguments: [-10, -9, 2, 9, 10])
func startingLevels(_ level: Int) throws {
    let raw = madeUpRound.replacing(#""seat":1,"ours":true"#, with: #""seat":1,"ours":true,"level":\#(level)"#)
    let round = try? JSONDecoder().decode(LiveRound.self, from: Data(raw.utf8))
    guard (-9...9).contains(level) else {
        #expect(round == nil)
        return
    }
    let scene = try #require(round?.round.scene)
    let bytes = try JSONEncoder().encode(scene.players[0])
    let player = try #require(JSONSerialization.jsonObject(with: bytes) as? [String: Any])
    #expect(player["level"] as? Int == level)
    let hold = scene.staying(.one)
    #expect(hold.endLevel == level)
    #expect(try JSONDecoder().decode(Draft.self, from: JSONEncoder().encode(hold)) == hold)
    #expect(scene.staying(.two).endLevel == 0)
}

@Test(arguments: [5, 6, 7, 8, 9])
func revealGoalLimit(_ count: Int) throws {
    let goal = #"{"who":"any","how":"go-around","grade":"fine"}"#
    let marks = Array(repeating: goal, count: count).joined(separator: ",")
    let results = Array(repeating: "true", count: count).joined(separator: ",")
    let raw = madeUpRound.replacing(#""goals":[]"#, with: #""goals":[\#(marks)]"#)
        .replacing(#""goalsMet":[]"#, with: #""goalsMet":[\#(results)]"#)
    let text = #"{"type":"view","view":{"phase":"revealed","now":\#(raw),"before":null,"control":null}}"#
    if case .message(.view(.revealed(let shown, _, _))) = LiveSeat.frame(text) {
        #expect(count <= 8)
        #expect(shown.goals.count == count && shown.reading.goalsMet.count == count)
    } else { #expect(count > 8) }
}

extension SeasonTests {
    @Test(arguments: [true, false])
    func liveCardKeepsTheRevealChoice(_ connected: Bool) throws {
        let content = try madeUp()
        let maps = LiveMaps(content: content, invite: try invite(), http: Site(), timeout: patient)
        let saved = SavedPlay(store: MemoryStore())
        var player = LiveSeat(code: "made-up")
        _ = player.step(.start, at: 0)
        _ = player.step(.message(.welcome(.one, "made-up")), at: 1)
        let reasons = #""reasons":[{"seat":1,"reason":{"word":"Go","basis":"chose-it","feel":"guessing"}}]"#
        let raw = madeUpRound.replacing("Orchard", with: content.world.name).replacing(#""reasons":[]"#, with: reasons)
            .replacing(#""goals":[]"#, with: #""goals":[{"how":"clear-with-ability","who":"any"}]"#)
            .replacing(#""goalsMet":[]"#, with: #""goalsMet":[false]"#)
        let reveal = try view(#"{"type":"view","view":{"phase":"revealed","now":\#(raw),"before":null,"control":null}}"#)
        guard case .revealed(let now, _, _) = reveal else { Issue.record("Missing reveal"); return }
        let summary = try #require(now.reveal(in: content).feelLine)
        _ = player.step(.message(.view(reveal)), at: 2)
        _ = maps.sync(&player, saved: saved)
        if !connected {
            _ = player.step(.pause, at: 3)
            _ = player.step(.start, at: 4)
            _ = player.step(.message(.welcome(.one, "made-up")), at: 5)
        }
        _ = player.step(.message(.view(try finished())), at: 6)
        let widget = maps.sync(&player, saved: saved)
        guard case .finished(let team, let card, _) = player.view else { Issue.record("Missing finish"); return }
        #expect(card.feelLine == (connected ? summary : nil))
        let place = content.world.spotName(now.round.notes.spot, map: now.round.scene.map)
        #expect(card.doneMeans == (connected ? "Done means: at least one person clears \(place) with an ability." : nil))
        #expect(!team.contains(summary))
        #expect(widget?.text == team)
    }
}

extension SeasonTests {
    @Test func serverCloseDropsMatch() throws {
        var player = LiveSeat(code: "made-up")
        _ = player.step(.start, at: 0, wall: .distantPast)
        _ = player.step(.message(.welcome(.one, "made-up")), at: 1, wall: .distantPast)
        _ = player.step(.message(.view(try view(drawing(flipped(madeUpRound))))), at: 2, wall: .distantPast)
        #expect(player.view != nil)
        _ = player.step(.lost(4004), at: 3, wall: .distantPast)
        #expect(player.view == nil)
        #expect(!player.matchEnded && player.status == .stopped)
        #expect(player.step(.start, at: 4, wall: .distantPast).isEmpty)
    }
}

extension SeasonTests {
    @Test(arguments: [true, false])
    func offlineCutoff(madeUp flag: Bool) async throws {
        let end = LiveSeat.matchEnd
        let march = end.addingTimeInterval(28 * 86_400)
        let site = Site()
        if !flag { await site.flip() }
        let maps = LiveMaps(content: try madeUp(), invite: try invite(), http: site, timeout: patient)
        let saved = SavedPlay(store: NoWrites())
        var player = LiveSeat(code: "made-up")
        let next = try view(drawing(flag ? madeUpRound : flipped(madeUpRound)))
        _ = player.step(.start, at: 0, wall: .distantPast)
        _ = player.step(.message(.welcome(.one, "made-up")), at: 1, wall: .distantPast)
        _ = player.step(.message(.view(next)), at: 2, wall: end.addingTimeInterval(-0.001))
        _ = maps.sync(&player, saved: saved)
        await maps.task?.value
        #expect(maps.current != nil && player.view != nil)
        _ = player.step(.pause, at: 3, wall: end.addingTimeInterval(-0.001))
        _ = player.step(.start, at: 4, wall: end)
        _ = maps.sync(&player, saved: saved)
        #expect((player.view != nil) == flag)
        #expect((maps.current != nil) == flag)
        _ = player.step(.tick, at: 5, wall: march)
        #expect((player.view != nil) == flag)
        var late = LiveSeat(code: "made-up")
        _ = late.step(.start, at: 0, wall: march)
        _ = late.step(.message(.welcome(.one, "made-up")), at: 1, wall: march)
        _ = late.step(.message(.view(next)), at: 2, wall: march)
        #expect((late.view != nil) == flag)
    }
}
