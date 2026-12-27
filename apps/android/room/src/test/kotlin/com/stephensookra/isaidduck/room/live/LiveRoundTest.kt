package com.stephensookra.isaidduck.room.live

import com.stephensookra.isaidduck.room.*
import com.stephensookra.isaidduck.room.ClientMsg.Lock
import kotlin.test.*

class LiveRoundTest {
    private val now = assertIs<View.Revealed>(assertIs<ServerMsg.Page>(serverMsg(fixture("view-revealed"))).view).now

    @Test fun theRevealKeepsTheRoomsReading() {
        val details = now.details(madeUp)
        assertEquals("Seat 1", details.spotWord)
        assertEquals(Sentences.MATCHES, details.goalLine)
        assertEquals(listOf(Goal.OneClears, Goal.GoAround), details.goals)
        assertEquals("No answer from seat 5.", details.missingLine)
        val unsure = now.copy(reading = now.reading.copy(sure = false)).details(madeUp)
        assertEquals(TableWords.UNSURE, unsure.spotWord)
        assertEquals(Sentences.WOBBLE, unsure.goalLine)
        val many = now.copy(reading = now.reading.copy(seats = listOf(Seat(1), Seat(2))))
        assertEquals("2 arrows", many.details(madeUp).spotWord)
        assertEquals("Nobody answered", now.copy(answers = emptyList()).details(madeUp).title)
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
        val room = Room(madeUp).sealed()
        val seat = Seat(2)
        val draft = stayOn(room.drawing.scene.dot(seat))
        val stayed = room.after(Role.Player(seat), Lock(room.roundId, draft))
        val clear = stayed.lock(1, "The corner", stamp = Stamp("Drone", 1.0))
        val late = stayed.lock(1, "The corner", leaveAt = 6.0)
        for (play in listOf(stayed, clear, late)) {
            val solo = play.shown().revealed.now
            val record = madeUp.record(solo.scene.id)
            val live = now.copy(
                scene = solo.scene, wording = solo.wording, notes = now.notes.copy(spot = solo.notes.spot, spotLevel = record.spotLevel),
                entryAt = record.entryAt,
                answers = solo.arrows.reversed().map { (who, d) ->
                    LiveAnswer(who, now.id, d.path, d.leaveAt, d.stamp, d.endLevel, d.hold)
                },
                goals = now.goals.take(1),
                reading = LiveShown.Reading(
                    solo.reading.owners, solo.reading.visits.map { LiveShown.Arrival(it.arrival) },
                    solo.result != GoalResult.Uncertain, listOf(solo.result == GoalResult.Met),
                ),
            )
            val details = live.details(madeUp)
            val table = Table(madeUp, live)
            assertEquals(Table(madeUp, solo).covered, table.covered)
            assertEquals(solo.result, table.result)
            assertEquals(solo.reading.visits.map { it.arrival }, table.ribbons.map { it.arrival })
            assertEquals(solo.details, details)
            assertEquals(solo.spoken, details.spoken)
            if (play == stayed) assertEquals("Nobody took this job.", details.spotWord)
            if (play == stayed) assertEquals("Nobody goes to that spot.", details.spotLine)
            if (play == late) assertEquals("Right place, but the entry gets there first.", details.spotLine)
            if (play == late) assertEquals("Entry comes first", details.spotWord)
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
