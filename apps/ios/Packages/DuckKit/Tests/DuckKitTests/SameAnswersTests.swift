import Foundation
import Testing
@testable import DuckKit

private struct Cases: Decodable {
    struct Crossing: Decodable {
        let seat: Seat
        let path: [[Double]]
        let insert: [Double]
        let leaveAt, arrival, open: Double
    }
    struct Ability: Decodable {
        let seat: Seat
        let place, ability: String
        let at, leaveAt: Double
        let cleared: Bool
        let goalsMet: [Bool]
    }
    struct Wall: Decodable {
        let seat: Seat
        let path: [[Double]]
        let refusal: String
        let count: Int
    }
    struct Finish: Decodable {
        let stay: Seat
        let fields: [String]
        let refusal: String
        let allowOpen: Bool
    }
    struct Series: Decodable {
        let words, kinds: [String]
        let before: [Int]
    }
    struct Rounds: Decodable {
        let max: Int
        let refusal: String
    }
    let madeUp: Bool
    let scene: String
    let crossing: Crossing
    let ability: Ability
    let wall: Wall
    let finish: Finish
    let rounds: Rounds
    let series: [Series]
    let moves, points, sentences, seconds: [Row]
    let secondsWalk: [[Double]]

    // Each row has inputs followed by an expected result of a different type.
    struct Row: Decodable {
        var values: UnkeyedDecodingContainer
        init(from decoder: Decoder) throws { values = try decoder.unkeyedContainer() }
    }
}

private func point(_ xy: [Double]) -> Point { Point(x: xy[0], y: xy[1]) }

@Suite("Same answers as the website and Android") struct SameAnswersTests {
    private let cases: Cases
    private let content: Content
    private var record: SceneRecord { content.record(cases.scene) }

    init() throws {
        let data = try Data(contentsOf: repo.appending(path: "reader/cases/shared/round.json"))
        cases = try JSONDecoder().decode(Cases.self, from: data)
        content = try madeUp()
        try #require(cases.madeUp && content.scenes.first?.scene.id == cases.scene)
    }

    private func checkWords(_ error: Refusal) throws {
        let source = try String(contentsOf: repo.appending(path: "web/src/local/room.ts"), encoding: .utf8)
        #expect(source.contains("refuse('\(error.field)', '\(error.why)', '\(error.fix)')"))
    }

    private func drawing() throws -> Room {
        var room = Room(content: content)
        try room.send(Sentences.first)
        return room
    }

    private func reveal(_ room: inout Room, _ draft: Draft, _ seat: Seat) throws -> Shown {
        try room.lock(draft, seat: seat, round: room.roundID)
        try room.reveal()
        guard case .revealed(let now, _) = room.view else { throw ContentFault.notComplete(room.roundID) }
        #expect(now.missing == Seat.allCases.filter { $0 != seat })
        return now
    }

    @Test func crossing() throws {
        let c = cases.crossing
        var split = c.path
        split.insert(c.insert, at: split.count - 1)
        for path in [c.path, split] {
            var room = try drawing()
            let draft = Draft(path: path.map(point), leaveAt: c.leaveAt)
            let now = try reveal(&room, draft, c.seat)
            let table = TableModel(content: content, shown: now)
            let ribbon = try #require(table.ribbon(of: c.seat))
            #expect(abs(try #require(ribbon.atSpot) - c.arrival) < 0.000005)
            #expect(abs(table.covered - table.start - c.open) < 0.000005)
            for second in stride(from: 0.0, through: record.roundEndsAt, by: 1) {
                let share = (second - c.leaveAt) * content.constants.runSpeed / draft.path.metres
                #expect(metres(ribbon.at(second).point, try #require(draft.path.point(at: share))) < 1e-8)
            }
        }
    }

    @Test func ability() throws {
        let a = cases.ability
        var room = try drawing()
        var draft = try content.walk(a.seat, to: a.place, in: cases.scene, leaveAt: a.leaveAt)
        draft.stamp = Stamp(ability: a.ability)
        #expect(draft.stamp?.at == a.at)
        let now = try reveal(&room, draft, a.seat)
        let table = TableModel(content: content, shown: now)
        #expect(table.ribbon(of: a.seat)?.clears == a.cleared)
        #expect(now.reading.goalsMet == a.goalsMet)
        #expect(now.result == (a.goalsMet.contains(true) ? .met : .missed))
        #expect(table.covered == record.entryAt)
    }

