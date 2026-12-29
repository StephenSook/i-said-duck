package com.stephensookra.isaidduck.room

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertTrue

class ContentTest {
    @Test fun packedRoundsMustFitThePicker() {
        val file = shared("scenes.json")
        val changed = Regex(""""roundEndsAt":\s*[0-9]+""").replaceFirst(file, """"roundEndsAt":1e300""")
        assertNotEquals(file, changed)
        assertFailsWith<IllegalArgumentException> {
            Content.read { if (it == "scenes.json") changed else shared(it) }
        }
    }

    @Test fun `every shared file is read`() {
        assertEquals("Pondside", madeUp.world.name)
        assertEquals(8, madeUp.world.walls.size)
        assertEquals(4, madeUp.scenes.size)
        assertEquals(3, madeUp.habits.size)
        assertEquals(5.4, madeUp.constants.runSpeed)
    }

    @Test fun `every stored walk starts at the dot, ends at its place and goes through no wall`() {
        var steps = 0
        for (record in madeUp.scenes) for (place in madeUp.places.getValue(record.scene.id)) for (seat in Seat.all) {
            val path = place.routeFrom.getValue(seat)
            assertEquals(record.scene.dot(seat), path.first())
            assertEquals(place.at, path.last())
            path.zipWithNext().forEach { (a, b) ->
                assertFalse(madeUp.world.blocks(a, b), "${record.scene.id} ${place.name} $seat")
                steps++
            }
        }
        assertTrue(steps > 200)
    }

    @Test fun `a file that does not say it is made up is refused`() {
        val flag = Regex(""""madeUp":\s*true""")
        for (file in listOf("world.json", "habits.json", "scenes.json")) for (instead in listOf("\"madeUp\": false", "\"other\": true")) {
            fun changed(name: String) = shared(name).let { if (name == file) flag.replaceFirst(it, instead) else it }
            assertNotEquals(shared(file), changed(file))
            assertEquals("$file does not say it is made up", assertFailsWith<IllegalArgumentException> { Content.read(::changed) }.message)
        }
    }

    /** One round out of four is enough to stop the app, wherever it is in the list. */
    @Test fun `one round that does not say it is made up is refused`() {
        val flags = Regex(""""madeUp":\s*true""").findAll(shared("scenes.json")).map { it.range }.toList()
        assertEquals(madeUp.scenes.size, flags.size)
        for (range in flags) assertFailsWith<IllegalArgumentException> {
            Content.read { name -> if (name == "scenes.json") shared(name).replaceRange(range, "\"madeUp\": false") else shared(name) }
        }
    }
}
