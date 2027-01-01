import CoreGraphics
import Foundation
import Testing
@testable import DuckKit

/// The table view says what the flat map says, with time going up.
@Suite("The table view") struct TableTests {
    let content: Content
    init() throws { content = try madeUp() }

    private func shown(_ record: SceneRecord, _ drafts: [Draft]) -> Shown {
        let round = Round(id: "test", scene: record.scene, notes: Notes(habit: content.habit(record.habitId), spot: record.spot), wording: "Cover the corner.")
        let answers = zip(Seat.allCases, drafts).map { Answer(seat: $0, draft: $1) }
        return Shown(round: round, kind: .first, answers: answers, goals: [.oneClears], content: content)
    }
    private func table(_ record: SceneRecord, _ drafts: [Draft]) -> TableModel { TableModel(content: content, shown: shown(record, drafts)) }

    /// The choices in web/e2e/table.spec.ts.
    private func practice(_ record: SceneRecord) throws -> TableModel {
        let id = record.scene.id
        return table(record, [
            try content.walk(.one, to: "Back yard", in: id), try content.walk(.two, to: "The corner", in: id, leaveAt: 6),
            try content.walk(.three, to: "Low road", in: id, leaveAt: 2), try content.walk(.four, to: "Middle gap", in: id, leaveAt: 4),
            .staying(at: record.scene.start(of: .five)),
        ])
    }

    static let moments = [0.0, 3.25, 6.5, 9.0, 18.0]
    static let turns = [-1.4, -0.55, 0, 0.8]

    /// Every made-up round, every place on it, five seats, five moments. The flat place comes from the path alone, as on the map.
    @Test func eachSeatIsWhereTheFlatMapHasItAtThatSecond() throws {
        var checked = 0
        for record in content.scenes {
            for place in content.places[record.scene.id]! {
                let walks = try Seat.allCases.map { try content.walk($0, to: place.name, in: record.scene.id, leaveAt: Double($0.rawValue)) }
                let table = table(record, walks)
                let picture = TableProjection(table: table, size: CGSize(width: 402, height: 402), turn: -0.55)
                for (ribbon, walk) in zip(table.ribbons, walks) {
                    #expect(abs(ribbon.end.second - walk.thereAt(running: 5.4)) < 1e-9)
                    for second in Self.moments {
                        let flat = walk.path.point(at: max(0, second - walk.leaveAt) * 5.4 / walk.path.metres)!
                        let dot = ribbon.at(second)
                        #expect(dot.second == second)
                        #expect(metres(dot.point, flat) < 1e-8, "\(record.scene.id), \(place.name), seat \(ribbon.id.rawValue) at \(second)")
                        // On the screen the dot is straight above its place on the floor, by its second.
                        let (floor, up) = (picture.place(flat), picture.place(dot))
                        #expect(abs(floor.x - up.x) < 1e-8 && abs(floor.y - up.y - second * picture.perSecond) < 1e-8)
                        checked += 1
                    }
                }
            }
        }
        #expect(checked == 1000)
    }

