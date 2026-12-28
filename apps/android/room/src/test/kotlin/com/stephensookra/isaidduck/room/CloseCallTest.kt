package com.stephensookra.isaidduck.room

import kotlin.test.*

class CloseCallTest {
    private val coach = Role.Coach
    private val line = LastLine("Seat 3", "a drone", "now", "it is gone")
    private val seatFault = Step.Refused("who", "One person needs the job.", "Choose one seat.")

    private fun stay(goal: Goal, count: Int = 1): Room {
        val room = Room(madeUp).after(coach, ClientMsg.Seal("round-1", "Go", listOf(goal)))
        return Seat.all.take(count).fold(room) { current, seat ->
            current.after(Role.Player(seat), ClientMsg.Lock(current.roundId, stayOn(current.drawing.scene.dot(seat))))
        }.shown()
    }

    private fun Room.finish(line: LastLine): View.Finished {
        val done = after(coach, ClientMsg.Finish(roundId, line))
        val card = assertIs<View.Finished>(done.viewFor(coach))
        assertEquals(card, Room.open(madeUp, done.save()).viewFor(coach))
        return card
    }

    @Test fun closeCall() {
        for (goal in listOf(Goal.OneClears, Goal.Ignore)) checkCloseCall(goal)
    }

    private fun checkCloseCall(goal: Goal) {
        val first = stay(Goal.OneClears)
        val second = first.after(coach, ClientMsg.Next(first.roundId))
        val four = second.after(coach, ClientMsg.Seal(second.roundId, "Clear it.", listOf(goal)))
            .lock(1, "Back yard").lock(2, "The corner", 6.0).lock(3, "Low road", 2.0).lock(4, "Middle gap", 4.0)
        val room = four.after(Role.Player(seat(5)), ClientMsg.Lock(four.roundId, stayOn(four.drawing.scene.dot(seat(5))))).shown()
        val now = room.revealed.now
        assertEquals("pond-2", now.scene.id)
        assertSame(now, room.revealed.now)
        assertEquals(GoalResult.Uncertain, now.result)
        assertEquals(if (goal == Goal.Ignore) "Write the last line" else "Finish with these words", now.lastAction)
        assertEquals("A small wobble could change who reaches the spot in time. So we do not score it.", now.goalLine)
        assertEquals("", now.suggestedLine.who)
        assertFalse(now.suggestedLine.leftOpen)
        assertTrue(TableWords.window(Table(madeUp, now)).startsWith("Too close to call. "))
        if (goal == Goal.OneClears) {
            assertEquals("leftOpen", room.refusal(coach, ClientMsg.Finish(room.roundId, line)).field)
            val read = ClientMsg.ReadRound(now.id, CoachReading(listOf(seat(3))))
            val restored = Room.open(madeUp, room.after(coach, read).save())
            assertNull(assertNotNull(restored.revealed.before).coachReading)
            val corrected = restored.revealed.now
            assertEquals(GoalResult.Met, corrected.result)
            assertEquals("Seat 3", corrected.suggestedLine.who)
            assertEquals("Our reading was too close to call.", corrected.details.ourLine)
            assertEquals(now.details, restored.after(coach, read.copy(choice = null)).revealed.now.details)
            return
        }
        assertEquals(seatFault, room.refusal(coach, ClientMsg.Finish(room.roundId, LastLine())))
        assertEquals(seatFault, room.refusal(coach, ClientMsg.Finish(room.roundId, line.copy(who = "After 3 seconds"))))
        assertEquals("skipIf", room.refusal(coach, ClientMsg.Finish(room.roundId, line.copy(skipIf = " "))).field)
        val open = room.finish(LastLine(leftOpen = true))
        assertTrue(open.shareText.startsWith("The drawing did not settle it. Still open: nobody has this job."))
        val chosen = room.finish(line)
        assertTrue(chosen.shareText.startsWith("The coach chose Seat 3. The drawing did not settle it. Seat 3 checks it with a drone, now. Skip it if it is gone."))
    }

    @Test fun bothRoundsInTheScreenWalkAreCloseCalls() {
        var room = Room(madeUp)
        for (index in 0..1) {
            if (index > 0) room = room.after(coach, ClientMsg.Next(room.roundId))
            room = room.sealed().lock(1, "The corner", 2.0, Stamp("Drone", 1.0)).lock(2, "Long gate", 2.0)
                .lock(3, "Garden", 2.0).lock(4, "Middle gap", 2.0).lock(5, "Low road", 2.0).shown()
            assertEquals(GoalResult.Uncertain, room.revealed.now.result)
        }
    }

