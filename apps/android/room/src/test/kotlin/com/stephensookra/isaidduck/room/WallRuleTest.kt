package com.stephensookra.isaidduck.room

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlin.test.*

class WallRuleTest {
    @Serializable private class Sample(val madeUp: Boolean, val maps: List<FloorCases>)
    @Serializable private class FloorCases(val world: World, val cases: List<Case>)
    @Serializable private class Case(val name: String, val path: List<Point>, val throughWall: Boolean)

    @Test fun sharedWallCases() {
        val sample = Json.decodeFromString<Sample>(shared("wall-cases.json"))
        assertTrue(sample.madeUp && sample.maps.isNotEmpty())
        for (map in sample.maps) {
            assertTrue(map.world.madeUp && map.cases.isNotEmpty())
            val follow = Follow(map.world)
            for (row in map.cases) {
                assertEquals(row.throughWall, follow.throughWall(row.path), "${map.world.name} ${row.name}")
            }
        }
    }

    @Test fun soloTakesDrawnArrows() {
        val content = madeUp.examples.single { it.world.name == "courtyard" }
        val follow = Follow(content.world)
        var seed = 73L
        fun random(): Double {
            seed = seed * 16807 % 2147483647
            return seed / 2147483647.0
        }
        var refused = 0
        repeat(600) { i ->
            // The sloping face from (66, 38) to (64, 42), just beside it, or open floor.
            val t = (1 + (random() * 1023).toInt()) / 1024.0
            val offset = when (i % 3) {
                0 -> 0.0
                1 -> (random() - 0.5) * 0.6
                else -> 1 + random() * 3
            }
            val dot = Point(66 - 2 * t + offset, 38 + 4 * t)
            val tap = follow.move(Stroke(listOf(dot)), Point(72 + random() * 6, 30 + random() * 18), 0.0, 0)
            val line = follow.move(tap, Point(64 + random() * 14, 40 + random() * 10), 0.2, 1)
            val fault = content.drawingFault(Draft(line.path), dot, 60.0)
            if (fault != null) {
                assertEquals(Sentences.behindAWall, fault.why to fault.fix)
                if (refused == 0) println("First wall refusal $i: ${line.path}")
                refused++
            }
        }
        println("Solo wall refusals: $refused of 600")
        assertTrue(refused <= 1)
    }
}
