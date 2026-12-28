package com.stephensookra.isaidduck.room

import kotlinx.serialization.json.Json
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertSame

class DragPathTest {
    @Test fun clearStepsCheckTheWallsOnceAndKeepEarlierLines() {
        var checks = 0
        val walls = object : AbstractList<List<Point>>() {
            override val size = 1
            override fun get(index: Int): List<Point> {
                checks++
                return listOf(Point(1.0, 4.0), Point(50.0, 4.0), Point(50.0, 5.0))
            }
        }
        val world = World(madeUp = true, "Test", World.Size(80.0, 10.0), walls, emptyList())
        val follow = Follow(world)
        val points = (0..60).map { Point(it + 1.0, 1.0 + it % 2) }
        val lines = points.drop(1).runningFold(Stroke(points.take(1))) { line, p ->
            follow.move(line, p, 0.1, line.path.size.toLong())
        }
        assertEquals(60, checks)
        val earlier = lines[12]
        val branch = follow.move(earlier, Point(13.0, 3.0), 0.1, 5)
        assertEquals(12L, branch.strokes.last())
        assertEquals(Point(13.0, 3.0), branch.path.last())
        assertSame(earlier, follow.move(earlier, earlier.path.last(), 0.1, 90))
        for ((i, line) in lines.withIndex()) {
            val expected = points.take(i + 1)
            assertEquals(expected, line.path)
            assertEquals((0L..i.toLong()).toList(), line.strokes)
            assertEquals(expected.zipWithNext(::metres).sum(), line.path.metres)
            assertFailsWith<IndexOutOfBoundsException> { line.path[i + 1] }
            assertEquals(line, Json.decodeFromString<Stroke>(Json.encodeToString(line)))
        }
    }
}
