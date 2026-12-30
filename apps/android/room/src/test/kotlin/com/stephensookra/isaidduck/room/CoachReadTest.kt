package com.stephensookra.isaidduck.room

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlin.test.*

class CoachReadTest {
    @Test fun smokeNeedsACoachCorrection() {
        val room = Room(madeUp).sealed().lock(2, "The corner", stamp = Stamp("Smoke", 1.0)).shown()
        val old = room.revealed.now
        assertFalse(old.reading.canAssign)
        assertTrue(old.details.clears.isEmpty())
        assertEquals("Seat 2 uses a smoke. A smoke does not find the alarm box.", old.reading.reason)
        assertEquals(leaveOpenFault, room.refusal(Role.Coach, ClientMsg.Finish(old.id, old.suggestedLine)))
        val fixed = room.after(Role.Coach, ClientMsg.ReadRound(old.id, CoachReading(listOf(seat(2)))))
        val now = fixed.revealed.now
        assertTrue(now.reading.canAssign)
        assertNull(now.reading.reason)
        assertEquals("Seat 2", now.suggestedLine.who)
        val done = fixed.after(Role.Coach, ClientMsg.Finish(now.id, now.suggestedLine))
        assertContains(assertIs<View.Finished>(done.viewFor(Role.Coach)).shareText, "Our reading was that nobody cleared it.")
    }

    @Serializable private data class Row(
        val count: Int, val drone: Boolean, val ignore: Boolean, val assign: Boolean, val seats: List<Seat>?,
        val title: String, val spot: String, val goal: String, val walkers: String, val ours: String, val line: String,
    )
    @Serializable private data class Sample(val madeUp: Boolean, val words: String, val credit: String, val cases: List<Row>)

    @Test fun sharedReadings() {
        val sample = Json.decodeFromString<Sample>(shared("coach-reads.json"))
        assertTrue(sample.madeUp && sample.cases.size >= 4)
        for (row in sample.cases) {
            val goal = if (row.ignore) Goal.Ignore else Goal.OneClears
            var room = Room(madeUp).after(Role.Coach, ClientMsg.Seal("round-1", sample.words, listOf(goal)))
                .lock(1, "The corner", stamp = if (row.drone) Stamp("Drone", 1.0) else null)
            for (seat in Seat.all.take(row.count).drop(1)) {
                room = room.after(Role.Player(seat), ClientMsg.Lock(room.roundId, stayOn(room.drawing.scene.dot(seat))))
            }
            room = Room.open(madeUp, room.shown().save())
            val old = room.revealed.now
            val read = ClientMsg.ReadRound(old.id, CoachReading(row.seats))
            room.refusal(Role.Player(seat(1)), read)
            room.refusal(Role.Coach, read.copy(choice = CoachReading(listOf(seat(1), seat(1)))))
            if (row.count < 5) room.refusal(Role.Coach, read.copy(choice = CoachReading(listOf(seat(5)))))
            room = Room.open(madeUp, room.after(Role.Coach, read).save())
            val shown = room.revealed.now
            assertEquals(old.arrows, shown.arrows)
            assertEquals(old.goals, shown.goals)
            val facts = shown.details
            assertEquals(row.title, facts.title)
            assertEquals(row.spot, facts.spotWord)
            assertEquals(row.title, facts.spotLine)
            assertEquals(row.title, facts.requestLine(true))
            assertEquals(row.goal, facts.goalLine)
            assertEquals(row.walkers, facts.headline(true))
            assertTrue(row.title in facts.spoken && row.ours in facts.spoken)
            assertEquals(row.assign, shown.reading.canAssign)
            val table = Table(madeUp, shown)
            assertEquals(row.spot, table.status(table.start))
            assertFalse("attacker" in TableWords.window(table))
            val undo = room.after(Role.Coach, read.copy(choice = null))
            val reopened = Room.open(madeUp, undo.save())
            assertEquals(old.details, reopened.revealed.now.details)
            assertEquals(1, reopened.coachReads)
            undo.after(Role.Coach, ClientMsg.Next(old.id)).refusal(Role.Coach, read)
            val line = shown.suggestedLine.cardJob(shown.team, false)
            if (!row.assign) room.refusal(Role.Coach, ClientMsg.Finish(old.id, line))
            val done = room.after(Role.Coach, ClientMsg.Finish(old.id, line.copy(leftOpen = !row.assign)))
            done.refusal(Role.Coach, read)
            val card = assertIs<View.Finished>(Room.open(madeUp, done.save()).viewFor(Role.Coach))
            assertEquals(row.line, card.text)
            assertContains(card.shareText, sample.credit + " " + row.title + "\n" + row.ours)
        }
    }
}
