package com.stephensookra.isaidduck.room.live

import com.stephensookra.isaidduck.room.*
import com.stephensookra.isaidduck.room.ClientMsg.Lock
import kotlinx.serialization.json.*
import kotlin.test.*

class LiveRoundTest {
    private val now = assertIs<View.Revealed>(assertIs<ServerMsg.Page>(serverMsg(fixture("view-revealed"))).view).now

    private fun reveal(name: String) = assertIs<View.Revealed>(assertIs<ServerMsg.Page>(serverMsg(fixture(name))).view)

    @Test fun droneReachOfflineAndOnline() {
        val record = madeUp.scenes.first()
        val edge = record.spot.minBy { it.x }
        fun check(distance: Double, smokes: Int, expected: GoalResult, tool: String = "Drone") {
            val answers = (1..(smokes + 1)).map { number ->
                val end = edge.copy(x = edge.x - if (number == 1) distance else 1.5)
                val stamp = Stamp(if (number == 1) tool else "Smoke", 1.0)
                LiveAnswer(Seat(number), now.id, listOf(end.copy(x = end.x - 2), end), 0.0, stamp, record.spotLevel)
            }
            val offline = madeUp.shown(now.id, record.scene.id, now.wording, Kind.First, listOf(Goal.OneClears),
                answers.map { Answer(it.seat, it.draft) })
            val arrivals = answers.map {
                LiveShown.Arrival(null, it.seat, it.seat != Seat(1) || distance <= madeUp.constants.abilityReach)
            }
            val live = now.copy(notes = now.notes.copy(spot = record.spot, spotLevel = record.spotLevel),
                entryAt = record.entryAt, answers = answers, goals = listOf(LiveShown.Mark("clear-with-ability")),
                reading = LiveShown.Reading(emptyList(), arrivals,
                    sure = tool == "Drone", goalsMet = listOf(false), usedAbility = answers.map { it.seat }))
            if (expected == GoalResult.Uncertain && tool == "Drone") {
                val corrected = listOf(offline.copy(coachReading = CoachReading(emptyList())).details, live.copy(choice = JsonArray(emptyList())).details(madeUp))
                for (facts in corrected) assertEquals("Our reading was too close to call.", facts.ourLine)
            }
            for (facts in listOf(offline.details, live.details(madeUp))) {
                assertEquals(expected, facts.result)
                if (tool == "Smoke") assertTrue("A smoke does not find" in facts.reason.orEmpty())
                else if (expected == GoalResult.Uncertain) {
                    assertEquals(TableWords.UNSURE, facts.spotWord)
                    assertNotNull(facts.closeCall)
                }
            }
        }
        check(1.5, 1, GoalResult.Met)
        check(1.5, 2, GoalResult.Met)
        check(2.9, 2, GoalResult.Uncertain)
        check(3.1, 2, GoalResult.Uncertain)
        // Nobody has a drone, so the reach settles nothing. Who stands there is close, and the smoke still needs its line.
        check(0.5, 0, GoalResult.Uncertain, tool = "Smoke")
    }

    @Test fun liveCorrectionAndOldRound() {
        val shown = reveal("view-revealed-corrected").now
        val facts = shown.details(madeUp)
        assertEquals(now.reading, shown.reading)
        assertEquals(now.answers, shown.answers)
        assertEquals("Seat 2 cleared it.", facts.title)
        assertEquals(listOf(Seat(2)), facts.clears)
        assertEquals("Seat 2", facts.spotWord)
        assertEquals("Seat 1 went there without clearing it.", facts.headline(false))
        assertContains(facts.spoken, "The coach read it this way. Seat 2 cleared it. Our reading was that Seat 1 cleared it.")
        assertEquals("Seat 5: no answer.", facts.missingLine)
        val table = Table(madeUp, shown)
        assertEquals("Seat 2", table.replayStatus(table.start))
        assertFalse(table.tickAt(table.start))
        assertNull(reveal("view-revealed-nearby").now.details(madeUp).ourLine)
        assertNull(now.details(madeUp).ourLine)
        val coachMessage = fixture("coach-reading", "client")
        assertFails { Json.decodeFromString<ClientMsg>(coachMessage) }
    }

