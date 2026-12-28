package com.stephensookra.isaidduck.room.live

import com.stephensookra.isaidduck.room.*
import com.stephensookra.isaidduck.room.ClientMsg.Lock
import kotlin.test.*

class LiveRoundTest {
    private val now = assertIs<View.Revealed>(assertIs<ServerMsg.Page>(serverMsg(fixture("view-revealed"))).view).now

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
        assertEquals("2 arrows", many.details(madeUp).spotWord)
        assertEquals("Seats 1 and 2 reach the spot in time.", many.details(madeUp).spotLine)
        val ability = now.copy(reading = now.reading.copy(
            seats = emptyList(), arrivals = listOf(LiveShown.Arrival(null, Seat(2), true)), usedAbility = listOf(Seat(2)),
        ))
        assertEquals("Seat 2 covers the spot with an ability.", ability.details(madeUp).spotLine)
        assertEquals("Seat 2 uses an ability after the first attacker goes in.",
            ability.copy(reading = ability.reading.copy(arrivals = emptyList())).details(madeUp).spotLine)
        val late = ability.reading.copy(usedAbility = emptyList(), arrivals = listOf(
            LiveShown.Arrival(now.entryAt + 1, Seat(3)), LiveShown.Arrival(now.entryAt + 2, Seat(1)),
        ))
        assertEquals("Seats 1 and 3 reach the spot after the first attacker goes in.", now.copy(reading = late).details(madeUp).spotLine)
        val mixed = ability.reading.copy(seats = listOf(Seat(1)))
        assertEquals("Seat 2 covers the spot with an ability. Seat 1 reaches the spot in time.", now.copy(reading = mixed).details(madeUp).spotLine)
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
                goals = now.goals.take(1),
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
