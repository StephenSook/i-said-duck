package com.stephensookra.isaidduck.room

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlin.test.*

class ToolAtTest {
    @Serializable private data class Row(val name: String, val path: List<Point>, val at: Double)
    @Serializable private data class Cases(val madeUp: Boolean, val spot: List<Point>, val cases: List<Row>)

    @Test fun websitePaths() {
        val file = repo.resolve("web/src/draw/toolAt.cases.json")
        val table = Json.decodeFromString<Cases>(file.readText())
        assertTrue(table.madeUp && table.cases.isNotEmpty())
        for (row in table.cases) assertEquals(row.at, madeUp.constants.toolAt(row.path, table.spot), 1e-12, row.name)
        assertEquals(1.0, madeUp.constants.toolAt(table.cases.last().path, emptyList()))
    }

    @Test fun onlyOnTheSameLevel() {
        val path = listOf(Point(40.0, 20.0), Point(70.0, 20.0))
        val spot = List(3) { path.first() }
        assertEquals(0.0, madeUp.constants.toolAt(path, spot))
        assertEquals(1.0, madeUp.constants.toolAt(path, spot, sameLevel = false))
    }

    @Test fun walkToTheSpot() {
        val record = madeUp.scenes.first()
        val seat = Seat(1)
        val world = madeUp.world
        val named = madeUp.places.getValue(record.scene.id)
        val other = named.filterNot { it.at.insideRing(record.spot) }
        fun extra(places: List<Place>, spot: List<Point> = record.spot) =
            world.markedSpot(record.scene, seat, spot, record.spotLevel, places)
        val place = assertNotNull(extra(other))
        assertEquals("Where they set up", place.name)
        assertEquals(record.spotLevel, place.level)
        val path = place.routeFrom.getValue(seat)
        assertEquals(record.scene.dot(seat), path.first())
        assertEquals(record.spot.middle, path.last())
        assertNull(extra(named))
        assertNull(extra(other, emptyList()))
        assertNotNull(extra(listOf(place.copy(level = record.spotLevel + 1))))
        assertNull(extra(emptyList(), List(4) { record.scene.dot(seat) }))
    }

    @Test fun blockedSpotBetweenGridPoints() {
        val wall = listOf(Point(4.1, 4.1), Point(4.4, 4.1), Point(4.4, 4.4), Point(4.1, 4.4))
        val world = madeUp.world.copy(walls = listOf(wall), places = emptyList())
        assertNull(world.markedSpot(madeUp.scenes.first().scene, Seat(1), wall, 0, emptyList()))
    }

    @Test fun timeOfEntry() {
        val record = madeUp.scenes.first()
        val path = listOf(record.scene.dot(Seat(1)), record.spot.middle)
        val travel = path.distanceToRing(record.spot, 0.0)!! / madeUp.constants.runSpeed
        val close = Draft(path, record.entryAt - travel + 0.05)
        val call = madeUp.shown("made-up", record.scene.id, "Wait.", Kind.First, listOf(Goal.OneClears), listOf(Answer(Seat(1), close)))
        val entry = TableWords.seconds(record.entryAt)
        assertContains(call.goalLine, "first attacker goes in at $entry.")
        assertContains(call.copy(scene = call.scene.copy(madeUp = false)).goalLine, "first attacker goes in at about $entry.")
        val late = Draft(listOf(record.spot.middle, record.scene.dot(Seat(1))), record.entryAt + 0.4)
        val near = madeUp.shown("made-up", record.scene.id, "Wait.", Kind.First, listOf(Goal.OneClears), listOf(Answer(Seat(1), late)))
        assertContains(TableWords.window(Table(madeUp, near)), "0.4 s after")
        assertContains(TableWords.window(Table(madeUp, near.copy(scene = near.scene.copy(madeUp = false)))),
            "around when the first attacker goes in at about ")
        for (name in listOf("The corner", "Back yard")) {
            val shown = Room(madeUp).sealed().lock(2, name).shown().revealed.now
            for (example in listOf(true, false)) {
                val table = Table(madeUp, shown.copy(scene = shown.scene.copy(madeUp = example)))
                val time = (if (example) "" else "about ") + TableWords.seconds(table.start)
                assertContains(TableWords.window(table), "first attacker goes in at $time.")
            }
        }
    }
}
