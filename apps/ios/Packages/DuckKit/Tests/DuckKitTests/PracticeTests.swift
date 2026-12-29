import Foundation
import Testing
@testable import DuckKit

@Suite struct PracticeTests {
    @Test func saveNamesMapAndOldSaveStillOpens() throws {
        let first = try madeUp()
        let store = MemoryStore()
        var room = Room(content: first)
        try room.send("Wait.")
        SavedPlay(store: store).saveSolo(room, page: .arrows, line: LastLine())
        let bytes = try #require(store[.solo])
        var saved = try #require(JSONSerialization.jsonObject(with: bytes) as? [String: Any])
        #expect(saved.removeValue(forKey: "map") as? String == first.world.name)
        var snapshot = try #require(saved["room"] as? [String: Any])
        snapshot.removeValue(forKey: "firstScene")
        saved["room"] = snapshot
        store[.solo] = try JSONSerialization.data(withJSONObject: saved)
        let restored = try #require(SavedPlay(store: store).solo(first))
        #expect(restored.room.scene == room.scene)
        #expect(restored.room.drawingID == room.drawingID)
    }

    @MainActor @Test func switchOnlyFromCardAndRestoreSecondSeat() throws {
        let first = try madeUp()
        let store = MemoryStore()
        let saved = SavedPlay(store: store)
        var room = Room(content: first)
        for example in first.examples {
            #expect(room.nextPractice(in: first) == nil)
            saved.saveDraft(room, sentence: "Wait here.")
            try room.send("Wait here.")
            try room.lock(.staying(at: room.scene.start(of: .one)), seat: .one, round: room.roundID)
            saved.saveSolo(room, page: .arrows, line: LastLine())
            let id = try #require(room.drawingID)
            let draft = Draft.staying(at: room.scene.start(of: .two))
            saved.save(draft, for: id)
            let restored = try #require(SavedPlay(store: store).solo(first))
            #expect(restored.room.drawingID == id)
            #expect(restored.room.scene == example.scenes.first?.scene)
            #expect(saved.drawing(id, scene: room.scene, endsAt: room.endsAt, content: example) == draft)
            try room.reveal()
            try room.readRound(room.roundID, .unsure)
            #expect(room.nextPractice(in: first) == nil)
            try room.finish(LastLine(leftOpen: true))
            room = try #require(room.nextPractice(in: first))
            saved.saveSolo(room, page: .arrows, line: LastLine())
            let fresh = try #require(saved.solo(first))
            #expect(fresh.sentence == nil)
            #expect(store[.soloDrawing] == nil)
            #expect(fresh.room.coachReads == 0)
            guard case .writing(let start) = fresh.room.view else { Issue.record("Expected a fresh room"); return }
            #expect(start.before == nil)
            #expect(start.scene != example.scenes.first?.scene)
        }
        #expect(first.examples.count == 3)
        #expect(room.scene == first.scenes.first?.scene)
    }

    @MainActor @Test func secondMapRestoresRewriteAndRejectsMissingMap() throws {
        let first = try madeUp()
        let roof = try #require(first.examples.dropFirst().first)
        let store = MemoryStore()
        let saved = SavedPlay(store: store)
        var room = Room(content: roof)
        try room.send("Wait.")
        try room.lock(.staying(at: room.scene.start(of: .one)), seat: .one, round: room.roundID)
        try room.reveal()
        try room.next()
        room.markGoals([.ignore])
        saved.saveDraft(room, sentence: "Go now.")
        let restored = try #require(saved.solo(first))
        #expect(restored.sentence == "Go now.")
        guard case .writing(let writing) = restored.room.view else { Issue.record("Lost rewrite"); return }
        #expect(writing.before?.round.wording == "Wait.")
        #expect(writing.goals == [.ignore])
        #expect(writing.scene.id == roof.scenes[1].scene.id)
        let single = try Content(folder: madeUpFolder, constants: constantsFile) { url in
            if url.lastPathComponent == "practices.json" { throw CocoaError(.fileNoSuchFile) }
            return try Data(contentsOf: url)
        }
        #expect(saved.solo(single) == nil)
        #expect(saved.notice != nil)
    }