    @Test fun liveCompareAndBadChoices() {
        val raw = Json.parseToJsonElement(fixture("view-revealed-compare")).jsonObject
        val page = raw.getValue("view").jsonObject
        fun choice(value: String, field: String = "before") =
            JsonObject(page.getValue(field).jsonObject + ("coachReading" to Json.parseToJsonElement(value)))
        val fields = page + mapOf("before" to choice("[]"), "now" to choice("[2,3]", "now"), "control" to choice("\"unsure\""))
        fun message(values: Map<String, JsonElement>) = JsonObject(raw + ("view" to JsonObject(values))).toString()
        val comparison = assertIs<View.Revealed>(assertIs<ServerMsg.Page>(serverMsg(message(fields))).view)
        val before = assertNotNull(comparison.before).details(madeUp)
        val control = assertNotNull(comparison.control).details(madeUp)
        val after = comparison.now.details(madeUp)
        assertEquals("No clear", before.spotWord)
        assertEquals(GoalResult.Uncertain, control.result)
        assertEquals("Not sure", control.spotWord)
        assertEquals("2 cleared", after.spotWord)
        val any = comparison.now.copy(goals = listOf(LiveShown.Mark("clear-with-ability", "any")))
        assertEquals(GoalResult.Met, any.details(madeUp).result)
        val one = comparison.now.copy(goals = listOf(LiveShown.Mark("clear-with-ability")))
        assertEquals(GoalResult.Missed, one.details(madeUp).result)
        assertEquals("Before: the coach says nobody cleared it. Same words again: the coach cannot tell. After: the coach says Seats 2 and 3 cleared it.",
            jobChange(before, after, control))
        for (field in listOf("now", "before", "control")) {
            for (bad in listOf("null", "2", "\"maybe\"", "[0]", "[6]", "[5]", "[2,2]", "[\"2\"]", "[true]", "[1.5]", "{}")) {
                var unreadable = false
                assertNull(serverMsg(message(fields + (field to choice(bad)))) { unreadable = true })
                assertTrue(unreadable, "$field accepted $bad")
            }
        }
    }

    @Test fun finishedRoomKeepsTheWholeLineOnce() {
        val end = assertIs<View.Finished>(assertIs<ServerMsg.Page>(serverMsg(fixture("view-finished"))).view)
        val all = "The coach read it this way. Seat 2 cleared it. Our reading was that Seat 1 cleared it. " + end.line
        for (shown in listOf(null, reveal("view-revealed-corrected").now)) {
            val state = SeatState(seat = Seat(3), view = end.copy(line = all, mine = all), finishedRound = shown)
            val page = assertIs<View.Finished>(state.display(madeUp))
            assertEquals(all, page.line)
            assertNull(page.mine)
        }
    }

