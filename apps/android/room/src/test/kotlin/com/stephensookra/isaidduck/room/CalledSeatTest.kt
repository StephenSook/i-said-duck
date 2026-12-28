package com.stephensookra.isaidduck.room

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlin.test.*

class CalledSeatTest {
    @Serializable private data class Row(val wording: String, val seat: Seat?)
    @Serializable private data class Calls(val madeUp: Boolean, val cases: List<Row>)

    @Test fun callsMatchTheWebsite() {
        val calls = Json.decodeFromString<Calls>(shared("called-seat.json"))
        assertTrue(calls.madeUp && calls.cases.isNotEmpty())
        for (row in calls.cases) assertEquals(row.seat, calledSeat(row.wording), row.wording)
    }

    @Test fun clearedFromTheStart() {
        val room = listOf(Seat(1), Seat(3)).fold(Room(madeUp).sealed("Seat 2, clear it.")) { room, seat ->
            room.after(Role.Player(seat), ClientMsg.Lock(room.roundId, stayOn(room.drawing.scene.dot(seat))))
        }
        val held = room.shown().revealed.now.details
        assertEquals("2 stayed put.", held.title)
        fun result(clears: List<Seat>, met: Boolean = true) = held.copy(
            result = if (met) GoalResult.Met else GoalResult.Missed, clears = clears, used = clears,
            goalsMet = listOf(met), clearOne = listOf(clears.size == 1),
        )
        val facts = result(listOf(Seat(3)))
        assertEquals("Seat 3 cleared it.", facts.title)
        assertTrue(facts.countLine?.startsWith("2 arrows, ") == true)
        assertEquals("The call named Seat 2.", facts.headline(true))
        assertEquals("You asked for one. One cleared it. The call named Seat 2.", facts.requestLine(true))
        assertEquals("The coach asked for one. One cleared it. The call named Seat 2.", facts.requestLine(false))
        assertEquals("This matches an answer the coach marked. The call named Seat 2.", facts.goalLine)
        assertContains(facts.spoken, "Seats 2, 4 and 5: no answer.")
        assertEquals("Seats 1 and 3 cleared it.", result(listOf(Seat(3), Seat(1))).title)
        assertEquals("2 stayed put.", result(listOf(Seat(1), Seat(3)), met = false).title)
    }
}
