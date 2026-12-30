package com.stephensookra.isaidduck

import com.stephensookra.isaidduck.core.SeatState
import com.stephensookra.isaidduck.nearby.*
import com.stephensookra.isaidduck.room.Seat
import com.stephensookra.isaidduck.room.live.LiveAnswer
import com.stephensookra.isaidduck.room.live.Status
import com.stephensookra.isaidduck.room.live.countNumber
import com.stephensookra.isaidduck.room.Point
import kotlinx.serialization.json.Json
import org.junit.Assert.*
import org.junit.Test

class RoomRulesTest {
    @Test fun onlyTheVisibleRoomKeepsTheScreenOn() {
        for (status in Status.entries) {
            val playing = status in setOf(Status.Joining, Status.Online, Status.Retrying)
            assertEquals(playing, keepRoomAwake(true, live = status))
            assertFalse(keepRoomAwake(false, live = status))
        }
        assertFalse(keepRoomAwake(true))
        for (phase in DeskPhase.entries) {
            val desk = DeskView(emptyList(), 0, LinkState.READY, phase, null, null, 0, null)
            assertEquals(phase != DeskPhase.CLOSED, keepRoomAwake(true, host = desk))
            assertFalse(keepRoomAwake(false, host = desk))
        }
        fun player(stopped: Boolean = false, fault: String? = null) =
            PlayerView(1, null, LinkState.CONNECTING, fault, stopped, false)
        assertTrue(keepRoomAwake(true, player = player()))
        assertFalse(keepRoomAwake(false, player = player()))
        assertFalse(keepRoomAwake(true, player = player(stopped = true)))
        assertFalse(keepRoomAwake(true, player = player(fault = "Cannot join.")))
    }

    @Test fun onlyOpenedArrowsFromThisRoundCanPlayOrCount() {
        // madeUp: true
        val moves = Seat.all.map { LiveAnswer(it, "made-up", listOf(Point(2.0, 3.0)), 0.0, null, 0, true) }
        val states = listOf(SeatState.ANSWERED, SeatState.OPENED_LATE, SeatState.LOCKED_NOT_OPENED,
            SeatState.DID_NOT_MATCH, SeatState.REFUSED)
        val opened = openedMoves("made-up", Json.encodeToString(moves + moves.first().copy(roundId = "old")), states)
        assertEquals(moves.take(2), opened)
        val bad = Json.encodeToString(moves).replaceFirst("\"x\":2.0", "\"x\":1e300")
        assertEquals(listOf(moves[1]), openedMoves("made-up", bad, states))
        assertEquals(Sketch(), savedSketch("""{"madeUp":true,"path":[{"x":0,"y":0}],"leaveAt":1e300,"stamp":null,"endLevel":0}"""))
        assertFalse(countTogether(2, states, opened))
        val three = List(3) { SeatState.ANSWERED } + List(2) { SeatState.NO_ANSWER }
        assertTrue(countTogether(3, three, moves.take(3)))
        assertFalse(countTogether(4, three, moves.take(3)))
        assertFalse(countTogether(3, three, moves.take(2)))
        assertFalse(countTogether(3, states, opened))
        assertFalse(countTogether(2, three, moves.take(2)))
        assertEquals(listOf(3, 2, 1, 0), listOf(0L, 600L, 1200L, 1800L).map(::countNumber))
    }
}
