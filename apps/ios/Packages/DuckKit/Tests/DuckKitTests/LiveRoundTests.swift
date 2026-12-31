import Foundation
import Testing
@testable import DuckKit

@Suite struct LiveRoundTests {
    @Test func droneReachOfflineAndOnline() throws {
        let content = try madeUp()
        let record = try #require(content.scenes.first)
        let edge = try #require(record.spot.min { $0.x < $1.x })
        func json(_ value: some Encodable) throws -> Any {
            try JSONSerialization.jsonObject(with: JSONEncoder().encode(value))
        }
        let notes: [String: Any] = ["text": "Made up", "early": try json(content.habits[0].early),
                                    "spot": try json(record.spot), "spotLevel": record.spotLevel]
        func check(_ distance: Double, smokes: Int, expected: GoalResult, tool: String = "Drone") throws {
            let answers = Seat.allCases.prefix(smokes + 1).map { seat in
                let x = edge.x - (seat == .one ? distance : 1.5)
                var draft = Draft(path: [Point(x: x - 2, y: edge.y), Point(x: x, y: edge.y)],
                                  stamp: Stamp(ability: seat == .one ? tool : "Smoke"))
                draft.endLevel = record.spotLevel
                return Answer(seat: seat, draft: draft)
            }
            let rows = try answers.map { answer in
                var row = try #require(json(answer.draft) as? [String: Any])
                row["seat"] = answer.seat.rawValue
                row["roundId"] = "made-up"
                return row
            }
            let arrivals = answers.map {
                ["seat": $0.seat.rawValue, "cleared": $0.seat != .one || distance <= content.constants.abilityReach] as [String: Any]
            }
            let reading: [String: Any] = ["sure": tool == "Drone", "goalsMet": [false], "arrivals": arrivals, "seats": [],
                                          "groups": [], "uncoveredFor": 0, "usedAbility": answers.map(\.seat.rawValue)]
            var live: [String: Any] = ["id": "made-up", "scene": try json(record.scene), "notes": notes,
                "roundEndsAt": record.roundEndsAt, "entryAt": record.entryAt, "wording": "Clear it.",
                "answers": rows, "reading": reading, "reasons": [], "goals": [["how": "clear-with-ability", "who": "one"]]]
            let shown = try JSONDecoder().decode(LiveShown.self, from: JSONSerialization.data(withJSONObject: live))
            let offline = Shown(round: shown.round, kind: .first, answers: answers, goals: [.oneClears], content: content)
            if expected == .uncertain && tool == "Drone" {
                live["coachReading"] = [Int]()
                let corrected = try JSONDecoder().decode(LiveShown.self, from: JSONSerialization.data(withJSONObject: live))
                #expect(corrected.coachReading == .seats([]) && corrected.reveal(in: content).original == nil)
            }
            for facts in [offline.reveal, shown.reveal(in: content)] {
                #expect(facts.result == expected)
                if tool == "Smoke" {
                    #expect(facts.reason?.contains("A smoke does not find") == true)
                } else if expected == .uncertain {
                    #expect(facts.spotWord == TableWords.unsure)
                    #expect(facts.closeCall != nil)
                }
            }
        }
        try check(1.5, smokes: 1, expected: .met)
        try check(1.5, smokes: 2, expected: .met)
        try check(2.9, smokes: 2, expected: .uncertain)
        try check(3.1, smokes: 2, expected: .uncertain)
        // Nobody has a drone, so the reach settles nothing. Who stands there is close, and the smoke still needs its line.
        try check(0.5, smokes: 0, expected: .uncertain, tool: "Smoke")
    }

    @Test func rebuildEveryStoredWalk() throws {
        let content = try madeUp()
        #expect(Set(content.places.keys) == Set(content.scenes.map(\.scene.id)))
        for record in content.scenes {
            let expected = try #require(content.places[record.scene.id])
            let rebuilt = content.world.walks(in: record.scene)
            #expect(rebuilt.map(\.name) == expected.map(\.name))
            for (place, stored) in zip(rebuilt, expected) {
                #expect(place.at == stored.at)
                for seat in Seat.allCases {
                    let path = try #require(stored.routeFrom[seat])
                    #expect(place.routeFrom[seat] == path, "\(record.scene.id), \(seat), \(place.name)")
                }
            }
        }
    }