    @Test func wall() throws {
        let w = cases.wall
        var room = try drawing()
        #expect(Refusal.wall.field == w.refusal)
        #expect(throws: Refusal.wall) { try room.lock(Draft(path: w.path.map(point)), seat: w.seat, round: room.roundID) }
        guard case .drawing(let page) = room.view else { Issue.record("Expected drawing"); return }
        #expect(page.locked.count == w.count)
    }

    @Test func moves() throws {
        for var row in cases.moves {
            let xy = try (0..<4).map { _ in try row.values.decode(Double.self) }
            let ok = try row.values.decode(Bool.self)
            let draft = Draft(path: [point(xy), point(Array(xy.suffix(2)))])
            #expect(content.constants.fault(in: draft, roundEndsAt: record.roundEndsAt) == (ok ? nil : .tooShort), "\(xy)")
            #expect(read([draft]).goalsMet.last == ok)
        }
    }

    @Test func points() throws {
        for var row in cases.points {
            let n = try row.values.decode(Int.self)
            let collected = try row.values.decode(Int.self)
            let fault = try row.values.decode(String.self)
            let start = record.scene.start(of: cases.wall.seat)
            let raw = (0..<n).map { Point(x: start.x + Double($0 % 2), y: start.y) }
            var stroke = Stroke(start: start, world: content.world, most: content.constants.maxPoints)
            for p in raw.dropFirst() { stroke.move(to: p) }
            #expect(stroke.path.count == collected)
            #expect(stroke.atLimit == (collected == content.constants.maxPoints))
            let expected = try #require(["scribble": Refusal.loops, "empty": .noPath][fault])
            #expect(content.constants.fault(in: Draft(path: raw), roundEndsAt: record.roundEndsAt) == expected)
        }
    }

    @Test func sentences() throws {
        for var row in cases.sentences {
            let text = try row.values.decode(String.self)
            let units = try row.values.decode(Int.self)
            let accepted = try row.values.decode(Bool.self)
            #expect(text.utf16.count == units)
            var room = Room(content: content)
            do {
                try room.send(" \(text)\n")
                #expect(accepted, "\(units)")
                guard case .drawing(let page) = room.view else { Issue.record("Expected drawing"); return }
                #expect(page.round.wording == text)
            } catch {
                #expect(!accepted, "\(units)")
                #expect(error.field == "wording")
                try checkWords(error)
            }
        }
    }