    @Test fun theRevealKeepsTheRoomsReading() {
        val details = now.details(madeUp)
        assertEquals("Seat 1", details.spotWord)
        assertEquals("4 seats answered. 1 live round. We do not know how many people played or who saw it before.", details.groupLine(false))
        assertEquals("1 person alone. 4 seats answered. 1 round.", details.groupLine(true))
        val website = repo.resolve("web/src/reveal")
        assertContains(website.resolve("Reveal.tsx").readText(), Sentences.PLAYERS_SAID)
        assertContains(website.resolve("Compare.tsx").readText(), Sentences.NO_CLAIM)
        assertContains(website.resolve("Compare.tsx").readText(), Sentences.UNCHANGED)
        assertEquals(Sentences.MATCHES, details.goalLine)
        assertEquals(listOf(Goal.OneClears, Goal.GoAround), details.goals)
        assertEquals("Seat 5: no answer.", details.missingLine)
        val changed = now.copy(seats = listOf(LiveShown.Status(Seat(1), "opened-late"), LiveShown.Status(Seat(5), "refused")))
        assertEquals("Seat 1: late arrow accepted. Seat 5: arrow refused.", changed.details(madeUp).missingLine)
        assertEquals(now.reading.groups, details.plans.map { it.seats })
        val ordered = now.answers.map { it.seat }.sortedByDescending { it.number }
        val grouped = now.copy(reading = now.reading.copy(groups = listOf(ordered)))
        assertEquals(ordered, grouped.details(madeUp).plans.single().seats)
        val unsure = now.copy(reading = now.reading.copy(sure = false)).details(madeUp)
        assertEquals(TableWords.UNSURE, unsure.spotWord)
        assertEquals(assertNotNull(unsure.closeCall) + " So we do not score it.", unsure.goalLine)
        val many = now.copy(reading = now.reading.copy(seats = listOf(Seat(1), Seat(2))))
        assertEquals("2 reach it", many.details(madeUp).spotWord)
        assertEquals("Seats 1 and 2 reach the spot in time.", many.details(madeUp).spotLine)
        val ability = now.copy(goals = listOf(LiveShown.Mark("clear-with-ability")),
            answers = now.answers.map { if (it.seat == Seat(2)) it.copy(stamp = Stamp("Drone", 1.0)) else it },
            reading = now.reading.copy(
            seats = emptyList(), arrivals = listOf(LiveShown.Arrival(null, Seat(2), true)), usedAbility = listOf(Seat(2)),
        ))
        assertEquals("Seat 2 covers the spot with an ability.", ability.details(madeUp).spotLine)
        assertEquals("Seat 2 uses an ability after the first attacker goes in.",
            ability.copy(reading = ability.reading.copy(arrivals = emptyList())).details(madeUp).spotLine)
        val smoked = ability.copy(answers = ability.answers.map {
            if (it.seat == Seat(2)) it.copy(stamp = Stamp("Smoke", 1.0)) else it
        }, habit = null)
        val smoke = smoked.details(madeUp)
        assertEquals(GoalResult.Missed, smoke.result)
        assertTrue(smoke.clears.isEmpty())
        assertEquals("Seat 2 uses a smoke. A smoke does not find the device.", smoke.reason)
        val spent = smoked.copy(goals = listOf(LiveShown.Mark("ignore")),
            answers = smoked.answers + LiveAnswer(Seat(5), now.id, listOf(now.scene.dot(Seat(5))), 0.0, null, 0, hold = true),
            reading = smoked.reading.copy(goalsMet = listOf(false))).details(madeUp)
        assertEquals("No clear", spent.spotWord)
        assertEquals("Seat 2 used an ability here.", spent.spotLine)
        val late = ability.reading.copy(usedAbility = emptyList(), arrivals = listOf(
            LiveShown.Arrival(now.entryAt + 1, Seat(3)), LiveShown.Arrival(now.entryAt + 2, Seat(1)),
        ))
        assertEquals("Seats 1 and 3 reach the spot after the first attacker goes in.", ability.copy(reading = late).details(madeUp).spotLine)
        val mixed = ability.reading.copy(seats = listOf(Seat(1)))
        assertEquals("Seat 2 covers the spot with an ability. Seat 1 reaches the spot in time.", ability.copy(reading = mixed).details(madeUp).spotLine)
        assertEquals("", now.copy(answers = emptyList()).details(madeUp).spotLine)
        assertEquals("Nobody answered.", now.copy(answers = emptyList()).details(madeUp).title)
    }

    @Test fun liveTableDoesNotNeedASoloSceneOrFillEmptySeats() {
        for (answers in listOf(now.answers.reversed(), emptyList())) {
            val live = now.copy(scene = now.scene.copy(id = "made-up-live-only"), answers = answers)
            val table = Table(madeUp, live)
            assertEquals(live.entryAt, table.start)
            assertEquals(live.notes.spot, table.spot)
            assertEquals(answers.map { it.seat }.sortedBy { it.number }, table.ribbons.map { it.arrow.seat })
            for (step in 0..100) {
                val projection = TableProjection(table, 320.0, 240.0, 0.0, step * table.end / 100)
                assertEquals(answers.size, projection.dots.size)
                assertEquals(answers.size, projection.paths.size)
            }
        }
    }