    @Test func everyLiveSeatCanWalkToEveryPlace() async throws {
        struct Rooms: Decodable { let madeUp: Bool; let scenes: [SceneRecord] }
        let file = repo.appending(path: "server/rounds/made-up.json")
        let rooms = try JSONDecoder().decode(Rooms.self, from: Data(contentsOf: file))
        let content = try madeUp()
        let world = content.world
        let walks = RoomWalks()
        try #require(rooms.madeUp && rooms.scenes.count == 2 && !world.places.isEmpty)
        for record in rooms.scenes {
            let scene = record.scene
            try #require(scene.madeUp && content.places[scene.id] == nil)
            let start = ContinuousClock.now
            let places = await walks.places(in: scene, world: world)
            print("\(scene.id) walks took \(start.duration(to: .now))")
            #expect(await walks.places(in: scene, world: world) == places)
            #expect(places.map(\.name) == world.places.map(\.name))
            for place in places {
                for seat in Seat.allCases {
                    let walk = try #require(place.routeFrom[seat], "\(scene.id), \(seat), \(place.name)")
                    #expect(walk.first == scene.start(of: seat))
                    #expect(walk.last == place.at)
                    #expect(content.constants.fault(in: Draft(path: walk), roundEndsAt: record.roundEndsAt) == nil)
                    for (a, b) in zip(walk, walk.dropFirst()) {
                        #expect(!world.blocks(from: a, to: b))
                    }
                }
            }
        }
    }

    @Test func readableDatesKeepTheRestOfTheSentence() {
        #expect(readable("From 2030-01-10 to 2030-04-10.") == "From Jan 10, 2030 to Apr 10, 2030.")
        #expect(readable("2030-02-01, 2030-02-01") == "Feb 1, 2030, Feb 1, 2030")
        #expect(readable("x2030-01-10 2030-01-10x 2030-13-10") == "x2030-01-10 2030-01-10x 2030-13-10")
    }

