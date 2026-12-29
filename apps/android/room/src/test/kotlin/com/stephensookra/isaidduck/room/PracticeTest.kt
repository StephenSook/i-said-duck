package com.stephensookra.isaidduck.room

import kotlinx.serialization.json.*
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals
import kotlin.test.assertTrue

class PracticeTest {
    @Test fun phonesMatchWebsite() {
        val index = Json.decodeFromString<PracticeIndex>(shared("practices.json"))
        assertTrue(index.madeUp)
        assertEquals(2, index.examples.size)
        assertEquals(index.examples, madeUp.examples.take(index.examples.size).map { it.entry() })
    }

    @Test fun allWebOpenings() {
        val file = Json.parseToJsonElement(shared("openings.json")).jsonObject
        assertTrue(file.getValue("madeUp").jsonPrimitive.boolean)
        val pairs = file.getValue("pairs").jsonArray
        assertEquals(6, pairs.size)
        val firstIds = pairs.map { it.jsonObject.getValue("rounds").jsonArray.first().jsonPrimitive.content }
        assertEquals(firstIds, madeUp.examples.flatMap { map -> map.choices().map { it.scene.id } })
        val marks = mapOf("clear-with-ability" to Goal.OneClears, "go-around" to Goal.GoAround, "ignore" to Goal.Ignore)
        for (item in pairs) {
            val pair = item.jsonObject
            val ids = pair.getValue("rounds").jsonArray.map { it.jsonPrimitive.content }
            assertEquals(2, ids.size)
            for (id in ids) {
                val map = madeUp.examples.single { id in it.places }
                val room = Room.open(map, Room(map, id).save())
                val form = room.viewFor(Role.Coach) as View.Writing
                val ability = map.habit(map.record(id).habitId).ability.lowercase()
                val goal = marks.getValue(pair.getValue("how").jsonPrimitive.content)
                assertEquals(id, form.scene.id)
                assertEquals(goal, form.opening.goal)
                assertEquals(pair["words"]?.jsonPrimitive?.content ?: "Somebody clear the $ability before we go in.", form.firstWords)
                assertEquals(pair.getValue("why").jsonPrimitive.content, form.opening.why)
                assertEquals(pair["place"]?.jsonPrimitive?.content, form.opening.place)
                val drawing = room.after(Role.Coach, ClientMsg.Seal(room.roundId, form.firstWords, listOf(goal)))
                val shown = drawing.after(Role.Player(seat(1)), ClientMsg.Lock(room.roundId, stayOn(form.scene.dot(seat(1))))).shown()
                val next = shown.after(Role.Coach, ClientMsg.Next(shown.roundId))
                val restored = Room.open(map, next.save()).viewFor(Role.Coach) as View.Writing
                val partner = ids.single { it != id }
                assertEquals(partner, restored.scene.id)
                assertEquals(partner, map.choices(setOf(id), map.record(id)).first().scene.id)
                assertEquals(1, map.choices(ids.toSet()).size)
            }
        }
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
