package com.stephensookra.isaidduck.room

import com.stephensookra.isaidduck.room.live.*
import com.stephensookra.isaidduck.room.live.View.Revealed
import kotlin.test.*

class AndroidLiveTest {
    @Test fun piledNumbersLeaveTheirTrueStartsClear() {
        for (width in listOf(320, 390, 768, 1366)) {
            val size = maxOf(14.0, width / 76.0 * 1.7)
            val x = width * 0.5
            val seats = Seat.all.associateWith { Box(x, 100.0, x, 100.0).grow(size * 0.875) }
            val placed = seatLabels(seats, size, Box(0.0, 0.0, width.toDouble(), 220.0))
            assertEquals(5, placed.size)
            for ((seat, label) in placed) {
                // The label is a circle, so its box may reach over the start while the drawn label does not.
                assertTrue(metres(label.middle, seats.getValue(seat).middle) >= size * 1.08)
                for ((other, box) in placed) if (other != seat) assertTrue(metres(label.middle, box.middle) >= size * 1.18)
            }
            assertTrue(seatLabels(seats.filterKeys { it.number == 1 }, size, Box(0.0, 0.0, width.toDouble(), 220.0)).isEmpty())
        }
    }

    @Test fun onlyExactAppLinks() {
        val site = "https://duck.example"
        val path = "/play#${"a".repeat(22)}.${"b".repeat(22)}"
        val valid = site + path
        assertNotNull(appInvite(valid, site))
        assertNull(appInvite(valid, ""))
        for (bad in listOf("$site.bad$path", "$site:443$path", "http://localhost$path", "$valid ", "$valid/",
            valid.replace("play", "screen"), valid.replace("#", "?"), valid.replace(".", "%2e"), valid.dropLast(1))) {
            assertNull(appInvite(bad, site))
        }
    }

    @Test fun clockKeepsTheRealLeaveTimeAndNeverFillsAnEmptySeat() {
        val shown = assertIs<Revealed>(assertIs<ServerMsg.Page>(serverMsg(fixture("view-revealed"))).view).now
        val answer = shown.answers.first().copy(leaveAt = 2.0, hold = false, path = listOf(Point(0.0, 0.0), Point(10.8, 0.0)))
        val table = Table(madeUp, shown.copy(answers = listOf(answer)))
        assertEquals("Open", table.replayStatus(table.start))
        assertFalse(table.tickAt(table.start))
        val arrow = table.ribbons.single().arrow
        assertEquals(0.0, arrow.progress(2.0))
        assertEquals(0.5, arrow.progress(3.0), 1e-8)
        assertEquals(1.0, arrow.progress(table.end))
        val empty = Table(madeUp, shown.copy(answers = emptyList()))
        val stay = answer.copy(path = listOf(shown.notes.spot.middle), leaveAt = 0.0, hold = true, endLevel = shown.notes.spotLevel)
        val covered = Table(madeUp, shown.copy(answers = listOf(stay)))
        assertEquals(1.0, covered.ribbons.single().arrow.progress(0.0))
        assertFalse(covered.tickAt(0.0))
        assertTrue(covered.tickAt(covered.start))
        assertFalse(covered.tickAt(covered.limit))
        val unsure = Table(madeUp, shown.copy(answers = listOf(stay), reading = shown.reading.copy(sure = false)))
        assertEquals(TableWords.UNSURE, unsure.replayStatus(unsure.start))
        assertFalse(unsure.tickAt(unsure.start))
        for (step in 0..100) {
            val second = empty.end * step / 100
            assertTrue(empty.ribbons.isEmpty())
            assertFalse(empty.tickAt(second))
            assertEquals(covered.status(second) == "Covered", covered.tickAt(second))
        }
    }
}
