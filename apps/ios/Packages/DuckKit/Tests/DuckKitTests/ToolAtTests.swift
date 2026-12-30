import Foundation
import Testing
@testable import DuckKit

@Suite struct ToolAtTests {
    let content: Content
    init() throws { content = try madeUp() }

    @Test func websitePaths() throws {
        struct Cases: Decodable {
            struct Row: Decodable { let name: String, path: [Point], at: Double }
            let madeUp: Bool, spot: [Point], cases: [Row]
        }
        let file = repo.appending(path: "web/src/draw/toolAt.cases.json")
        let table = try JSONDecoder().decode(Cases.self, from: Data(contentsOf: file))
        #expect(table.madeUp && !table.cases.isEmpty)
        #expect(content.constants.toolAt(table.cases.last!.path, spot: []) == 1)
        for row in table.cases {
            let stamp = Stamp(ability: "Drone", at: content.constants.toolAt(row.path, spot: table.spot))
            #expect(abs(stamp.at - row.at) < 1e-12, "\(row.name)")
        }
    }

    @Test func reopenedChoiceAndOldDrawing() throws {
        let store = MemoryStore()
        let scene = content.scenes[0].scene
        let id = DrawingID(round: "made-up", seat: .one)
        let path = try content.walk(.one, to: "Garden", in: scene.id).path
        SavedPlay(store: store).save(Draft(path: path), for: id)
        let old = try #require(SavedPlay(store: store).editing(id, scene: scene, endsAt: 20, content: content))
        #expect(old.draft.path == path && old.choice.at == nil)
        for at in [0.5, 1, 0.8] {
            let draft = Draft(path: path, stamp: Stamp(ability: "Drone", at: at))
            SavedPlay(store: store).save(draft, for: id)
            let back = SavedPlay(store: store).drawing(id, scene: scene, endsAt: 20, content: content)
            #expect(back?.path == path)
            #expect(back?.useAtWhenMoving == at)
        }
    }

    @Test func onlyThePlayerCanPinTheTool() throws {
        let store = MemoryStore()
        let scene = content.scenes[0].scene
        let id = DrawingID(round: "made-up", seat: .one)
        let dot = scene.start(of: .one)
        let end = Point(x: dot.x + 20, y: dot.y)
        let spot = [dot, dot, dot]
        let draft = Draft(path: [dot, end], stamp: Stamp(ability: "Drone", at: 0))
        for picked: Double? in [nil, 0, 0.65, 1] {
            let choice = ToolChoice(at: picked)
            SavedPlay(store: store).save(draft, for: id, choice: choice)
            let saved = try #require(SavedPlay(store: store).editing(id, scene: scene, endsAt: 20, content: content))
            #expect(saved.choice.position([end, dot], spot: spot, constants: content.constants) == (picked ?? 1))
            #expect(saved.choice.position([dot, end], spot: spot, constants: content.constants) == (picked ?? 0))
        }
        for picked: Double? in [nil, 0.5] {
            let choice = ToolChoice(at: picked)
            #expect(choice.position([dot, end], spot: spot, constants: content.constants, sameLevel: false) == (picked ?? 1))
        }
        let exact = 10.0 / 23
        let auto = Draft(path: [dot, end], stamp: Stamp(ability: "Drone", at: exact))
        SavedPlay(store: store).save(auto, for: id, choice: ToolChoice())
        let back = try #require(SavedPlay(store: store).editing(id, scene: scene, endsAt: 20, content: content))
        #expect(back.draft == auto && back.choice.at == nil)
        #expect(back.choice.position([dot, end], spot: spot, constants: content.constants) == 0)
        #expect(toolPosition(0.65) == "65% of the way")
    }

    @Test func walkToTheSpot() async {
        let record = content.scenes[0]
        let world = content.world
        let notes = Notes(habit: content.habit(record.habitId), spot: record.spot)
        let named = content.places[record.scene.id]!
        let other = named.filter { !record.spot.containsSpotPoint($0.at) }
        func marked(_ places: [Place], spot: [Point]? = nil) async -> Place? {
            await world.markedSpot(in: record.scene, seat: .one, spot: spot ?? record.spot, level: record.spotLevel, places: places)
        }
        let extra = await marked(other)
        #expect(extra?.name == "Where they set up")
        #expect(extra?.level == record.spotLevel)
        #expect(extra?.routeFrom[.one]?.first == record.scene.start(of: .one))
        #expect(extra?.routeFrom[.one]?.last == notes.middle)
        #expect(await marked(named) == nil)
        #expect(await marked([], spot: []) == nil)
        #expect(await marked([], spot: Array(repeating: record.scene.start(of: .one), count: 4)) == nil)
        if var wrongLevel = extra {
            wrongLevel.level = record.spotLevel + 1
            #expect(await marked([wrongLevel]) != nil)
        }
    }

    @Test func blockedSpotBetweenGridPoints() async {
        let scene = content.scenes[0].scene
        let wall = [Point(x: 4.1, y: 4.1), Point(x: 4.4, y: 4.1), Point(x: 4.4, y: 4.4), Point(x: 4.1, y: 4.4)]
        let world = World(madeUp: true, name: "Wall", size: content.world.size, walls: [wall], places: [])
        let place = await world.markedSpot(in: scene, seat: .one, spot: wall, level: 0, places: [])
        #expect(place == nil)
    }

    @Test func timeOfEntry() {
        let record = content.scenes[0]
        for madeUp in [true, false] {
            let scene = PublicScene(id: record.scene.id, madeUp: madeUp, players: record.scene.players)
            let notes = Notes(habit: content.habit(record.habitId), spot: record.spot)
            let round = Round(id: "made-up", scene: scene, notes: notes, wording: "Wait.")
            let path = [scene.start(of: .one), notes.middle]
            let travel = path.distanceToSpot(record.spot, grow: 0)! / content.constants.runSpeed
            let close = Draft(path: path, leaveAt: record.entryAt - travel + 0.05)
            let call = Shown(round: round, kind: .first, answers: [Answer(seat: .one, draft: close)], goals: [.oneClears], content: content)
            let time = (madeUp ? "" : "about ") + TableWords.seconds(record.entryAt)
            #expect(call.explanation?.contains("first attacker goes in at " + time + ".") == true)
            let late = Draft(path: [notes.middle, scene.start(of: .one)], leaveAt: record.entryAt + 0.4)
            let near = Shown(round: round, kind: .first, answers: [Answer(seat: .one, draft: late)], goals: [.oneClears], content: content)
            let line = TableWords.window(TableModel(content: content, shown: near))
            #expect(line.contains(madeUp ? "0.4 s after" : "around when the first attacker goes in at about "))
            for point in [notes.middle, scene.start(of: .one)] {
                let answers = [Answer(seat: .one, draft: .staying(at: point))]
                let shown = Shown(round: round, kind: .first, answers: answers, goals: [.oneClears], content: content)
                let table = TableModel(content: content, shown: shown)
                let time = (madeUp ? "" : "about ") + TableWords.seconds(table.start)
                #expect(TableWords.window(table).contains("first attacker goes in at " + time + "."))
            }
        }
    }
}