    /// A turned floor is still the same map: the same sides, square corners, not mirrored, and inside the picture.
    @Test(arguments: turns, [CGSize(width: 375, height: 300), CGSize(width: 402, height: 402), CGSize(width: 660, height: 720)])
    func theFloorKeepsItsShapeAndFitsAtEveryTurn(turn: Double, size: CGSize) throws {
        let table = try practice(content.scenes[0])
        let picture = TableProjection(table: table, size: size, turn: turn)
        let straight = TableProjection(table: table, size: size, turn: 0)
        let unit = (straight.place(Point(x: 76, y: 0)).x - straight.place(Point(x: 0, y: 0)).x) / 76
        func flat(_ p: Point) -> Point { let at = picture.place(p); return Point(x: at.x / unit, y: at.y / unit / 0.43) }
        let (a, b, d) = (flat(Point(x: 0, y: 0)), flat(Point(x: 76, y: 0)), flat(Point(x: 0, y: 52)))
        #expect(abs(metres(a, b) - 76) < 1e-6 && abs(metres(a, d) - 52) < 1e-6)
        #expect(abs((b.x - a.x) * (d.y - a.y) - (b.y - a.y) * (d.x - a.x) - 76 * 52) < 1e-6)
        #expect(abs(atan2(b.y - a.y, b.x - a.x) - turn) < 1e-9)

        #expect(picture.perSecond > 0)
        let room = CGRect(origin: .zero, size: size)
        for corner in picture.sheet(at: 0) + picture.sheet(at: table.start) { #expect(room.contains(corner)) }
        for ribbon in table.ribbons { for moment in ribbon.moments { #expect(room.contains(picture.place(moment))) } }
    }

    @Test func thePictureFillsTheWidth() throws {
        for size in [CGSize(width: 375, height: 300), CGSize(width: 402, height: 402), CGSize(width: 834, height: 600)] {
            let x = TableProjection(table: try practice(content.scenes[0]), size: size, turn: -0.55).sheet(at: 0).map(\.x)
            #expect((x.max()! - x.min()!) / size.width > 0.9, "\(size)")
        }
    }

    @Test func aTurnStopsAtTheSide() {
        #expect(TableProjection.limit(9) == 1.4)
        #expect(TableProjection.limit(-9) == -1.4)
        #expect(TableProjection.limit(0.3) == 0.3)
    }

    /// What reader/ts/read.ts says about the same arrows. It was run once for these numbers.
    @Test func theSpotIsOpenAsLongAsTheReaderSays() throws {
        let open = [0.5932423151819926, 3.7682900540328603, 10, 10]
        let sure = [true, false, true, true]
        for (i, record) in content.scenes.enumerated() {
            let table = try practice(record)
            #expect(abs(table.covered - table.start - open[i]) < 1e-9)
            #expect((table.result != .uncertain) == sure[i], "\(record.scene.id)")
            #expect(table.status(at: 0) == .before)
            #expect(table.status(at: table.start) == .open)
            #expect(table.status(at: table.covered) == (open[i] == 10 ? .after : .covered))
            #expect(table.status(at: table.limit) == .after)
        }
        let first = try practice(content.scenes[0]).ribbons.map(\.atSpot)
        #expect(first[0] == nil && first[4] == nil)
        #expect(abs(try #require(first[1]) - 11.403063005237598) < 1e-9)
        #expect(abs(try #require(first[2]) - 8.593242315181993) < 1e-9)
        #expect(abs(try #require(first[3]) - 8.61891400439462) < 1e-9)
    }

    @Test func somebodyWhoOnlyPassedByDoesNotCoverIt() {
        let record = content.scenes[0]
        let (spot, home) = (record.spot.middle, record.scene.start(of: .one))
        #expect(table(record, [.staying(at: spot)]).covered == 8)
        #expect(table(record, [Draft(path: [spot, home])]).covered == 18)
        // Passing at the time of the entry or later does.
        #expect(table(record, [Draft(path: [home, spot, home], leaveAt: 4)]).covered > 8)
        #expect(table(record, [Draft(path: [home, spot, home], leaveAt: 4)]).covered < 18)
    }

    @Test func anAbilityIsSaidAndItSaysWhenItCoversTheSpot() throws {
        let record = content.scenes[0]
        let spot = record.spot.middle
        func said(_ draft: Draft) -> (words: String?, table: TableModel) {
            let table = table(record, [draft])
            return (TableWords.ability(of: table.ribbons[0]), table)
        }
        // Two metres outside the ring: never in the spot, and still within reach of it.
        let near = Point(x: record.spot.map(\.x).max()! + 2, y: spot.y)
        let covers = said(.staying(at: near, using: "Drone"))
        #expect(covers.words == "Uses drone at 0 s. That covers the spot when the first attacker goes in.")
        #expect(covers.table.covered == covers.table.start)
        #expect(TableWords.facts(of: covers.table.ribbons[0]) == "Never reaches the spot.")

        // 27 metres from 9 s, halfway: 11.5 s. The entry is at 8 s.
        let late = said(Draft(path: [near, Point(x: near.x + 27, y: near.y)], leaveAt: 9, stamp: Stamp(ability: "Smoke", at: 0)))
        #expect(late.words == "Uses smoke at 9 s.")
        #expect(late.table.covered == late.table.limit)

        let far = said(Draft(path: [near, Point(x: near.x + 27, y: near.y)], stamp: Stamp(ability: "Flash", at: 0.5)))
        #expect(far.words == "Uses flash at 2.5 s.")
        #expect(far.table.covered == far.table.limit)

        #expect(said(.staying(at: near)).words == nil)
        // At the very second of the entry it still counts.
        #expect(said(Draft(path: [near, Point(x: near.x + 27, y: near.y)], leaveAt: 8, stamp: Stamp(ability: "Drone", at: 0))).words == "Uses drone at 8 s. That covers the spot when the first attacker goes in.")
    }

    @Test func somebodyWhoStaysIsAPost() throws {
        for record in content.scenes {
            let table = try practice(record)
            let post = try #require(table.ribbon(of: .five))
            let dot = record.scene.start(of: .five)
            #expect(post.moments == [Moment(point: dot, second: 0), Moment(point: dot, second: table.end)])
            for second in Self.moments { #expect(post.at(second) == Moment(point: dot, second: second)) }
        }
    }

    @Test func aLateRunMakesTheTableTaller() throws {
        let record = content.scenes[0]
        let table = table(record, [Draft(path: [record.scene.start(of: .one), record.spot.middle], leaveAt: 17)])
        #expect(table.end > table.limit)
        #expect(table.end == table.ribbons[0].end.second)
        #expect(table.ribbons.count == 1)
        #expect(table.ribbon(of: .two) == nil)
    }

    @Test func aRibbonIsCutAtASecondAndNothingIsLost() throws {
        for ribbon in try practice(content.scenes[0]).ribbons {
            for second in [0, 3.25, 6.5, 11.7, 18, 40] {
                let (low, high) = (ribbon.piece(from: 0, to: second), ribbon.piece(from: second, to: .infinity))
                #expect(Set(low + high).isSuperset(of: ribbon.moments))
                #expect(low.allSatisfy { $0.second <= second } && high.allSatisfy { $0.second >= second })
                if let end = low.last, let next = high.first { #expect(end == next) }
            }
        }
    }

    /// The numbers never cover each other or a yellow dot, at any second, in every round.
    @Test(arguments: [CGSize(width: 375, height: 300), CGSize(width: 402, height: 402)])
    func aNumberNeverCoversADot(size: CGSize) throws {
        for record in content.scenes {
            let table = try practice(record)
            let picture = TableProjection(table: table, size: size, turn: -0.55)
            let labels = picture.labels(28)
            for (i, label) in labels.enumerated() {
                #expect(CGRect(origin: .zero, size: size).contains(label))
                for other in labels.dropFirst(i + 1) { #expect(!label.intersects(other)) }
                for ribbon in table.ribbons {
                    for second in stride(from: 0, through: table.end, by: 0.25) {
                        #expect(!label.insetBy(dx: -6, dy: -6).contains(picture.place(ribbon.at(second))), "\(record.scene.id): number \(i + 1) and seat \(ribbon.id.rawValue) at \(second)")
                    }
                }
            }
        }
    }

    @Test func aTapFindsThePathAndTheNumber() throws {
        let table = try practice(content.scenes[0])
        let picture = TableProjection(table: table, size: CGSize(width: 402, height: 402), turn: -0.55)
        let labels = picture.labels(28)
        for (ribbon, label) in zip(table.ribbons, labels) {
            #expect(picture.seat(at: CGPoint(x: label.midX, y: label.midY), labels: labels, second: 9) == ribbon.id)
        }
        let post = picture.place(table.ribbons[4].at(2))
        #expect(picture.seat(at: CGPoint(x: post.x + 2, y: post.y), labels: labels, second: 9) == .five)
        #expect(picture.seat(at: CGPoint(x: 2, y: 400), labels: labels, second: 9) == nil)
    }

    @Test func bothHalvesOfTheRingMakeTheWholeRing() throws {
        for turn in Self.turns {
            for record in content.scenes {
                let picture = TableProjection(table: try practice(record), size: CGSize(width: 402, height: 402), turn: turn)
                let (front, back) = (picture.ring(front: true), picture.ring(front: false))
                #expect(Set(front + back) == Set(record.spot))
                #expect(front.count + back.count == record.spot.count + 2)
                #expect(picture.place(front[front.count / 2]).y > picture.place(back[back.count / 2]).y)
            }
        }
    }

    /// The table needs a finished round. A room gives one out only after the reveal, and never gives out a round that is still being drawn.
    @Test func nothingBeforeTheRevealCanMakeATable() throws {
        var room = Room(content: content)
        func finished() -> Shown? {
            switch room.view {
            case .writing(let writing): writing.before
            case .drawing: nil
            case .revealed(let now, _): now
            case .finished: nil
            }
        }
        #expect(finished() == nil)
        try room.send("Clear the box.")
        for seat in Seat.allCases {
            #expect(finished() == nil)
            try room.lock(.staying(at: room.scene.start(of: seat)), seat: seat, round: room.roundID)
        }
        #expect(finished() == nil)
        try room.reveal()
        let now = try #require(finished())
        #expect(TableModel(content: content, shown: now).ribbons.count == 5)
        try room.next()
        #expect(finished()?.id == now.id)
        try room.send("Seat 2, clear the box.")
        #expect(finished() == nil)
    }

    // MARK: words

    @Test func theWordsAreTheWebsites() throws {
        func page(_ name: String) throws -> String { try String(contentsOf: repo.appending(path: "web/src/table").appending(path: name), encoding: .utf8) }
        let practicePage = try page("Practice.tsx")
        #expect(practicePage.contains("title=\"\(TableWords.title)\""))
        #expect(practicePage.contains(">\(TableWords.open)<"))
        #expect(practicePage.contains(" \(TableWords.all)'"))

        let view = try page("TableView.tsx")
        #expect(view.contains(">\(TableWords.guide)<"))
        for words in [TableWords.left, TableWords.right, TableWords.missing, Sentences.stays] { #expect(view.contains(">\(words)<"), "\(words)") }
        #expect(view.contains(">Time {seconds(at)}<"))
        #expect(TableWords.time(9.7) == "Time 9.7 s")
        let rule = try page("model.ts")
        for (when, said) in [("if (at < start) return ", TableModel.Status.before), ("if (at >= limit) return ", .after), ("return at < covered ? ", .open), (" : ", .covered)] {
            #expect(rule.contains("\(when)'\(said.rawValue)'"), "\(said)")
        }

        // Put the website's own numbers back into our sentence, and it is the website's line.
        func line(_ table: TableModel) -> String {
            TableWords.window(table).replacing(TableWords.seconds(table.start), with: "${about(shown.scene)}${seconds(start)}")
                .replacing(TableWords.seconds(table.covered - table.start), with: "${seconds(open)}")
        }
        let record = content.scenes[0]
        #expect(view.contains("`\(line(try practice(record)))`"))
        #expect(view.contains("`\(line(table(record, [.staying(at: record.spot.middle)])))`"))
        #expect(view.contains("{open === null ? spotResult(shown).line"))
        #expect(try page("../reveal/say.ts").contains("reason ?? '\(TableWords.unsure)'"))
        #expect(TableWords.window(try practice(content.scenes[1])) == "Too close to call.")
    }

    @Test func secondsLookLikeTheWebsites() {
        #expect([3.403, 10, 0, 7.5, 12.076, 0.004].map(TableWords.seconds) == ["3.4 s", "10 s", "0 s", "7.5 s", "12.08 s", "0 s"])
    }

    @Test func eachSeatIsSaidInWords() throws {
        let table = try practice(content.scenes[0])
        func said(_ seat: Seat, _ second: Double) -> String { TableWords.position(of: table.ribbon(of: seat)!, at: second, in: table.world) }
        #expect(said(.two, 5.9) == "Waiting on open ground")
        #expect(said(.two, 9.7) == "Moving near Long gate")
        #expect(said(.two, 13) == "Stopped near The corner")
        #expect(said(.five, 13) == "Stays put near Home wall")
        #expect(TableWords.facts(of: table.ribbons[0]) == "Leaves at 0 s. Ends near Back yard at 7.5 s. Never reaches the spot.")
        #expect(TableWords.facts(of: table.ribbons[1]) == "Leaves at 6 s. Ends near The corner at 12.08 s. At the spot by 11.4 s.")
        #expect(TableWords.facts(of: table.ribbons[4]) == "Never reaches the spot.")
        #expect(TableWords.spoken(table, at: 13, following: .two) == "13 s, Covered. Seat 2. Stopped near The corner")
        #expect(TableWords.spoken(table, at: 0, following: nil).components(separatedBy: "Seat ").count == 6)
        #expect(TableWords.ring(table) == "Stripes mean open. Solid means covered. The check ends at 18 s.")
    }
}

private extension [Point] {
    var middle: Point { Point(x: map(\.x).reduce(0, +) / Double(count), y: map(\.y).reduce(0, +) / Double(count)) }
}
