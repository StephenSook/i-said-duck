import Foundation
import Testing
@testable import DuckKit

@Suite("The coach decides a close call") struct CloseCallTests {
    private let line = LastLine(who: "Seat 3", withWhat: "a drone", when: "now", skipIf: "it is gone")
    private let seatFault = Refusal(field: "who", why: "One person needs the job.", fix: "Choose one seat.")

    private func stay(_ goal: Goal, count: Int = 1) throws -> Room {
        var room = Room(content: try madeUp())
        try room.send(Sentences.first, goals: [goal])
        for seat in Seat.allCases.prefix(count) {
            try room.lock(.staying(at: room.scene.start(of: seat)), seat: seat, round: room.roundID)
        }
        try room.reveal()
        return room
    }

    // The second made-up table exercise. No ability, but the drawing is too close to score.
    @Test(arguments: [Goal.oneClears, .ignore]) func closeCall(goal: Goal) throws {
        let content = try madeUp()
        var room = try stay(.oneClears)
        try room.next()
        try room.send("Clear it.", goals: [goal])
        #expect(room.scene.id == "pond-2")
        let walks: [(Seat, String, Double)] = [(.one, "Back yard", 0), (.two, "The corner", 6), (.three, "Low road", 2), (.four, "Middle gap", 4)]
        for (seat, place, leave) in walks {
            try room.lock(content.walk(seat, to: place, in: room.scene.id, leaveAt: leave), seat: seat, round: room.roundID)
        }
        try room.lock(.staying(at: room.scene.start(of: .five)), seat: .five, round: room.roundID)
        try room.reveal()
        guard case .revealed(let now, _) = room.view else { Issue.record("Expected reveal"); return }
        #expect(now.reading.goalsMet == [goal == .ignore])
        #expect(now.lastAction == (goal == .ignore ? "Write the last line" : "Finish with these words"))
        #expect(now.result == .uncertain)
        #expect(now.suggestedLine.who.isEmpty)
        #expect(!now.suggestedLine.leftOpen)
        let table = TableModel(content: content, shown: now)
        #expect(TableWords.window(table) == "Too close to call.")
        #expect(TableWords.spoken(table, at: table.start, following: nil).contains("Too close to call"))
        #expect(now.goalLine == "A small wobble could change who reaches the spot in time. So we do not score it.")
        if goal == .oneClears {
            #expect(throws: Refusal.self) { try room.finish(line) }
            try room.readRound(now.id, .seats([.three]))
            let restored = try Room.Snapshot(room).restore(content)
            guard case .revealed(let corrected, let before) = restored.view else { Issue.record("Expected reveal"); return }
            #expect(before != nil && before?.coachReading == nil)
            #expect(corrected.result == .met && corrected.suggestedLine.who == "Seat 3")
            #expect(corrected.reveal.ourLine == "Our reading was too close to call.")
            try room.readRound(now.id, nil)
            guard case .revealed(let undo, _) = room.view else { Issue.record("Missing undo"); return }
            #expect(undo.reveal == now.reveal)
            return
        }
        #expect(throws: seatFault) { try room.finish(LastLine()) }
        var invalid = line
        invalid.who = "After 3 seconds"
        #expect(throws: seatFault) { try room.finish(invalid) }
        var partial = line
        partial.when = " "
        #expect(throws: Refusal.self) { try room.finish(partial) }
        var open = room
        try open.finish(LastLine(leftOpen: true))
        guard case .finished(let unassigned) = open.view else { Issue.record("Expected open card"); return }
        #expect(unassigned.shareText.hasPrefix("The drawing did not settle it. Still open: nobody has this job."))
        try room.finish(line)
        guard case .finished(let chosen) = room.view else { Issue.record("Expected assigned card"); return }
        #expect(chosen.shareText.hasPrefix("The coach chose Seat 3. The drawing did not settle it. Seat 3 checks it with a drone, now. Skip it if it is gone."))
    }