    @Test func allWebOpenings() throws {
        struct File: Decodable {
            struct Pair: Decodable {
                let rounds: [String]
                let how, why: String
                let words, place: String?
            }
            let madeUp: Bool
            let pairs: [Pair]
        }
        let data = try Data(contentsOf: madeUpFolder.appending(path: "openings.json"))
        let file = try JSONDecoder().decode(File.self, from: data)
        let maps = try madeUp().examples
        #expect(file.madeUp && file.pairs.count == 6)
        #expect(maps.flatMap { $0.choices().map(\.scene.id) } == file.pairs.compactMap { $0.rounds.first })
        let goals: [String: Goal] = ["clear-with-ability": .oneClears, "go-around": .goAround, "ignore": .ignore]
        for pair in file.pairs {
            #expect(pair.rounds.count == 2)
            for id in pair.rounds {
                let map = try #require(maps.first { $0.places[id] != nil })
                var room = try #require(Room(content: map, sceneID: id))
                guard case .writing(let form) = room.view else { Issue.record("Missing opening"); return }
                let ability = map.habit(map.record(id).habitId).ability.lowercased()
                let goal = try #require(goals[pair.how])
                #expect(form.goals == [goal])
                #expect(form.firstWords == (pair.words ?? "Somebody clear the \(ability) before we go in."))
                #expect(form.opening.why == pair.why)
                #expect(form.opening.place == pair.place)
                #expect(try Room.Snapshot(room).restore(map).scene.id == id)
                try room.send(form.firstWords)
                try room.lock(.staying(at: room.scene.start(of: .one)), seat: .one, round: room.roundID)
                try room.reveal()
                try room.next()
                let partner = pair.rounds.first { $0 != id }
                #expect(room.scene.id == partner)
                #expect(map.choices(played: [id], after: id).first?.scene.id == partner)
                #expect(map.choices(played: Set(pair.rounds), after: id).count == 1)
                #expect(try Room.Snapshot(room).restore(map).scene.id == partner)
            }
        }
    }

    @Test func phonesMatchWebsite() throws {
        let first = try madeUp()
        let data = try Data(contentsOf: madeUpFolder.appending(path: "practices.json"))
        let index = try JSONDecoder().decode(PracticeIndex.self, from: data)
        #expect(index.madeUp && index.examples.count == 2)
        #expect(first.examples.prefix(index.examples.count).map(PracticeIndex.Entry.init) == index.examples)
    }

    @Test(arguments: [("season/rooftops.json", "roof-2", "pond-2"),
                      ("season/rooftops.json", "Roof hatch", "Long gate"),
                      ("season/rooftops.json", "rooftops", "Pondside"),
                      ("season/habits.json", "2031-03-11", "2030-01-10"),
                      ("practices.json", "\"hits\": 28", "\"hits\": 30"),
                      ("maps.json", "Roof hatch", "Long gate")])
    func mixedFilesKeepOnlyFirst(file: String, old: String, new: String) throws {
        let first = try Content(folder: madeUpFolder, constants: constantsFile) { url in
            let data = try Data(contentsOf: url)
            guard url.path.hasSuffix(file) else { return data }
            let changed = Data(String(decoding: data, as: UTF8.self).replacingOccurrences(of: old, with: new).utf8)
            #expect(changed != data)
            return changed
        }
        #expect(first.examples.map(\.world.name) == ["Pondside"])
    }
}

extension PracticeTests {
    @MainActor @Test func eachOpeningKeepsItsWordsAndGoals() throws {
        let content = try madeUp()
        let store = MemoryStore()
        var saved = SavedPlay(store: store)
        let openings = content.examples.flatMap { map in
            map.choices().compactMap { Room(content: map, sceneID: $0.scene.id) }
        }
        try #require(openings.count > content.examples.count)
        for (i, original) in openings.enumerated() {
            var room = original
            room.markGoals(i == 0 ? [] : [.ignore, .goAround])
            saved.saveDraft(room, sentence: "Wait here \(i).")
        }
        saved.flushDrafts()
        saved = SavedPlay(store: store)
        _ = try #require(saved.solo(content))
        for (i, room) in openings.enumerated() {
            saved.saveSolo(room, page: .arrows, line: LastLine())
            let restored = try #require(saved.solo(content))
            #expect(restored.sentence == "Wait here \(i).")
            guard case .writing(let form) = restored.room.view else { Issue.record("Missing form"); return }
            #expect(form.goals == (i == 0 ? [] : [.ignore, .goAround]))
        }
        saved.clearSolo()
        saved.saveSolo(Room(content: content), page: .arrows, line: LastLine())
        #expect(saved.solo(content)?.sentence == nil)
    }
}