    @Test(arguments: [nil, 0.0, 6.0])
    func sameAnswersGiveTheSameReveal(leave: Double?) throws {
        let content = try madeUp()
        var room = Room(content: content)
        try room.send("Seat 1, clear it.")
        try room.lock(.staying(at: room.scene.start(of: .one)), seat: .one, round: room.roundID)
        if let leave {
            var walk = try content.walk(.two, to: "The corner", in: room.scene.id, leaveAt: leave)
            walk.stamp = Stamp(ability: "Drone")
            try room.lock(walk, seat: .two, round: room.roundID)
            for seat in [Seat.three, .four, .five] {
                try room.lock(.staying(at: room.scene.start(of: seat)), seat: seat, round: room.roundID)
            }
        }
        try room.reveal()
        guard case .revealed(let solo, _) = room.view else { Issue.record("Expected reveal"); return }

        let scene = try JSONSerialization.jsonObject(with: JSONEncoder().encode(room.scene))
        let notes = solo.round.notes
        let early = try JSONSerialization.jsonObject(with: JSONEncoder().encode(notes.early))
        let spot = try JSONSerialization.jsonObject(with: JSONEncoder().encode(notes.spot))
        let answers = try solo.answers.reversed().map { answer in
            let data = try JSONEncoder().encode(answer.draft)
            var row = try #require(JSONSerialization.jsonObject(with: data) as? [String: Any])
            row["seat"] = answer.seat.rawValue
            row["roundId"] = room.roundID
            return row
        }
        func live(_ answers: [[String: Any]], sure: Bool = true, special: Bool = false, avoid: Bool = false) throws -> RevealFacts {
            let arrivals = zip(solo.answers, solo.reading.visits).map { answer, visit in
                ["seat": answer.seat.rawValue, "at": visit.arrival as Any, "cleared": visit.clears] as [String: Any]
            }
            let used = zip(solo.answers, solo.reading.visits).compactMap { $1.reaches ? $0.seat.rawValue : nil }
            let reading: [String: Any] = ["usedAbility": used, "seats": avoid ? [] : solo.reading.owners.map(\.rawValue), "goalsMet": avoid ? [false] : solo.reading.goalsMet,
                                          "sure": sure, "groups": special ? [[1], [2], [5, 4, 3]] : [], "uncoveredFor": content.constants.openWindow,
                                          "arrivals": answers.isEmpty ? [] : arrivals]
            let json: [String: Any] = ["id": room.roundID, "scene": scene, "roundEndsAt": room.endsAt, "entryAt": 7,
                                       "notes": ["habitId": notes.habitId as Any, "early": early, "text": notes.text, "spot": spot],
                                       "seats": special ? [["seat": 1, "state": "opened-late"], ["seat": 5, "state": "refused"]] : [],
                                       "wording": solo.round.wording, "answers": answers, "reading": reading, "reasons": [],
                                       "goals": [["who": "one", "how": avoid ? "ignore" : "clear-with-ability", "grade": "best"]]]
            let data = try JSONSerialization.data(withJSONObject: json)
            let shown = try JSONDecoder().decode(LiveShown.self, from: data)
            let table = TableModel(content: content, live: shown)
            #expect(table.start == 7 && table.covered == table.limit)
            #expect(table.result == shown.reveal(in: content).result)
            #expect(table.ribbons.map(\.id) == shown.answers.map(\.seat).sorted())
            for second in stride(from: 0, through: table.end, by: 0.25) {
                for seat in shown.missing {
                    #expect(table.ribbon(of: seat) == nil)
                    #expect(!TableWords.spoken(table, at: second, following: nil).contains("Seat \(seat.rawValue)."))
                }
            }
            return shown.reveal(in: content)
        }
        let shown = try live(answers)
        #expect(shown == solo.reveal)
        if leave == 0 {
            var smoke = answers
            let index = try #require(smoke.firstIndex { $0["seat"] as? Int == 2 })
            smoke[index]["stamp"] = ["ability": "Smoke", "at": 1]
            let facts = try live(smoke)
            #expect(facts.result == .missed && facts.clears.isEmpty)
            #expect(facts.reason == "Seat 2 uses a smoke. A smoke does not find the device.")
            let spent = try live(smoke, avoid: true)
            #expect(spent.spotWord == "No clear")
            #expect(spent.spotLine == "Seat 2 used an ability here.")
        }
        #expect(shown.spoken.contains("The call named Seat 1.") == (leave == 0))
        #expect(try !live(answers, sure: false).spoken.contains("The call named"))
        #expect(shown.requestLine(alone: false).hasPrefix("The coach asked for one."))
        let changed = try live(answers, special: true)
        if leave == nil {
            #expect(changed.missingLine?.contains("Seat 1: late arrow accepted.") == true)
            #expect(changed.missingLine?.contains("Seat 5: arrow refused.") == true)
        } else {
            #expect(changed.title == (leave == 0 ? "Seat 2 cleared it." : "5 arrows, 3 plans."))
            #expect(changed.countLine == (leave == 0 ? "5 arrows, 3 plans." : nil))
            #expect(changed.plans.last?.seats == [.five, .four, .three])
        }
        #expect(shown.spotWord == (leave == nil ? "Nobody took this job." : leave == 0 ? "Seat 2" : "Attackers go in first"))
        #expect(shown.spoken.contains(shown.spotWord))
        #expect(shown.spotLine == (leave == nil ? "Nobody goes to that spot." : leave == 0 ? "Only seat 2 gets there in time." : "Seat 2 reaches the spot after the first attacker goes in."))
        #expect(try live(answers, sure: false).spotWord == TableWords.unsure)
        #expect(try live(answers, sure: false).spotLine == TableWords.unsure)
        // The website says the same words for the same answers.
        let website = try String(contentsOf: repo.appending(path: "web/src/reveal/say.ts"), encoding: .utf8)
        for words in ["Nobody goes to that spot.", "gets there in time.", "Attackers go in first", "the spot after the first attacker goes in.", "reach the spot in time.", "Nobody took this job."] { #expect(website.contains(words)) }
        if leave != nil {
            func result(owners: [Seat] = [], arrivals: [Seat] = [], clears: [Seat] = [], used: [Seat] = []) -> RevealFacts {
                RevealFacts(round: shown.round, arrows: shown.arrows, missing: [], result: .met, goals: shown.goals,
                            owners: owners, arrivals: arrivals, clears: clears, used: used)
            }
            #expect(result(owners: [.one, .three]).spotLine == "Seats 1 and 3 reach the spot in time.")
            #expect(result(arrivals: [.one, .three]).spotLine == "Seats 1 and 3 reach the spot after the first attacker goes in.")
            #expect(result(clears: [.two], used: [.two]).spotLine == "Seat 2 covers the spot with an ability.")
            #expect(result(owners: [.one], clears: [.two]).spotLine == "Seat 2 covers the spot with an ability. Seat 1 reaches the spot in time.")
            #expect(result(used: [.two]).spotLine == "Seat 2 uses an ability after the first attacker goes in.")
            #expect(shown.title == (leave == 0 ? "Seat 2 cleared it." : "5 arrows, 2 plans."))
            #expect(shown.countLine == (leave == 0 ? "5 arrows, 2 plans." : nil))
            #expect(shown.missingLine == nil)
            return
        }
        let empty = try live([])
        #expect(empty.title == "Nobody answered.")
        #expect(empty.spotWord == empty.title)
        #expect(empty.missing == Seat.allCases)
        #expect(empty.arrows.isEmpty)
        #expect(empty.spotLine.isEmpty)
        #expect(shown.groupLine(alone: false) == "1 seat answered. 1 live round. We do not know how many people played or who saw it before.")
        #expect(shown.groupLine(alone: true) == "1 person alone. 1 seat answered. 1 round.")
    }
}
