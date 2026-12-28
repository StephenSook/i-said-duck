import Foundation
import Testing
@testable import DuckKit

@Suite struct CardGoalsTests {
    private struct Examples: Decodable {
        struct Live: Decodable {
            let card: LastLine
            let raw, line: String
            let mine: [String]
        }
        struct Solo: Decodable {
            let goals: [String]
            let count: Int
            let first: String
            let team: String?
        }
        let madeUp: Bool
        let shown: LiveShown
        let live: [Live]
        let solo: [Solo]
    }

    private let examples: Examples
    private let content: Content
    init() throws {
        content = try madeUp()
        let data = try Data(contentsOf: madeUpFolder.appending(path: "card-goals.json"))
        examples = try JSONDecoder().decode(Examples.self, from: data)
        try #require(examples.madeUp && examples.live.count == 3 && !examples.solo.isEmpty)
    }

    @Test func liveCards() throws {
        let habit = try #require(examples.shown.habit)
        for row in examples.live {
            let c = row.card
            let card = ServerMsg.LastCard(who: c.who, withWhat: c.withWhat, when: c.when, skipIf: c.skipIf,
                                          leftOpen: false, early: habit.early, later: habit.later, others: habit.others)
            for seat in Seat.allCases {
                for reload in [false, true] {
                    var player = LiveSeat(code: "made-up")
                    _ = player.step(.start, at: 0)
                    _ = player.step(.message(.welcome(seat, "made-up")), at: 0)
                    if !reload { _ = player.step(.message(.view(.revealed(examples.shown, nil, nil))), at: 1) }
                    _ = player.step(.message(.view(.finished(row.raw, card, row.raw))), at: 2)
                    guard case .finished(let line, _, let mine) = player.display(in: content) else {
                        Issue.record("Missing card"); return
                    }
                    #expect(line == (reload ? row.raw : row.line))
                    #expect(c.text == row.line)
                    #expect(mine == (reload ? nil : row.mine[seat.rawValue - 1]))
                }
            }
        }
    }

    @Test func timeAndChangeCue() throws {
        var room = Room(content: content)
        try room.send("They move it.", goals: [.ignore])
        for seat in Seat.allCases {
            try room.lock(.staying(at: room.scene.start(of: seat)), seat: seat, round: room.roundID)
        }
        try room.reveal()
        var line = examples.live[0].card
        for cue in [" ", "nothing", "THEY move it!", "their trap"] {
            line.when = "their trap"
            line.skipIf = cue
            let fault = Refusal(field: "skipIf", why: #"For "Change this if", name one thing you can see about the other team."#,
                                fix: #"Try "their alarm box is gone"."#)
            #expect(throws: fault) { try room.finish(line) }
        }
        line.when = " "
        #expect(throws: Refusal(field: "when", why: "When does this plan apply?", fix: "Give a time.")) { try room.finish(line) }
        var long = examples.live[2].card
        long.withWhat = String(repeating: "x", count: 141)
        long.skipIf = "their box is gone"
        var copy = room
        #expect(throws: Refusal.self) { try copy.finish(long) }
        line.when = " now "
        line.skipIf = " they leave "
        #expect(line.text == "Nobody uses an ability here now unless they leave.")
        try room.finish(line)
    }

    @Test func soloAndSavedCards() throws {
        let goals: [String: Goal] = ["ignore": .ignore, "go-around": .goAround, "clear-with-ability": .oneClears]
        for row in examples.solo {
            var room = Room(content: content)
            let marked = try row.goals.map { try #require(goals[$0]) }
            try room.send(Sentences.first, goals: marked)
            for seat in Seat.allCases.prefix(row.count) {
                var draft = Draft.staying(at: room.scene.start(of: seat))
                if seat == .one && row.first != "stay" {
                    draft = try content.walk(seat, to: row.first == "clear" ? "The corner" : "Back yard", in: room.scene.id)
                    if row.first == "clear" { draft.stamp = Stamp(ability: "Drone") }
                }
                try room.lock(draft, seat: seat, round: room.roundID)
            }
            try room.reveal()
            guard case .revealed(let shown, _) = room.view else { Issue.record("Missing reveal"); return }
            #expect(shown.team?.rawValue == row.team)
            if row.team != nil {
                #expect(shown.suggestedLine.when == "when we go in")
                #expect(shown.suggestedLine.skipIf == "they move it")
            }
            for plan in examples.live {
                var copy = room
                if row.team == nil || (plan.card.who == "Everyone" && row.team != plan.card.withWhat) {
                    #expect(throws: Refusal.self) { try copy.finish(plan.card) }
                    continue
                }
                var form = shown.suggestedLine
                form.who = "seat 2"
                #expect(form.cardJob(shown.team, pick: plan.card.who != "Everyone") == plan.card)
                try copy.finish(plan.card)
                let data = try JSONEncoder().encode(Room.Snapshot(copy))
                let saved = try JSONDecoder().decode(Room.Snapshot.self, from: data).restore(content)
                guard case .finished(let card) = saved.view else { Issue.record("Missing card"); return }
                #expect(card.text == plan.line)
                #expect(card.shareText.hasPrefix(plan.line))
            }
            if row.team != nil {
                let old = LastLine(who: "Seat 2", withWhat: "a drone", when: "now", skipIf: "they move it")
                try room.finish(old)
                let encoded = try JSONEncoder().encode(Room.Snapshot(room))
                #expect(!String(decoding: encoded, as: UTF8.self).contains("pickOne"))
                let saved = try JSONDecoder().decode(Room.Snapshot.self, from: encoded)
                guard case .finished(let card) = try saved.restore(content).view else {
                    Issue.record("Missing old card"); return
                }
                #expect(card.text == "The coach chose Seat 2. Seat 2 checks it with a drone, now. Skip it if they move it.")
            }
        }
    }
}