    @Test func finish() throws {
        let f = cases.finish
        var room = try drawing()
        _ = try reveal(&room, .staying(at: record.scene.start(of: f.stay)), f.stay)
        var line = LastLine(who: f.fields[0], withWhat: f.fields[1], when: f.fields[2], skipIf: f.fields[3])
        do { try room.finish(line); Issue.record("Should require an explicit choice") }
        catch { #expect(error.field == f.refusal); try checkWords(error) }
        line.leftOpen = f.allowOpen
        try room.finish(line)
        guard case .finished(let card) = room.view else { Issue.record("Expected a card"); return }
        #expect(card.line.leftOpen == f.allowOpen)
    }

    @Test func seriesAndRounds() throws {
        let kinds: [String: Shown.Kind] = ["first": .first, "new-words": .newWords, "same-words": .sameWords]
        for series in cases.series {
            var room = Room(content: content)
            for i in 0..<cases.rounds.max {
                if i > 0 { try room.next() }
                guard case .writing(let page) = room.view else { Issue.record("Expected writing"); return }
                let supplied = series.words.indices.contains(i)
                try room.send(supplied ? series.words[i] : Sentences.first)
                let seat = cases.finish.stay
                let now = try reveal(&room, .staying(at: page.scene.start(of: seat)), seat)
                guard case .revealed(_, let before) = room.view else { Issue.record("Expected reveal"); return }
                #expect(room.canChangeWords == (i + 1 < cases.rounds.max))
                if supplied {
                    let n = series.before[i]
                    let id = n == 0 ? nil : "round-\(n)"
                    #expect(page.before?.id == id)
                    #expect(before?.id == id)
                    #expect(now.kind == kinds[series.kinds[i]])
                }
            }
            let last = room.roundID
            #expect(!room.canChangeWords)
            do { try room.next(); Issue.record("Should refuse another round") }
            catch { #expect(error.field == cases.rounds.refusal); try checkWords(error) }
            #expect(room.roundID == last)
            guard case .revealed(let now, _) = room.view else { Issue.record("Lost the reveal"); continue }
            #expect(now.id == last)
            do { try room.finish(LastLine()); Issue.record("Expected the open choice") }
            catch { try checkWords(error) }
            try room.finish(LastLine(leftOpen: cases.finish.allowOpen))
        }
    }

    @Test func theCoachCanChangeOnlyTheMarks() throws {
        var room = Room(content: content)
        do { try room.send(Sentences.first, goals: []); Issue.record("Expected a refusal") }
        catch { #expect(error.field == "goals"); try checkWords(error) }
        let seat = cases.finish.stay
        var last: [Goal] = [.oneClears]
        for goals: [Goal] in [[.oneClears], [.oneClears, .ignore], [.goAround]] {
            guard case .writing(let page) = room.view else { Issue.record("Expected writing"); return }
            #expect(page.goals == last)
            if let base = page.before { #expect(base.goals == [.oneClears]) }
            try room.send(Sentences.first, goals: goals)
            let now = try reveal(&room, .staying(at: page.scene.start(of: seat)), seat)
            #expect(now.goals == goals)
            #expect(now.result == (goals == [.oneClears] ? .missed : .uncertain))
            #expect(now.goalLine.hasSuffix(now.result == .uncertain ? "too few to tell." : Sentences.leftOpen))
            try room.next()
            last = goals
        }
        try room.send(Sentences.first)
        let now = try reveal(&room, .staying(at: room.scene.start(of: seat)), seat)
        #expect(now.goals == last)
    }

    @Test func aMatchRequiresEveryFieldEvenWithTheTick() throws {
        let f = cases.finish
        let a = cases.ability
        var room = try drawing()
        var draft = try content.walk(a.seat, to: a.place, in: cases.scene, leaveAt: a.leaveAt)
        draft.stamp = Stamp(ability: a.ability)
        _ = try reveal(&room, draft, a.seat)
        var line = LastLine(who: f.fields[0], withWhat: f.fields[1], when: f.fields[2], skipIf: f.fields[3], leftOpen: true)
        // The shared miss can stay open. A match still needs a cue even with the tick.
        do { try room.finish(line); Issue.record("Expected a skip cue") }
        catch { #expect(error.field == "skipIf") }
        line.skipIf = "their alarm box is gone"
        for field in [\LastLine.who, \.withWhat, \.when, \.skipIf] {
            var partial = line
            partial[keyPath: field] = "  "
            #expect(throws: Refusal.self) { try room.finish(partial) }
        }
        try room.finish(line)
        guard case .finished(let card) = room.view else { Issue.record("Expected a card"); return }
        line.leftOpen = false
        #expect(card.line == line)
    }

    private func read(_ drafts: [Draft]) -> SpotReading {
        let answers = zip(Seat.allCases, drafts).map { Answer(seat: $0, draft: $1) }
        return SpotReading(record: record, constants: content.constants, answers: answers, goals: [.oneClears, .goAround, .ignore])
    }

    @Test func onlyOneTimelyUseClearsButAnyReachingUseCounts() throws {
        let a = cases.ability
        var walk = try content.walk(a.seat, to: a.place, in: cases.scene)
        let stay = Draft.staying(at: record.scene.start(of: cases.finish.stay))
        #expect(read([]).goalsMet == [false, false, false])
        #expect(read([stay]).goalsMet == [false, true, true])
        #expect(read([walk]).goalsMet == [false, false, true])
        walk.stamp = Stamp(ability: a.ability)
        var late = walk
        late.leaveAt = record.entryAt
        #expect(read([late]).goalsMet == [false, false, false])
        #expect(read([walk, late]).goalsMet == [true, false, false])
        #expect(read([walk, walk]).goalsMet == [false, false, false])
        walk.endLevel = record.spotLevel + 1
        let other = read([walk])
        #expect(other.goalsMet == [false, true, true])
        #expect(other.visits.first?.arrival == nil)
        #expect(other.covered == record.entryAt + content.constants.openWindow)
    }

    @Test func aReachAtTheBoundaryCountsThroughEntry() throws {
        let edge = try #require(record.spot.max { $0.x < $1.x })
        let near = Point(x: edge.x + content.constants.abilityReach, y: edge.y)
        let far = Point(x: near.x + content.constants.runSpeed, y: near.y)
        let stamp = Stamp(ability: cases.ability.ability, at: 0)
        var draft = Draft(path: [near, far], leaveAt: record.entryAt, stamp: stamp)
        #expect(read([draft]).goalsMet == [true, false, false])
        draft.leaveAt = record.entryAt.nextUp
        #expect(read([draft]).goalsMet == [false, false, false])
        draft.stamp?.at = Stamp.destination
        #expect(read([draft]).goalsMet == [false, true, true])
    }

    @Test func cornersAndEdges() throws {
        let square = [[0.0, 0], [2, 0], [2, 2], [0, 2]].map(point)
        #expect([Point]().distanceToSpot(square) == nil)
        #expect([square[0]].distanceToSpot(square) == 0)
        let tangent = [[-1.0, 1], [-1, 1], [1, -1]].map(point)
        #expect(abs(try #require(tangent.distanceToSpot(square)) - sqrt(2)) < 1e-9)
        let along = [[-1.0, 0], [3, 0]].map(point)
        #expect(along.distanceToSpot(square) == 1)
    }

    // The same seed, map area and split as web/src/table/crossing.test.ts.
    @Test func subdividingStraightSegments() {
        var random = Shake(seed: 772)
        func pick() -> Point { Point(x: random.next() * 60, y: random.next() * 40) }
        func blocked(_ path: [Point]) -> Bool {
            zip(path, path.dropFirst()).contains { content.world.blocks(from: $0, to: $1) }
        }
        let speed = content.constants.runSpeed
        let leave = cases.crossing.leaveAt
        for i in 0..<3000 {
            let a = pick(), b = pick(), c = pick()
            let p = [a, b, c], q = [a, between(a, b, random.next()), b, c]
            #expect(blocked(p) == blocked(q))
            var first = Shake(seed: Int32(i)), second = first
            let u = first.shaken(Draft(path: p), width: content.constants.fingerWidth)
            let v = second.shaken(Draft(path: q), width: content.constants.fingerWidth)
            #expect(metres(u.path[1], v.path[2]) < 1e-8)
            let original = read([Draft(path: p, leaveAt: leave)])
            let split = read([Draft(path: q, leaveAt: leave)])
            #expect(abs(original.covered - split.covered) < 1e-8)
            #expect(abs((original.visits[0].arrival ?? -1) - (split.visits[0].arrival ?? -1)) < 1e-8)
            for grow in [-content.constants.spotSlack, content.constants.spotSlack] {
                let u = p.distanceToSpot(record.spot, grow: grow)
                let v = q.distanceToSpot(record.spot, grow: grow)
                #expect(abs((u ?? -1) - (v ?? -1)) < 1e-8)
            }
            for second in 0...32 {
                let distance = (Double(second) - leave) * speed
                let u = p.point(at: distance / p.metres)!, v = q.point(at: distance / q.metres)!
                if metres(u, v) > 1e-8 { Issue.record("Split \(i) at \(second)"); return }
            }
        }
    }

    @Test func seconds() throws {
        let walk = Draft(path: cases.secondsWalk.map(point))
        for (i, row) in cases.seconds.enumerated() {
            var values = row.values
            let value = try values.decode(Double.self)
            let expected = try values.decode(String.self)
            #expect(TableWords.seconds(value) == expected)
            if i == 0 { #expect(TableWords.seconds(walk.thereAt(running: content.constants.runSpeed)) == expected) }
        }
    }
}
