package com.stephensookra.isaidduck.room

import kotlinx.serialization.json.Json
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals
import kotlin.test.assertTrue

class PracticeTest {
    @Test fun phonesMatchWebsite() {
        val index = Json.decodeFromString<PracticeIndex>(shared("practices.json"))
        assertTrue(index.madeUp)
        assertEquals(2, index.examples.size)
        assertEquals(index.examples, madeUp.examples.map { it.entry() })
    }

    @Test fun mixedFilesKeepOnlyFirst() {
        for ((file, old, new) in listOf(
            Triple("season/rooftops.json", "roof-2", "pond-2"),
            Triple("season/rooftops.json", "Roof hatch", "Long gate"),
            Triple("season/rooftops.json", "rooftops", "Pondside"),
            Triple("season/habits.json", "2031-03-11", "2030-01-10"),
            Triple("practices.json", "\"hits\": 28", "\"hits\": 30"),
            Triple("maps.json", "Roof hatch", "Long gate"),
        )) {
            val changed = shared(file).replace(old, new)
            assertNotEquals(shared(file), changed)
            val first = Content.read { if (it == file) changed else shared(it) }
            assertEquals(listOf("Pondside"), first.examples.map { it.world.name })
        }
    }
}