    @Test fun sameAnswersGiveTheSameReveal() {
        val room = Room(madeUp).sealed("Seat 2, clear it.")
        val seat = Seat(2)
        val draft = stayOn(room.drawing.scene.dot(seat))
        val stayed = room.after(Role.Player(seat), Lock(room.roundId, draft))
        val clear = stayed.lock(1, "The corner", stamp = Stamp("Drone", 1.0))
        val late = stayed.lock(1, "The corner", leaveAt = 6.0)
        for (play in listOf(stayed, clear, late)) {
            val solo = play.shown().revealed.now
            val record = madeUp.record(solo.scene.id)
            val live = now.copy(
                seats = emptyList(), scene = solo.scene, wording = solo.wording, notes = now.notes.copy(spot = solo.notes.spot, spotLevel = record.spotLevel),
                entryAt = record.entryAt,
                answers = solo.arrows.reversed().map { (who, d) ->
                    LiveAnswer(who, now.id, d.path, d.leaveAt, d.stamp, d.endLevel, d.hold)
                },
                goals = now.goals.take(1), reasons = emptyList(),
                reading = LiveShown.Reading(
                    solo.reading.owners, solo.arrows.zip(solo.reading.visits) { arrow, visit -> LiveShown.Arrival(visit.arrival, arrow.seat, visit.clears) },
                    solo.result != GoalResult.Uncertain, listOf(solo.result == GoalResult.Met),
                    solo.arrows.zip(solo.reading.visits).filter { it.second.reaches }.map { it.first.seat },
                ),
            )
            val details = live.details(madeUp)
            val table = Table(madeUp, live)
            assertEquals(Table(madeUp, solo).covered, table.covered)
            assertEquals(solo.result, table.result)
            assertEquals(solo.reading.visits.map { it.arrival }, table.ribbons.map { it.arrival })
            assertEquals(solo.details, details)
            assertEquals(solo.spoken, details.spoken)
            assertEquals(play == clear, "The call named Seat 2." in details.spoken)
            if (play == clear) {
                assertEquals("Seat 1 cleared it.", details.title)
                val card = View.Finished("", LastLine("Seat 1", "a drone", "now", "their box is gone"), null)
                val player = SeatState(seat = seat, view = card, finishedRound = live.copy(habit = madeUp.habit(record.habitId)))
                val mine = assertIs<View.Finished>(player.display(madeUp)).mine
                assertEquals("Stay where you start, as you chose. Seat 1 checks the corner.", mine)
            }
            assertFalse("The call named" in live.copy(reading = live.reading.copy(sure = false)).details(madeUp).spoken)
            if (play == stayed) assertEquals("Nobody took this job.", details.spotWord)
            if (play == stayed) assertEquals("Nobody goes to that spot.", details.spotLine)
            if (play == late) assertEquals("Seat 1 reaches the spot after the first attacker goes in.", details.spotLine)
            if (play == late) assertEquals("Attackers go in first", details.spotWord)
        }
    }

    @Test fun datesAreReadableWithoutChangingTheWordsSentBack() {
        val drawing = assertIs<View.Drawing>(assertIs<ServerMsg.Page>(serverMsg(fixture("view-drawing"))).view)
        val early = madeUp.habits.first().early
        val text = "From ${early.from} to ${early.to}. Try 2030-02-30."
        val round = drawing.round.copy(notes = drawing.round.notes.copy(text = text, early = early), wording = text)
        val page = round.page()
        assertEquals("From Jan 10, 2030 to Apr 10, 2030. Try 2030-02-30.", page.notes.text)
        assertEquals(early.dates, page.notes.dates)
        assertEquals(page.notes.text, page.wording)
        assertEquals(text, round.wording)
    }
}
