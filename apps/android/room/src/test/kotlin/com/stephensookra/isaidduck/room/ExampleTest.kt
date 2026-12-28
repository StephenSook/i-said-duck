package com.stephensookra.isaidduck.room

import kotlin.test.*

class ExampleTest {
    @Test fun bothResultsComeFromTheStory() {
        val data = shared("example.json")
        val example = PlayExample(madeUp, data)
        assertEquals("Somebody clear the alarm box before we go in.", example.before.wording)
        assertEquals("5 arrows, 5 plans.", example.before.details.title)
        assertEquals("The coach asked for one. Two went. Nobody used an ability there.", example.before.details.requestLine(false))
        assertEquals("Seat 2, clear the alarm box before we go in.", example.after.wording)
        assertEquals("Seat 2 has the job.", example.after.details.title)
        assertEquals("5 arrows, 5 plans.", example.after.details.countLine)
        for (prefix in listOf("Somebody,", "Seat 3 or 4,")) {
            val same = PlayExample(madeUp, data.replace("Seat 2,", prefix)).after.details
            assertEquals(example.after.details.title, same.title)
            assertEquals(example.after.details.spoken, same.spoken)
            assertEquals(example.after.details.goalLine, same.goalLine)
        }
        val after = PlayExample(madeUp, data.replace("Seat 2,", "Seat 3,")).after.details
        assertEquals("Seat 2 cleared it.", after.title)
        assertEquals("The call named Seat 3. One more went too.", after.headline(false))
        assertEquals("The coach asked for one. One cleared it. One more went too. The call named Seat 3.", after.goalLine)
        assertContains(after.spoken, "Seat 2 cleared it. The call named Seat 3.")
        for (shown in listOf(example.before, example.after)) assertEquals(Seat.all, shown.arrows.map { it.seat })
        val changed = data.replace(Regex(""""madeUp":\s*true"""), """"madeUp":false""")
        assertFailsWith<IllegalArgumentException> { PlayExample(madeUp, changed) }
    }

    @Test fun arrowsAndResultsFollowTheWebClock() {
        for (start in listOf(0, 8000)) {
            assertEquals(start == 8000, ExampleFrame(start).changing)
            assertFalse(ExampleFrame(start + 1500).changing)
            for ((index, seat) in Seat.all.withIndex()) {
                val at = start + 1500 + index * 800
                assertEquals(0.0, ExampleFrame(at).share(seat))
                assertEquals(0.5, ExampleFrame(at + 400).share(seat))
                assertEquals(1.0, ExampleFrame(at + 800).share(seat))
            }
            assertFalse(ExampleFrame(start + 5799).settled)
            assertTrue(ExampleFrame(start + 5800).settled)
        }
        assertFalse(ExampleFrame(7999).second)
        assertTrue(ExampleFrame(8000).second)
        assertFalse(ExampleFrame(13799).done)
        assertTrue(ExampleFrame(13800).done)
    }
}