    @Test fun onlyTheClearerIsSuggested() {
        val path = listOf(Point(6.0, 6.0), Point(21.0, 11.0), Point(25.0, 15.0), Point(34.8, 19.3))
        val draft = Draft(path, stamp = Stamp("Drone", 1.0))
        val room = Room(madeUp).sealed().after(Role.Player(seat(1)), ClientMsg.Lock("round-1", draft)).shown()
        val now = room.revealed.now
        assertEquals("The coach chose Seat 3. " + line.text, room.finish(line).text)
        assertTrue(now.reading.owners.isEmpty())
        assertEquals("Seat 1", now.suggestedLine.who)
        assertEquals("", stay(Goal.Ignore, 5).revealed.now.suggestedLine.who)
    }

    @Test fun oldCardKeepsAnswers() {
        val room = stay(Goal.Ignore, 5)
        val saved = room.after(coach, ClientMsg.Finish(room.roundId, line)).save()
        val back = Room.open(madeUp, saved.replace(line.skipIf, "we are late"))
        assertEquals(room.revealed.now.arrows, back.revealed.now.arrows)
        assertEquals(line.copy(skipIf = "we are late"), back.redo)
        val stayed = Room.open(madeUp, saved.replace(Goal.Ignore.name, Goal.GoAround.name))
        assertEquals(room.revealed.now.arrows, stayed.revealed.now.arrows)
        assertEquals(line, stayed.redo)
        assertEquals("leftOpen", stayed.refusal(coach, ClientMsg.Finish(room.roundId, line)).field)
        assertEquals("skipIf", back.refusal(coach, ClientMsg.Finish(room.roundId, line.copy(skipIf = "we are late"))).field)
    }

    @Test fun matchesWebsite() {
        fun web(name: String) = repo.resolve("web/src/$name").readText()
        val form = web("ui/CoachForms.tsx")
        for (text in listOf(Sentences.CHOOSE_JOB, Sentences.WHICH_SEAT, Sentences.CHOOSE_SEAT,
            Sentences.LEAVE_OPEN, Sentences.FINISH, Sentences.WRITE, TableWords.UNSURE)) assertContains(form, text)
        assertContains(web("ui/words.ts"), Sentences.CARD_GUIDE)
        val say = web("reveal/say.ts")
        for (text in listOf(TableWords.UNSURE, Sentences.MATCHES, Sentences.LEFT_OPEN)) assertContains(say, text)
        for (n in 1..2) {
            val template = "\${goals.length === 1 ? 'the answer' : 'any answer'}"
            assertContains(say.replace(template, if (n == 1) "the answer" else "any answer"), GoalResult.Missed.goalLine(n))
        }
        val lines = web("local/lines.ts") + repo.resolve("contracts/src/lines.ts").readText()
        assertContains(lines, "{ field: 'who', why: '${seatFault.why}', fix: '${seatFault.fix}' }")
        for (open in listOf(true, false)) {
            assertContains(lines, "The coach chose \${card.who}.")
            for (habit in madeUp.habits.take(2)) {
                val card = View.Finished(line.copy(leftOpen = open), habit, GoalResult.Uncertain)
                val body = card.copy(result = GoalResult.Met).text
                val choice = if (open) "" else "The coach chose ${line.who}. "
                assertEquals("${choice}The drawing did not settle it. $body", card.text)
                if (habit.state == Habit.State.Dead) {
                    val warning = body.removePrefix("Still open: nobody has this job. ")
                    assertContains(lines.replace("\${share(later)}", habit.later.share).replace("\${dates(later)}", habit.later.dates), warning)
                }
            }
        }
    }

    @Test fun metAndMissed() {
        val met = stay(Goal.Ignore, 5)
        assertEquals(GoalResult.Met, met.revealed.now.result)
        for (who in listOf("", "3", "Seat 2 or Seat 3", "Seat 6", "Seat  1", "at 3")) {
            assertEquals(seatFault, met.refusal(coach, ClientMsg.Finish(met.roundId, line.copy(who = who))))
        }
        val ticked = line.copy(who = " seat 3 ", leftOpen = true)
        val accepted = met.finish(ticked).line
        assertEquals(ticked.copy(leftOpen = false), accepted)
        assertEquals(seat(3), accepted.assignedSeat)
        val missed = stay(Goal.OneClears)
        assertEquals(GoalResult.Missed, missed.revealed.now.result)
        val fault = Step.Refused("leftOpen", "This plan does not match an answer you marked.", "Change the words, or tick \"leave this open on purpose\".")
        assertContains(repo.resolve("web/src/local/room.ts").readText(), "refuse('leftOpen', '${fault.why}', '${fault.fix}')")
        assertEquals(fault, missed.refusal(coach, ClientMsg.Finish(missed.roundId, line)))
        assertTrue(missed.finish(LastLine(leftOpen = true)).line.leftOpen)
    }
}