    @Test func onlyTheClearerIsSuggested() throws {
        var room = Room(content: try madeUp())
        try room.send("Clear it.")
        let path = [Point(x: 6, y: 6), Point(x: 21, y: 11), Point(x: 25, y: 15), Point(x: 34.8, y: 19.3)]
        try room.lock(Draft(path: path, stamp: Stamp(ability: "Drone")), seat: .one, round: room.roundID)
        try room.reveal()
        guard case .revealed(let now, _) = room.view else { Issue.record("Expected reveal"); return }
        #expect(now.reading.owners.isEmpty)
        #expect(now.suggestedLine.who == "Seat 1")
        guard case .revealed(let held, _) = try stay(.ignore, count: 5).view else { Issue.record("Expected reveal"); return }
        #expect(held.suggestedLine.who.isEmpty)
        try room.finish(line)
        guard case .finished(let card) = room.view else { Issue.record("Expected card"); return }
        #expect(card.text == "The coach chose Seat 3. " + line.text)
    }

    @Test func matchesWebsite() throws {
        func web(_ name: String) throws -> String {
            try String(contentsOf: repo.appending(path: "web/src/" + name), encoding: .utf8)
        }
        let form = try web("ui/CoachForms.tsx")
        for text in [Sentences.chooseJob, Sentences.chooseSeat, Sentences.whichSeat, TableWords.unsure] {
            #expect(form.contains(text))
        }
        let say = try web("reveal/say.ts")
        for text in [TableWords.unsure, Sentences.matches, Sentences.leftOpen] {
            #expect(say.contains(text))
        }
        for n in [1, 2] {
            let template = "${goals.length === 1 ? 'the answer' : 'any answer'}"
            #expect(say.replacing(template, with: n == 1 ? "the answer" : "any answer").contains(GoalResult.missed.goalLine(count: n)))
        }
        let lines = try web("local/lines.ts") + String(contentsOf: repo.appending(path: "contracts/src/lines.ts"), encoding: .utf8)
        #expect(lines.contains("{ field: 'who', why: '\(seatFault.why)', fix: '\(seatFault.fix)' }"))
        let habits = try madeUp().habits
        for open in [true, false] {
            var job = line
            job.leftOpen = open
            #expect(lines.contains("The coach chose ${card.who}."))
            for habit in habits.prefix(2) {
                let body = Card(line: job, habit: habit, result: .met).text
                let choice = open ? "" : "The coach chose \(job.who). "
                #expect(Card(line: job, habit: habit, result: .uncertain).text == choice + "The drawing did not settle it. " + body)
                if habit.state == .dead {
                    let warning = body.replacing("Still open: nobody has this job. ", with: "")
                    #expect(lines.replacing("${share(later)}", with: habit.later.share).replacing("${dates(later)}", with: habit.later.dates).contains(warning))
                }
            }
        }
    }

    @Test func metAndMissed() throws {
        var met = try stay(.ignore, count: 5)
        for who in ["", "3", "Seat 2 or Seat 3", "Seat 6", "Seat  1", "at 3"] {
            var bad = line
            bad.who = who
            #expect(throws: seatFault) { try met.finish(bad) }
        }
        var ticked = line
        ticked.who = " seat 3 "
        ticked.leftOpen = true
        try met.finish(ticked)
        guard case .finished(let card) = met.view else { Issue.record("Expected card"); return }
        #expect(card.result == .met)
        #expect(card.line.assignedSeat == .three)
        #expect(!card.line.leftOpen)
        #expect(card.line.who == ticked.who)
        var missed = try stay(.oneClears)
        let fault = Refusal(field: "leftOpen", why: "This plan does not match an answer you marked.", fix: #"Change the words, or tick "leave this open on purpose"."#)
        #expect(throws: fault) { try missed.finish(line) }
        try missed.finish(LastLine(leftOpen: true))
        guard case .finished(let open) = missed.view else { Issue.record("Expected open card"); return }
        #expect(open.result == .missed)
        #expect(open.shareText.hasPrefix("Still open: nobody has this job."))
    }
}
